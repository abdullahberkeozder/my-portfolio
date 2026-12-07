package io.github.abdullahberkeozder.finflow.recurring;

import io.github.abdullahberkeozder.finflow.account.AccountService;
import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Service
public class RecurringPaymentService {
    private final JdbcTemplate jdbc;
    private final AccountService accountService;

    public RecurringPaymentService(JdbcTemplate jdbc, AccountService accountService) {
        this.jdbc = jdbc;
        this.accountService = accountService;
    }

    public record RecurringPaymentDto(
            UUID id,
            UUID sourceAccountId,
            String sourceAccountName,
            String merchantName,
            String subtitle,
            String currency,
            BigDecimal amount,
            String frequency,
            String category,
            LocalDate nextPaymentDate,
            LocalDate endDate,
            String status,
            String pauseUntil,
            boolean overdraftProtection,
            Instant createdAt
    ) {}

    public record RecurringOverviewDto(
            BigDecimal monthlyTotalUsd,
            long activeCount,
            LocalDate nextPaymentDue,
            List<RecurringPaymentDto> items
    ) {}

    public RecurringOverviewDto list(UUID customerId) {
        List<RecurringPaymentDto> items = jdbc.query(
                """
                SELECT r.id, r.source_account_id, a.name AS account_name, r.merchant_name, r.subtitle,
                       r.currency, r.amount_minor, r.frequency, r.category, r.next_payment_date,
                       r.end_date, r.status, r.pause_until, r.overdraft_protection, r.created_at
                FROM recurring_payments r
                JOIN accounts a ON a.id = r.source_account_id
                WHERE r.customer_id = ? AND r.status <> 'CANCELLED'
                ORDER BY r.next_payment_date ASC, r.created_at DESC
                """,
                (rs, rowNum) -> mapRow(rs),
                customerId
        );

        long monthlyUsdMinor = 0;
        long activeCount = 0;
        LocalDate nextDue = null;
        for (RecurringPaymentDto item : items) {
            if ("ACTIVE".equals(item.status())) {
                activeCount++;
                if (nextDue == null || item.nextPaymentDate().isBefore(nextDue)) {
                    nextDue = item.nextPaymentDate();
                }
                if ("USD".equals(item.currency())) {
                    long m = MoneyUtils.toMinor(item.amount());
                    monthlyUsdMinor += switch (item.frequency()) {
                        case "WEEKLY" -> m * 4;
                        case "QUARTERLY" -> m / 3;
                        case "YEARLY" -> m / 12;
                        default -> m;
                    };
                }
            }
        }
        return new RecurringOverviewDto(MoneyUtils.toMajor(monthlyUsdMinor), activeCount, nextDue, items);
    }

    @Transactional
    public RecurringPaymentDto create(CustomerPrincipal principal, UUID sourceAccountId, String merchantName,
                                      String subtitle, BigDecimal amount, String frequency, String category,
                                      LocalDate startDate, LocalDate endDate, boolean overdraftProtection) {
        AccountService.AccountDto account = accountService.getAuthorized(principal, sourceAccountId);
        String normFreq = normalizeFrequency(frequency);
        long minor = MoneyUtils.toMinor(amount);
        UUID id = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO recurring_payments (id, customer_id, source_account_id, merchant_name, subtitle,
                    currency, amount_minor, frequency, category, next_payment_date, end_date, status, overdraft_protection)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
                """,
                id, principal.id(), sourceAccountId, merchantName.trim(),
                (subtitle == null || subtitle.isBlank()) ? "Automatic transfer" : subtitle.trim(),
                account.currency(), minor, normFreq,
                (category == null || category.isBlank()) ? "Services" : category.trim(),
                Date.valueOf(startDate), endDate != null ? Date.valueOf(endDate) : null, overdraftProtection
        );
        return getOwned(principal.id(), id);
    }

    @Transactional
    public RecurringPaymentDto update(CustomerPrincipal principal, UUID id, UUID sourceAccountId,
                                      BigDecimal amount, String frequency, LocalDate nextPaymentDate,
                                      LocalDate endDate, String category) {
        RecurringPaymentDto current = getOwned(principal.id(), id);
        UUID nextSource = sourceAccountId != null ? sourceAccountId : current.sourceAccountId();
        String currency = current.currency();
        if (sourceAccountId != null) {
            AccountService.AccountDto acc = accountService.getAuthorized(principal, sourceAccountId);
            currency = acc.currency();
        }
        long nextMinor = amount != null ? MoneyUtils.toMinor(amount) : MoneyUtils.toMinor(current.amount());
        String nextFreq = frequency != null ? normalizeFrequency(frequency) : current.frequency();
        LocalDate nextDate = nextPaymentDate != null ? nextPaymentDate : current.nextPaymentDate();
        String nextCat = (category != null && !category.isBlank()) ? category.trim() : current.category();

        jdbc.update(
                """
                UPDATE recurring_payments
                SET source_account_id = ?, currency = ?, amount_minor = ?, frequency = ?,
                    next_payment_date = ?, end_date = ?, category = ?
                WHERE id = ? AND customer_id = ?
                """,
                nextSource, currency, nextMinor, nextFreq, Date.valueOf(nextDate),
                endDate != null ? Date.valueOf(endDate) : null, nextCat, id, principal.id()
        );
        return getOwned(principal.id(), id);
    }

    @Transactional
    public RecurringPaymentDto pause(UUID customerId, UUID id, String duration) {
        getOwned(customerId, id);
        String label = (duration == null || duration.isBlank()) ? "Until I resume" : duration.trim();
        jdbc.update(
                "UPDATE recurring_payments SET status = 'PAUSED', pause_until = ? WHERE id = ? AND customer_id = ?",
                label, id, customerId
        );
        return getOwned(customerId, id);
    }

    @Transactional
    public RecurringPaymentDto resume(UUID customerId, UUID id) {
        getOwned(customerId, id);
        jdbc.update(
                "UPDATE recurring_payments SET status = 'ACTIVE', pause_until = NULL WHERE id = ? AND customer_id = ?",
                id, customerId
        );
        return getOwned(customerId, id);
    }

    @Transactional
    public void delete(UUID customerId, UUID id) {
        int deleted = jdbc.update("DELETE FROM recurring_payments WHERE id = ? AND customer_id = ?", id, customerId);
        if (deleted == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "RECURRING_NOT_FOUND", "Recurring payment not found.");
        }
    }

    private RecurringPaymentDto getOwned(UUID customerId, UUID id) {
        List<RecurringPaymentDto> rows = jdbc.query(
                """
                SELECT r.id, r.source_account_id, a.name AS account_name, r.merchant_name, r.subtitle,
                       r.currency, r.amount_minor, r.frequency, r.category, r.next_payment_date,
                       r.end_date, r.status, r.pause_until, r.overdraft_protection, r.created_at
                FROM recurring_payments r
                JOIN accounts a ON a.id = r.source_account_id
                WHERE r.id = ? AND r.customer_id = ?
                """,
                (rs, rowNum) -> mapRow(rs),
                id, customerId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "RECURRING_NOT_FOUND", "Recurring payment not found.");
        }
        return rows.getFirst();
    }

    private RecurringPaymentDto mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        Date end = rs.getDate("end_date");
        return new RecurringPaymentDto(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("source_account_id")),
                rs.getString("account_name"),
                rs.getString("merchant_name"),
                rs.getString("subtitle"),
                rs.getString("currency"),
                MoneyUtils.toMajor(rs.getLong("amount_minor")),
                rs.getString("frequency"),
                rs.getString("category"),
                rs.getDate("next_payment_date").toLocalDate(),
                end != null ? end.toLocalDate() : null,
                rs.getString("status"),
                rs.getString("pause_until"),
                rs.getBoolean("overdraft_protection"),
                rs.getTimestamp("created_at").toInstant()
        );
    }

    private static String normalizeFrequency(String raw) {
        String f = raw.trim().toUpperCase();
        if (!List.of("WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY").contains(f)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FREQUENCY", "Frequency must be WEEKLY, MONTHLY, QUARTERLY, or YEARLY.");
        }
        return f;
    }
}
