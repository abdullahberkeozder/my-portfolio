package io.github.abdullahberkeozder.finflow.account;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class AccountService {
    private final JdbcTemplate jdbc;

    public AccountService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record AccountDto(
            UUID id,
            UUID customerId,
            String name,
            String accountNumber,
            String currency,
            BigDecimal balance,
            String status,
            Instant createdAt
    ) {}

    public List<AccountDto> listForCustomer(UUID customerId) {
        return jdbc.query(
                """
                SELECT id, customer_id, name, account_number, currency, balance_minor, status, created_at
                FROM accounts
                WHERE customer_id = ?
                ORDER BY created_at ASC
                """,
                (rs, rowNum) -> new AccountDto(
                        UUID.fromString(rs.getString("id")),
                        UUID.fromString(rs.getString("customer_id")),
                        rs.getString("name"),
                        rs.getString("account_number"),
                        rs.getString("currency"),
                        MoneyUtils.toMajor(rs.getLong("balance_minor")),
                        rs.getString("status"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                customerId
        );
    }

    public AccountDto getAuthorized(CustomerPrincipal principal, UUID accountId) {
        List<AccountDto> rows = jdbc.query(
                """
                SELECT id, customer_id, name, account_number, currency, balance_minor, status, created_at
                FROM accounts
                WHERE id = ?
                """,
                (rs, rowNum) -> new AccountDto(
                        UUID.fromString(rs.getString("id")),
                        UUID.fromString(rs.getString("customer_id")),
                        rs.getString("name"),
                        rs.getString("account_number"),
                        rs.getString("currency"),
                        MoneyUtils.toMajor(rs.getLong("balance_minor")),
                        rs.getString("status"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                accountId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "Account not found.");
        }
        AccountDto account = rows.getFirst();
        if (!principal.isAdmin() && !account.customerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have access to this account.");
        }
        return account;
    }

    @Transactional
    public AccountDto create(UUID customerId, String name, String currency) {
        String normalizedCurrency = currency.trim().toUpperCase();
        if (!"USD".equals(normalizedCurrency) && !"TRY".equals(normalizedCurrency)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_CURRENCY", "Currency must be USD or TRY.");
        }
        UUID id = UUID.randomUUID();
        int rand = ThreadLocalRandom.current().nextInt(1000, 9999);
        int seq = ThreadLocalRandom.current().nextInt(10, 99);
        String accountNumber = "FF-" + normalizedCurrency + "-" + rand + "-" + seq;

        jdbc.update(
                "INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, ?, ?, ?, 0, 'ACTIVE')",
                id, customerId, name.trim(), accountNumber, normalizedCurrency
        );
        return new AccountDto(id, customerId, name.trim(), accountNumber, normalizedCurrency, BigDecimal.ZERO.setScale(2), "ACTIVE", Instant.now());
    }

    @Transactional
    public AccountDto updateStatus(CustomerPrincipal principal, UUID accountId, String rawStatus) {
        AccountDto current = getAuthorized(principal, accountId);
        String nextStatus = rawStatus.trim().toUpperCase();
        if (!List.of("ACTIVE", "FROZEN", "CLOSED").contains(nextStatus)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_STATUS", "Status must be ACTIVE, FROZEN, or CLOSED.");
        }
        if ("CLOSED".equals(nextStatus) && current.balance().compareTo(BigDecimal.ZERO) > 0) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NON_ZERO_BALANCE",
                    "Account balance must be zero before closing the account.");
        }
        if ("CLOSED".equals(current.status()) && !"CLOSED".equals(nextStatus)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ACCOUNT_CLOSED",
                    "A closed account cannot be reactivated.");
        }
        jdbc.update("UPDATE accounts SET status = ? WHERE id = ?", nextStatus, accountId);
        return getAuthorized(principal, accountId);
    }
}
