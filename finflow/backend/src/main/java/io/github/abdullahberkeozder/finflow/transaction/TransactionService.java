package io.github.abdullahberkeozder.finflow.transaction;

import io.github.abdullahberkeozder.finflow.account.AccountService;
import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class TransactionService {
    private final JdbcTemplate jdbc;
    private final AccountService accountService;
    private final FailedTransactionRecorder failureRecorder;
    private final long lockTimeoutMs;

    public TransactionService(
            JdbcTemplate jdbc,
            AccountService accountService,
            FailedTransactionRecorder failureRecorder,
            @Value("${finflow.lock-timeout-ms:1000}") long lockTimeoutMs
    ) {
        this.jdbc = jdbc;
        this.accountService = accountService;
        this.failureRecorder = failureRecorder;
        this.lockTimeoutMs = lockTimeoutMs;
    }

    public record TransactionDto(
            UUID id,
            String referenceCode,
            String type,
            String direction,
            String status,
            String currency,
            BigDecimal amount,
            UUID sourceAccountId,
            UUID targetAccountId,
            String category,
            String counterpartyName,
            String description,
            String failureReason,
            Instant createdAt,
            Instant completedAt
    ) {}

    public record OperationResult(TransactionDto transaction, boolean replayed) {}

    public record TransactionPage(
            List<TransactionDto> items,
            long totalCount,
            int page,
            int size,
            boolean hasNext,
            String nextCursor,
            BigDecimal periodSpending
    ) {}

    private record LockedAccount(UUID id, UUID customerId, String name, String accountNumber, String currency, long balanceMinor, String status) {}

    @Transactional
    public OperationResult deposit(CustomerPrincipal principal, UUID accountId, String idempotencyKey,
                                   BigDecimal amount, String category, String description) {
        validateKey(idempotencyKey);
        long minor = MoneyUtils.toMinor(amount);
        String cleanCategory = cleanCategory(category, "Income");
        String cleanDesc = cleanDescription(description, "Account deposit");
        String reqHash = MoneyUtils.sha256("DEPOSIT|" + accountId + "|" + minor + "|" + cleanCategory + "|" + cleanDesc);

        Optional<TransactionDto> existing = checkIdempotency(principal.id().toString(), "DEPOSIT", idempotencyKey, reqHash, accountId);
        if (existing.isPresent()) {
            return new OperationResult(existing.get(), true);
        }

        applyLockTimeout();
        LockedAccount account = lockSingleAccount(accountId);
        authorizeAccountOwner(principal, account);
        if (!"ACTIVE".equals(account.status())) {
            failureRecorder.recordFailure("DEPOSIT", account.currency(), minor, null, accountId,
                    cleanCategory, "Deposit to " + account.name(), cleanDesc, "Account is " + account.status());
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ACCOUNT_NOT_ACTIVE", "Account is currently " + account.status() + ".");
        }

        jdbc.update("UPDATE accounts SET balance_minor = balance_minor + ? WHERE id = ?", minor, accountId);

        UUID txId = UUID.randomUUID();
        String refCode = nextReferenceCode();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO transactions (id, reference_code, type, status, currency, amount_minor,
                    source_account_id, target_account_id, category, counterparty_name, description, created_at, completed_at)
                VALUES (?, ?, 'DEPOSIT', 'SUCCEEDED', ?, ?, NULL, ?, ?, ?, ?, ?, ?)
                """,
                txId, refCode, account.currency(), minor, accountId, cleanCategory, "Deposit to " + account.name(), cleanDesc,
                Timestamp.from(now), Timestamp.from(now)
        );
        saveIdempotency(principal.id().toString(), "DEPOSIT", idempotencyKey, reqHash, txId);

        return new OperationResult(getTransactionById(txId, accountId), false);
    }

    @Transactional
    public OperationResult withdraw(CustomerPrincipal principal, UUID accountId, String idempotencyKey,
                                    BigDecimal amount, String category, String counterparty, String description) {
        validateKey(idempotencyKey);
        long minor = MoneyUtils.toMinor(amount);
        String cleanCategory = cleanCategory(category, "Shopping");
        String cleanCounterparty = (counterparty == null || counterparty.isBlank()) ? "Cash Withdrawal" : counterparty.trim();
        String cleanDesc = cleanDescription(description, "Account withdrawal");
        String reqHash = MoneyUtils.sha256("WITHDRAWAL|" + accountId + "|" + minor + "|" + cleanCategory + "|" + cleanCounterparty + "|" + cleanDesc);

        Optional<TransactionDto> existing = checkIdempotency(principal.id().toString(), "WITHDRAWAL", idempotencyKey, reqHash, accountId);
        if (existing.isPresent()) {
            return new OperationResult(existing.get(), true);
        }

        applyLockTimeout();
        LockedAccount account = lockSingleAccount(accountId);
        authorizeAccountOwner(principal, account);
        if (!"ACTIVE".equals(account.status())) {
            failureRecorder.recordFailure("WITHDRAWAL", account.currency(), minor, accountId, null,
                    cleanCategory, cleanCounterparty, cleanDesc, "Account is " + account.status());
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ACCOUNT_NOT_ACTIVE", "Account is currently " + account.status() + ".");
        }
        if (account.balanceMinor() < minor) {
            failureRecorder.recordFailure("WITHDRAWAL", account.currency(), minor, accountId, null,
                    cleanCategory, cleanCounterparty, cleanDesc, "Insufficient balance");
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INSUFFICIENT_FUNDS", "Insufficient balance for this withdrawal.");
        }

        jdbc.update("UPDATE accounts SET balance_minor = balance_minor - ? WHERE id = ?", minor, accountId);

        UUID txId = UUID.randomUUID();
        String refCode = nextReferenceCode();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO transactions (id, reference_code, type, status, currency, amount_minor,
                    source_account_id, target_account_id, category, counterparty_name, description, created_at, completed_at)
                VALUES (?, ?, 'WITHDRAWAL', 'SUCCEEDED', ?, ?, ?, NULL, ?, ?, ?, ?, ?)
                """,
                txId, refCode, account.currency(), minor, accountId, cleanCategory, cleanCounterparty, cleanDesc,
                Timestamp.from(now), Timestamp.from(now)
        );
        saveIdempotency(principal.id().toString(), "WITHDRAWAL", idempotencyKey, reqHash, txId);

        return new OperationResult(getTransactionById(txId, accountId), false);
    }

    @Transactional
    public OperationResult transfer(CustomerPrincipal principal, UUID sourceAccountId, String targetAccountNumber,
                                    String idempotencyKey, BigDecimal amount, String category, String description) {
        validateKey(idempotencyKey);
        long minor = MoneyUtils.toMinor(amount);
        String normalizedTarget = targetAccountNumber.trim().toUpperCase();
        String cleanCategory = cleanCategory(category, "Transfer");
        String cleanDesc = cleanDescription(description, "Account transfer");
        String reqHash = MoneyUtils.sha256("TRANSFER|" + sourceAccountId + "|" + normalizedTarget + "|" + minor + "|" + cleanCategory + "|" + cleanDesc);

        Optional<TransactionDto> existing = checkIdempotency(principal.id().toString(), "TRANSFER", idempotencyKey, reqHash, sourceAccountId);
        if (existing.isPresent()) {
            return new OperationResult(existing.get(), true);
        }

        List<UUID> targetIds = jdbc.query(
                "SELECT id FROM accounts WHERE UPPER(account_number) = ?",
                (rs, rowNum) -> UUID.fromString(rs.getString("id")),
                normalizedTarget
        );
        if (targetIds.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "TARGET_ACCOUNT_NOT_FOUND", "Recipient account number not found.");
        }
        UUID targetAccountId = targetIds.getFirst();
        if (sourceAccountId.equals(targetAccountId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SAME_ACCOUNT_TRANSFER", "Source and destination accounts must be different.");
        }

        applyLockTimeout();
        UUID firstLock = sourceAccountId.compareTo(targetAccountId) < 0 ? sourceAccountId : targetAccountId;
        UUID secondLock = sourceAccountId.compareTo(targetAccountId) < 0 ? targetAccountId : sourceAccountId;

        Map<UUID, LockedAccount> locked = lockTwoAccounts(firstLock, secondLock);
        LockedAccount source = locked.get(sourceAccountId);
        LockedAccount target = locked.get(targetAccountId);
        if (source == null || target == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "Account not found.");
        }

        authorizeAccountOwner(principal, source);
        if (!"ACTIVE".equals(source.status())) {
            failureRecorder.recordFailure("TRANSFER", source.currency(), minor, sourceAccountId, targetAccountId,
                    cleanCategory, target.name(), cleanDesc, "Source account is " + source.status());
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ACCOUNT_NOT_ACTIVE", "Source account is currently " + source.status() + ".");
        }
        if (!"ACTIVE".equals(target.status())) {
            failureRecorder.recordFailure("TRANSFER", source.currency(), minor, sourceAccountId, targetAccountId,
                    cleanCategory, target.name(), cleanDesc, "Target account is " + target.status());
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ACCOUNT_NOT_ACTIVE", "Target account is currently " + target.status() + ".");
        }
        if (!source.currency().equals(target.currency())) {
            failureRecorder.recordFailure("TRANSFER", source.currency(), minor, sourceAccountId, targetAccountId,
                    cleanCategory, target.name(), cleanDesc, "Currency mismatch (" + source.currency() + " -> " + target.currency() + ")");
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CURRENCY_MISMATCH",
                    "Cross-currency transfers are not supported yet (" + source.currency() + " -> " + target.currency() + ").");
        }
        if (source.balanceMinor() < minor) {
            failureRecorder.recordFailure("TRANSFER", source.currency(), minor, sourceAccountId, targetAccountId,
                    cleanCategory, target.name(), cleanDesc, "Insufficient balance");
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INSUFFICIENT_FUNDS", "Insufficient balance for this transfer.");
        }

        String recipientOwnerName = jdbc.queryForObject(
                "SELECT full_name FROM customers WHERE id = ?",
                String.class,
                target.customerId()
        );

        jdbc.update("UPDATE accounts SET balance_minor = balance_minor - ? WHERE id = ?", minor, sourceAccountId);
        jdbc.update("UPDATE accounts SET balance_minor = balance_minor + ? WHERE id = ?", minor, targetAccountId);

        UUID txId = UUID.randomUUID();
        String refCode = nextReferenceCode();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO transactions (id, reference_code, type, status, currency, amount_minor,
                    source_account_id, target_account_id, category, counterparty_name, description, created_at, completed_at)
                VALUES (?, ?, 'TRANSFER', 'SUCCEEDED', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                txId, refCode, source.currency(), minor, sourceAccountId, targetAccountId,
                cleanCategory, recipientOwnerName != null ? recipientOwnerName : target.name(), cleanDesc,
                Timestamp.from(now), Timestamp.from(now)
        );
        saveIdempotency(principal.id().toString(), "TRANSFER", idempotencyKey, reqHash, txId);

        return new OperationResult(getTransactionById(txId, sourceAccountId), false);
    }

    public TransactionPage listForAccount(
            CustomerPrincipal principal,
            UUID accountId,
            String search,
            List<String> types,
            List<String> categories,
            List<String> statuses,
            BigDecimal minAmount,
            BigDecimal maxAmount,
            Instant from,
            Instant to,
            String sortBy,
            String sortDir,
            int page,
            int size,
            String cursor
    ) {
        accountService.getAuthorized(principal, accountId);
        TransactionQueryValidator.validate(types, statuses, minAmount, maxAmount, from, to, sortBy, sortDir, cursor);

        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        StringBuilder where = new StringBuilder(
                " WHERE (source_account_id = ? OR (target_account_id = ? AND (status = 'SUCCEEDED' OR type = 'DEPOSIT')))"
        );
        List<Object> params = new ArrayList<>();
        params.add(accountId);
        params.add(accountId);

        if (search != null && !search.isBlank()) {
            String pattern = "%" + search.trim().toLowerCase() + "%";
            where.append(" AND (LOWER(counterparty_name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(COALESCE(description,'')) LIKE ? OR LOWER(reference_code) LIKE ?)");
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
        }
        if (types != null && !types.isEmpty()) {
            List<String> normTypes = types.stream().map(t -> t.trim().toUpperCase()).toList();
            String placeholders = String.join(",", Collections.nCopies(normTypes.size(), "?"));
            where.append(" AND type IN (").append(placeholders).append(")");
            params.addAll(normTypes);
        }
        if (categories != null && !categories.isEmpty()) {
            String placeholders = String.join(",", Collections.nCopies(categories.size(), "?"));
            where.append(" AND category IN (").append(placeholders).append(")");
            params.addAll(categories);
        }
        if (statuses != null && !statuses.isEmpty()) {
            String placeholders = String.join(",", Collections.nCopies(statuses.size(), "?"));
            where.append(" AND status IN (").append(placeholders).append(")");
            params.addAll(statuses);
        }
        if (minAmount != null && minAmount.compareTo(BigDecimal.ZERO) > 0) {
            where.append(" AND amount_minor >= ?");
            params.add(MoneyUtils.toMinor(minAmount));
        }
        if (maxAmount != null && maxAmount.compareTo(BigDecimal.ZERO) > 0) {
            where.append(" AND amount_minor <= ?");
            params.add(MoneyUtils.toMinor(maxAmount));
        }
        if (from != null) {
            where.append(" AND created_at >= ?");
            params.add(Timestamp.from(from));
        }
        if (to != null) {
            where.append(" AND created_at < ?");
            params.add(Timestamp.from(to));
        }

        boolean cursorMode = cursor != null && !cursor.isBlank();
        Long total = cursorMode ? -1L : jdbc.queryForObject("SELECT COUNT(*) FROM transactions" + where, Long.class, params.toArray());
        long totalCount = total != null ? total : 0L;

        List<Object> spendParams = new ArrayList<>();
        spendParams.add(accountId);
        spendParams.addAll(params);
        Long spendMinor = jdbc.queryForObject(
                "SELECT COALESCE(SUM(CASE WHEN source_account_id = ? AND status = 'SUCCEEDED' THEN amount_minor ELSE 0 END), 0) FROM transactions" + where,
                Long.class,
                spendParams.toArray()
        );

        StringBuilder pageWhere = new StringBuilder(where);
        List<Object> pageParams = new ArrayList<>(params);
        if (cursorMode) {
            TransactionCursor decoded = TransactionCursor.decode(cursor);
            pageWhere.append(" AND (created_at, id) < (?, ?)");
            pageParams.add(Timestamp.from(decoded.createdAt()));
            pageParams.add(decoded.id());
        }

        String orderCol = "amount".equalsIgnoreCase(sortBy) ? "amount_minor" : "created_at";
        String dir = "asc".equalsIgnoreCase(sortDir) ? "ASC" : "DESC";

        // Fetch size + 1 rows to compute hasNext without relying on COUNT(*)
        pageParams.add(safeSize + 1);
        String sql = "SELECT id, reference_code, type, status, currency, amount_minor, source_account_id, target_account_id, category, counterparty_name, description, failure_reason, created_at, completed_at " +
                "FROM transactions" + pageWhere +
                " ORDER BY " + orderCol + " " + dir + ", id DESC LIMIT ?" + (cursorMode ? "" : " OFFSET ?");
        if (!cursorMode) {
            pageParams.add(safePage * safeSize);
        }

        List<TransactionDto> fetched = jdbc.query(sql, (rs, rowNum) -> mapTx(rs, accountId), pageParams.toArray());
        boolean hasNext = fetched.size() > safeSize;
        List<TransactionDto> items = hasNext ? fetched.subList(0, safeSize) : fetched;
        String nextCursor = (hasNext && "date".equalsIgnoreCase(sortBy) && "desc".equalsIgnoreCase(sortDir) && !items.isEmpty())
                ? new TransactionCursor(items.getLast().createdAt(), items.getLast().id()).encode()
                : null;

        return new TransactionPage(items, totalCount, safePage, safeSize, hasNext, nextCursor,
                MoneyUtils.toMajor(spendMinor != null ? spendMinor : 0L));
    }

    public String exportCsv(CustomerPrincipal principal, UUID accountId, String search, List<String> types,
                            List<String> categories, List<String> statuses, BigDecimal minAmount, BigDecimal maxAmount,
                            Instant from, Instant to) {
        TransactionPage page = listForAccount(principal, accountId, search, types, categories, statuses, minAmount, maxAmount, from, to, "date", "desc", 0, 100, null);
        StringBuilder sb = new StringBuilder();
        sb.append("Reference,Date,Counterparty,Category,Type,Direction,Status,Currency,Amount,Description,FailureReason\n");
        for (TransactionDto tx : page.items()) {
            String signedAmount = "OUT".equals(tx.direction()) ? "-" + tx.amount() : "+" + tx.amount();
            sb.append(csv(tx.referenceCode())).append(',')
                    .append(csv(tx.createdAt().toString())).append(',')
                    .append(csv(tx.counterpartyName())).append(',')
                    .append(csv(tx.category())).append(',')
                    .append(csv(tx.type())).append(',')
                    .append(csv(tx.direction())).append(',')
                    .append(csv(tx.status())).append(',')
                    .append(csv(tx.currency())).append(',')
                    .append(csv(signedAmount)).append(',')
                    .append(csv(tx.description() != null ? tx.description() : "")).append(',')
                    .append(csv(tx.failureReason() != null ? tx.failureReason() : "")).append('\n');
        }
        return sb.toString();
    }

    public TransactionDto getAuthorizedTransaction(CustomerPrincipal principal, UUID transactionId) {
        List<TransactionDto> rows = jdbc.query(
                "SELECT id, reference_code, type, status, currency, amount_minor, source_account_id, target_account_id, category, counterparty_name, description, failure_reason, created_at, completed_at FROM transactions WHERE id = ?",
                (rs, rowNum) -> mapTx(rs, null),
                transactionId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "TRANSACTION_NOT_FOUND", "Transaction not found.");
        }
        TransactionDto tx = rows.getFirst();
        if (!principal.isAdmin()) {
            boolean ownsSource = tx.sourceAccountId() != null && ownsAccount(principal.id(), tx.sourceAccountId());
            boolean ownsTarget = tx.targetAccountId() != null && ownsAccount(principal.id(), tx.targetAccountId());
            if (!ownsSource && !ownsTarget) {
                throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have access to this transaction.");
            }
        }
        return tx;
    }

    private boolean ownsAccount(UUID customerId, UUID accountId) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM accounts WHERE id = ? AND customer_id = ?", Integer.class, accountId, customerId);
        return count != null && count > 0;
    }

    private void applyLockTimeout() {
        jdbc.execute("SET LOCAL lock_timeout = '" + lockTimeoutMs + "ms'");
    }

    private LockedAccount lockSingleAccount(UUID accountId) {
        try {
            List<LockedAccount> rows = jdbc.query(
                    "SELECT id, customer_id, name, account_number, currency, balance_minor, status FROM accounts WHERE id = ? FOR UPDATE",
                    (rs, rowNum) -> new LockedAccount(
                            UUID.fromString(rs.getString("id")),
                            UUID.fromString(rs.getString("customer_id")),
                            rs.getString("name"),
                            rs.getString("account_number"),
                            rs.getString("currency"),
                            rs.getLong("balance_minor"),
                            rs.getString("status")
                    ),
                    accountId
            );
            if (rows.isEmpty()) {
                throw new ApiException(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "Account not found.");
            }
            return rows.getFirst();
        } catch (DataAccessException e) {
            if (e.getMessage() != null && e.getMessage().toLowerCase().contains("lock timeout")) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "LOCK_TIMEOUT", "Account is busy. Please retry with the same Idempotency-Key.");
            }
            throw e;
        }
    }

    private Map<UUID, LockedAccount> lockTwoAccounts(UUID firstId, UUID secondId) {
        try {
            List<LockedAccount> rows = jdbc.query(
                    "SELECT id, customer_id, name, account_number, currency, balance_minor, status FROM accounts WHERE id IN (?, ?) ORDER BY id ASC FOR UPDATE",
                    (rs, rowNum) -> new LockedAccount(
                            UUID.fromString(rs.getString("id")),
                            UUID.fromString(rs.getString("customer_id")),
                            rs.getString("name"),
                            rs.getString("account_number"),
                            rs.getString("currency"),
                            rs.getLong("balance_minor"),
                            rs.getString("status")
                    ),
                    firstId, secondId
            );
            Map<UUID, LockedAccount> map = new HashMap<>();
            for (LockedAccount acc : rows) {
                map.put(acc.id(), acc);
            }
            return map;
        } catch (DataAccessException e) {
            if (e.getMessage() != null && e.getMessage().toLowerCase().contains("lock timeout")) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "LOCK_TIMEOUT", "Transfer could not acquire account locks in time. Retry with the same Idempotency-Key.");
            }
            throw e;
        }
    }

    private Optional<TransactionDto> checkIdempotency(String actorId, String operation, String key, String requestHash, UUID viewerAccountId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT request_hash, transaction_id FROM idempotency_keys WHERE actor_id = ? AND operation = ? AND idempotency_key = ?",
                actorId, operation, key
        );
        if (rows.isEmpty()) return Optional.empty();
        String storedHash = (String) rows.getFirst().get("request_hash");
        if (!storedHash.equals(requestHash)) {
            throw new ApiException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT",
                    "Idempotency-Key was already used with a different request payload.");
        }
        UUID txId = (UUID) rows.getFirst().get("transaction_id");
        return Optional.of(getTransactionById(txId, viewerAccountId));
    }

    private void saveIdempotency(String actorId, String operation, String key, String requestHash, UUID txId) {
        jdbc.update(
                "INSERT INTO idempotency_keys (idempotency_key, actor_id, operation, request_hash, transaction_id) VALUES (?, ?, ?, ?, ?)",
                key, actorId, operation, requestHash, txId
        );
    }

    private TransactionDto getTransactionById(UUID txId, UUID viewerAccountId) {
        return jdbc.queryForObject(
                "SELECT id, reference_code, type, status, currency, amount_minor, source_account_id, target_account_id, category, counterparty_name, description, failure_reason, created_at, completed_at FROM transactions WHERE id = ?",
                (rs, rowNum) -> mapTx(rs, viewerAccountId),
                txId
        );
    }

    private TransactionDto mapTx(java.sql.ResultSet rs, UUID viewerAccountId) throws java.sql.SQLException {
        String srcRaw = rs.getString("source_account_id");
        String tgtRaw = rs.getString("target_account_id");
        UUID sourceId = srcRaw != null ? UUID.fromString(srcRaw) : null;
        UUID targetId = tgtRaw != null ? UUID.fromString(tgtRaw) : null;
        String type = rs.getString("type");
        String direction;
        if (viewerAccountId != null) {
            direction = viewerAccountId.equals(sourceId) ? "OUT" : "IN";
        } else {
            direction = "DEPOSIT".equals(type) ? "IN" : "OUT";
        }
        Timestamp completedTs = rs.getTimestamp("completed_at");
        return new TransactionDto(
                UUID.fromString(rs.getString("id")),
                rs.getString("reference_code"),
                type,
                direction,
                rs.getString("status"),
                rs.getString("currency"),
                MoneyUtils.toMajor(rs.getLong("amount_minor")),
                sourceId,
                targetId,
                rs.getString("category"),
                rs.getString("counterparty_name"),
                rs.getString("description"),
                rs.getString("failure_reason"),
                rs.getTimestamp("created_at").toInstant(),
                completedTs != null ? completedTs.toInstant() : null
        );
    }

    private static void authorizeAccountOwner(CustomerPrincipal principal, LockedAccount account) {
        if (!principal.isAdmin() && !account.customerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not own this account.");
        }
    }

    private static void validateKey(String key) {
        if (key == null || key.isBlank() || key.length() > 128) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_IDEMPOTENCY_KEY", "Idempotency-Key header is required (1-128 chars).");
        }
    }

    private static String cleanCategory(String raw, String fallback) {
        return (raw == null || raw.isBlank()) ? fallback : raw.trim();
    }

    private static String cleanDescription(String raw, String fallback) {
        return (raw == null || raw.isBlank()) ? fallback : raw.trim();
    }

    private String nextReferenceCode() {
        Long seq = jdbc.queryForObject("SELECT nextval('tx_reference_seq')", Long.class);
        return "TRX-" + (seq != null ? seq : ThreadLocalRandom.current().nextInt(100000, 999999));
    }

    private static String csv(String value) {
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }
}
