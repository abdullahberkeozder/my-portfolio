package io.github.abdullahberkeozder.finflow.transaction;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

public final class TransactionQueryValidator {
    private static final Set<String> VALID_TYPES = Set.of("DEPOSIT", "WITHDRAWAL", "TRANSFER");
    private static final Set<String> VALID_STATUSES = Set.of("PENDING", "SUCCEEDED", "FAILED");
    private static final Set<String> VALID_SORT_BY = Set.of("date", "amount");
    private static final Set<String> VALID_SORT_DIR = Set.of("asc", "desc");

    private TransactionQueryValidator() {}

    public static void validate(
            List<String> types,
            List<String> statuses,
            BigDecimal minAmount,
            BigDecimal maxAmount,
            Instant from,
            Instant to,
            String sortBy,
            String sortDir,
            String cursor
    ) {
        if (types != null) {
            for (String t : types) {
                if (t == null || !VALID_TYPES.contains(t.trim().toUpperCase())) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_TYPE_FILTER",
                            "Unsupported transaction type: " + t + ". Allowed: DEPOSIT, WITHDRAWAL, TRANSFER.");
                }
            }
        }
        if (statuses != null) {
            for (String s : statuses) {
                if (s == null || !VALID_STATUSES.contains(s.trim().toUpperCase())) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_STATUS_FILTER",
                            "Unsupported transaction status: " + s + ". Allowed: PENDING, SUCCEEDED, FAILED.");
                }
            }
        }
        if (minAmount != null && minAmount.compareTo(BigDecimal.ZERO) < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT_RANGE", "minAmount must be non-negative.");
        }
        if (maxAmount != null && maxAmount.compareTo(BigDecimal.ZERO) < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT_RANGE", "maxAmount must be non-negative.");
        }
        if (minAmount != null && maxAmount != null && minAmount.compareTo(maxAmount) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT_RANGE", "minAmount cannot be greater than maxAmount.");
        }
        if (from != null && to != null && !from.isBefore(to)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DATE_RANGE", "'from' timestamp must be strictly before 'to'.");
        }
        String normSortBy = sortBy == null ? "date" : sortBy.trim().toLowerCase();
        if (!VALID_SORT_BY.contains(normSortBy)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SORT", "sortBy must be 'date' or 'amount'.");
        }
        String normSortDir = sortDir == null ? "desc" : sortDir.trim().toLowerCase();
        if (!VALID_SORT_DIR.contains(normSortDir)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SORT", "sortDir must be 'asc' or 'desc'.");
        }
        if (cursor != null && !cursor.isBlank() && (!"date".equals(normSortBy) || !"desc".equals(normSortDir))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CURSOR_SORT",
                    "Keyset cursor pagination is only supported with sortBy=date and sortDir=desc.");
        }
    }
}
