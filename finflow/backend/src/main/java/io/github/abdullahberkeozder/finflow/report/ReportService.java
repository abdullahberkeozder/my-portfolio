package io.github.abdullahberkeozder.finflow.report;

import io.github.abdullahberkeozder.finflow.account.AccountService;
import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

@Service
public class ReportService {
    private final JdbcTemplate jdbc;
    private final AccountService accountService;

    public ReportService(JdbcTemplate jdbc, AccountService accountService) {
        this.jdbc = jdbc;
        this.accountService = accountService;
    }

    public record DailySpendPoint(String label, LocalDate date, BigDecimal amount, boolean peak) {}
    public record CategoryBreakdown(String category, BigDecimal amount, long count) {}
    public record PeriodBucket(String period, BigDecimal inflow, BigDecimal outflow, BigDecimal net) {}
    public record CurrencyVolume(String currency, BigDecimal totalVolume, long transactionCount) {}

    public record AccountReportDto(
            UUID accountId,
            String currency,
            BigDecimal totalInflow,
            BigDecimal totalOutflow,
            BigDecimal netFlow,
            long succeededCount,
            long failedCount,
            long pendingCount,
            double successRate,
            BigDecimal weeklySpendingTotal,
            List<DailySpendPoint> weeklySpending,
            List<CategoryBreakdown> categoryBreakdown,
            List<PeriodBucket> buckets
    ) {}

    public record SystemReportDto(
            long totalCustomers,
            long totalAccounts,
            long totalTransactions,
            long succeededCount,
            long failedCount,
            long pendingCount,
            double successRate,
            List<CurrencyVolume> volumes
    ) {}

    public AccountReportDto getAccountReport(CustomerPrincipal principal, UUID accountId, String groupBy, int days) {
        AccountService.AccountDto account = accountService.getAuthorized(principal, accountId);
        int safeDays = Math.min(365, Math.max(7, days));
        Instant from = Instant.now().minus(Duration.ofDays(safeDays));

        Map<String, Object> totals = jdbc.queryForMap(
                """
                SELECT
                    COALESCE(SUM(CASE WHEN target_account_id = ? AND status = 'SUCCEEDED' THEN amount_minor ELSE 0 END), 0) AS inflow,
                    COALESCE(SUM(CASE WHEN source_account_id = ? AND status = 'SUCCEEDED' THEN amount_minor ELSE 0 END), 0) AS outflow,
                    COUNT(*) AS total_cnt,
                    COALESCE(SUM(CASE WHEN status = 'SUCCEEDED' THEN 1 ELSE 0 END), 0) AS ok_cnt,
                    COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0) AS fail_cnt,
                    COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0) AS pend_cnt
                FROM transactions
                WHERE (source_account_id = ? OR (target_account_id = ? AND (status = 'SUCCEEDED' OR type = 'DEPOSIT'))) AND created_at >= ?
                """,
                accountId, accountId, accountId, accountId, Timestamp.from(from)
        );
        long inflowMinor = ((Number) totals.get("inflow")).longValue();
        long outflowMinor = ((Number) totals.get("outflow")).longValue();
        long totalCnt = ((Number) totals.get("total_cnt")).longValue();
        long okCnt = ((Number) totals.get("ok_cnt")).longValue();
        long failCnt = ((Number) totals.get("fail_cnt")).longValue();
        long pendCnt = ((Number) totals.get("pend_cnt")).longValue();
        double successRate = totalCnt > 0 ? Math.round((okCnt * 1000.0) / totalCnt) / 10.0 : 100.0;

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate weekStart = today.minusDays(6);
        List<Map<String, Object>> dailyRows = jdbc.queryForList(
                """
                SELECT DATE(created_at AT TIME ZONE 'UTC') AS day,
                       COALESCE(SUM(amount_minor), 0) AS spent
                FROM transactions
                WHERE source_account_id = ? AND status = 'SUCCEEDED' AND created_at >= ?
                GROUP BY day
                """,
                accountId, Timestamp.from(weekStart.atStartOfDay().toInstant(ZoneOffset.UTC))
        );
        Map<LocalDate, Long> spendByDay = new HashMap<>();
        for (Map<String, Object> r : dailyRows) {
            LocalDate d = ((java.sql.Date) r.get("day")).toLocalDate();
            spendByDay.put(d, ((Number) r.get("spent")).longValue());
        }

        long maxDayMinor = 0;
        long weeklyTotalMinor = 0;
        for (int i = 0; i < 7; i++) {
            long val = spendByDay.getOrDefault(weekStart.plusDays(i), 0L);
            weeklyTotalMinor += val;
            if (val > maxDayMinor) maxDayMinor = val;
        }
        List<DailySpendPoint> weeklyPoints = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            LocalDate d = weekStart.plusDays(i);
            long val = spendByDay.getOrDefault(d, 0L);
            String label = d.getDayOfWeek().name().substring(0, 3);
            weeklyPoints.add(new DailySpendPoint(label, d, MoneyUtils.toMajor(val), maxDayMinor > 0 && val == maxDayMinor));
        }

        List<CategoryBreakdown> categories = jdbc.query(
                """
                SELECT category, COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS cnt
                FROM transactions
                WHERE source_account_id = ? AND status = 'SUCCEEDED' AND created_at >= ?
                GROUP BY category
                ORDER BY total DESC
                """,
                (rs, rowNum) -> new CategoryBreakdown(
                        rs.getString("category"),
                        MoneyUtils.toMajor(rs.getLong("total")),
                        rs.getLong("cnt")
                ),
                accountId, Timestamp.from(from)
        );

        String truncUnit = switch (groupBy == null ? "day" : groupBy.toLowerCase()) {
            case "week" -> "week";
            case "month" -> "month";
            default -> "day";
        };
        List<PeriodBucket> buckets = jdbc.query(
                """
                SELECT TO_CHAR(DATE_TRUNC(?, created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket,
                       COALESCE(SUM(CASE WHEN target_account_id = ? AND status = 'SUCCEEDED' THEN amount_minor ELSE 0 END), 0) AS inflow,
                       COALESCE(SUM(CASE WHEN source_account_id = ? AND status = 'SUCCEEDED' THEN amount_minor ELSE 0 END), 0) AS outflow
                FROM transactions
                WHERE (source_account_id = ? OR target_account_id = ?) AND created_at >= ?
                GROUP BY bucket
                ORDER BY bucket ASC
                """,
                (rs, rowNum) -> {
                    long inM = rs.getLong("inflow");
                    long outM = rs.getLong("outflow");
                    return new PeriodBucket(
                            rs.getString("bucket"),
                            MoneyUtils.toMajor(inM),
                            MoneyUtils.toMajor(outM),
                            MoneyUtils.toMajor(inM - outM)
                    );
                },
                truncUnit, accountId, accountId, accountId, accountId, Timestamp.from(from)
        );

        return new AccountReportDto(
                accountId,
                account.currency(),
                MoneyUtils.toMajor(inflowMinor),
                MoneyUtils.toMajor(outflowMinor),
                MoneyUtils.toMajor(inflowMinor - outflowMinor),
                okCnt,
                failCnt,
                pendCnt,
                successRate,
                MoneyUtils.toMajor(weeklyTotalMinor),
                weeklyPoints,
                categories,
                buckets
        );
    }

    public SystemReportDto getSystemReport(int days) {
        int safeDays = Math.min(365, Math.max(1, days));
        Instant from = Instant.now().minus(Duration.ofDays(safeDays));

        Long customers = jdbc.queryForObject("SELECT COUNT(*) FROM customers", Long.class);
        Long accounts = jdbc.queryForObject("SELECT COUNT(*) FROM accounts", Long.class);
        Map<String, Object> agg = jdbc.queryForMap(
                """
                SELECT
                    COUNT(*) AS total_cnt,
                    COALESCE(SUM(CASE WHEN status = 'SUCCEEDED' THEN 1 ELSE 0 END), 0) AS ok_cnt,
                    COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0) AS fail_cnt,
                    COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0) AS pend_cnt
                FROM transactions
                WHERE created_at >= ?
                """,
                Timestamp.from(from)
        );
        long totalCnt = ((Number) agg.get("total_cnt")).longValue();
        long okCnt = ((Number) agg.get("ok_cnt")).longValue();
        long failCnt = ((Number) agg.get("fail_cnt")).longValue();
        long pendCnt = ((Number) agg.get("pend_cnt")).longValue();
        double rate = totalCnt > 0 ? Math.round((okCnt * 1000.0) / totalCnt) / 10.0 : 100.0;

        List<CurrencyVolume> volumes = jdbc.query(
                """
                SELECT currency, COALESCE(SUM(amount_minor), 0) AS vol, COUNT(*) AS cnt
                FROM transactions
                WHERE status = 'SUCCEEDED' AND created_at >= ?
                GROUP BY currency
                ORDER BY currency ASC
                """,
                (rs, rowNum) -> new CurrencyVolume(
                        rs.getString("currency"),
                        MoneyUtils.toMajor(rs.getLong("vol")),
                        rs.getLong("cnt")
                ),
                Timestamp.from(from)
        );

        return new SystemReportDto(
                customers != null ? customers : 0L,
                accounts != null ? accounts : 0L,
                totalCnt,
                okCnt,
                failCnt,
                pendCnt,
                rate,
                volumes
        );
    }
}
