package io.github.abdullahberkeozder.finflow.savings;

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
public class SavingsService {
    private final JdbcTemplate jdbc;
    private final AccountService accountService;

    public SavingsService(JdbcTemplate jdbc, AccountService accountService) {
        this.jdbc = jdbc;
        this.accountService = accountService;
    }

    public record GoalActivityDto(UUID id, String description, String activityType, BigDecimal amount, Instant createdAt) {}

    public record SavingsGoalDto(
            UUID id,
            UUID linkedAccountId,
            String name,
            String icon,
            String currency,
            BigDecimal targetAmount,
            BigDecimal savedAmount,
            int progressPercent,
            LocalDate targetDate,
            boolean roundUpsEnabled,
            boolean monthlyRecurringEnabled,
            BigDecimal monthlyRecurringAmount,
            boolean smartStashEnabled,
            Instant createdAt
    ) {}

    public record SavingsOverviewDto(
            BigDecimal totalSavedUsd,
            BigDecimal totalSavedTry,
            BigDecimal estimatedMonthlyInterestUsd,
            List<SavingsGoalDto> goals
    ) {}

    public record SavingsGoalDetailDto(
            SavingsGoalDto goal,
            List<GoalActivityDto> activities
    ) {}

    public SavingsOverviewDto overview(UUID customerId) {
        List<SavingsGoalDto> goals = jdbc.query(
                """
                SELECT id, linked_account_id, name, icon, currency, target_minor, saved_minor,
                       target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor,
                       smart_stash_enabled, created_at
                FROM savings_goals
                WHERE customer_id = ?
                ORDER BY created_at ASC
                """,
                (rs, rowNum) -> mapGoal(rs),
                customerId
        );
        long usdMinor = 0;
        long tryMinor = 0;
        for (SavingsGoalDto g : goals) {
            long m = MoneyUtils.toMinor(g.savedAmount().max(BigDecimal.valueOf(0.01)));
            if (g.savedAmount().compareTo(BigDecimal.ZERO) == 0) m = 0;
            if ("USD".equals(g.currency())) usdMinor += m;
            else tryMinor += m;
        }
        long interestMinor = Math.round(usdMinor * 0.0021); // ~2.5% APY monthly estimate
        return new SavingsOverviewDto(
                MoneyUtils.toMajor(usdMinor),
                MoneyUtils.toMajor(tryMinor),
                MoneyUtils.toMajor(interestMinor),
                goals
        );
    }

    public SavingsGoalDetailDto detail(UUID customerId, UUID goalId) {
        SavingsGoalDto goal = getOwnedGoal(customerId, goalId);
        List<GoalActivityDto> activities = jdbc.query(
                """
                SELECT id, description, activity_type, amount_minor, created_at
                FROM goal_activities
                WHERE goal_id = ?
                ORDER BY created_at DESC
                LIMIT 30
                """,
                (rs, rowNum) -> new GoalActivityDto(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("description"),
                        rs.getString("activity_type"),
                        MoneyUtils.toMajor(rs.getLong("amount_minor")),
                        rs.getTimestamp("created_at").toInstant()
                ),
                goalId
        );
        return new SavingsGoalDetailDto(goal, activities);
    }

    @Transactional
    public SavingsGoalDto create(CustomerPrincipal principal, UUID linkedAccountId, String name, String icon,
                                 String currency, BigDecimal targetAmount, LocalDate targetDate,
                                 boolean roundUps, boolean monthlyRecurring, BigDecimal monthlyAmount, boolean smartStash) {
        if (linkedAccountId != null) {
            accountService.getAuthorized(principal, linkedAccountId);
        }
        String normCur = currency.trim().toUpperCase();
        if (!"USD".equals(normCur) && !"TRY".equals(normCur)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_CURRENCY", "Currency must be USD or TRY.");
        }
        long targetMinor = MoneyUtils.toMinor(targetAmount);
        long monthlyMinor = (monthlyAmount != null && monthlyAmount.compareTo(BigDecimal.ZERO) > 0)
                ? MoneyUtils.toMinor(monthlyAmount) : 0L;

        UUID id = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO savings_goals (id, customer_id, linked_account_id, name, icon, currency, target_minor,
                    saved_minor, target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor, smart_stash_enabled)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
                """,
                id, principal.id(), linkedAccountId, name.trim(),
                (icon == null || icon.isBlank()) ? "target" : icon.trim(),
                normCur, targetMinor, targetDate != null ? Date.valueOf(targetDate) : null,
                roundUps, monthlyRecurring, monthlyMinor, smartStash
        );
        jdbc.update(
                "INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor) VALUES (?, ?, ?, 'MILESTONE', 0)",
                UUID.randomUUID(), id, "Created savings goal \"" + name.trim() + "\""
        );
        return getOwnedGoal(principal.id(), id);
    }

    @Transactional
    public SavingsGoalDto update(UUID customerId, UUID goalId, String name, String icon,
                                 BigDecimal targetAmount, LocalDate targetDate,
                                 Boolean roundUps, Boolean monthlyRecurring, BigDecimal monthlyAmount, Boolean smartStash) {
        SavingsGoalDto current = getOwnedGoal(customerId, goalId);
        String nextName = (name != null && !name.isBlank()) ? name.trim() : current.name();
        String nextIcon = (icon != null && !icon.isBlank()) ? icon.trim() : current.icon();
        long nextTarget = targetAmount != null ? MoneyUtils.toMinor(targetAmount) : MoneyUtils.toMinor(current.targetAmount());
        LocalDate nextDate = targetDate != null ? targetDate : current.targetDate();
        boolean nextRound = roundUps != null ? roundUps : current.roundUpsEnabled();
        boolean nextMonthly = monthlyRecurring != null ? monthlyRecurring : current.monthlyRecurringEnabled();
        long nextMonthlyMinor = monthlyAmount != null
                ? (monthlyAmount.compareTo(BigDecimal.ZERO) > 0 ? MoneyUtils.toMinor(monthlyAmount) : 0L)
                : (current.monthlyRecurringAmount().compareTo(BigDecimal.ZERO) > 0 ? MoneyUtils.toMinor(current.monthlyRecurringAmount()) : 0L);
        boolean nextSmart = smartStash != null ? smartStash : current.smartStashEnabled();

        jdbc.update(
                """
                UPDATE savings_goals
                SET name = ?, icon = ?, target_minor = ?, target_date = ?,
                    round_ups_enabled = ?, monthly_recurring_enabled = ?, monthly_recurring_minor = ?, smart_stash_enabled = ?
                WHERE id = ? AND customer_id = ?
                """,
                nextName, nextIcon, nextTarget, nextDate != null ? Date.valueOf(nextDate) : null,
                nextRound, nextMonthly, nextMonthlyMinor, nextSmart, goalId, customerId
        );
        return getOwnedGoal(customerId, goalId);
    }

    @Transactional
    public SavingsGoalDto contribute(CustomerPrincipal principal, UUID goalId, UUID sourceAccountId, BigDecimal amount) {
        SavingsGoalDto goal = getOwnedGoal(principal.id(), goalId);
        AccountService.AccountDto account = accountService.getAuthorized(principal, sourceAccountId);
        if (!account.currency().equals(goal.currency())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CURRENCY_MISMATCH",
                    "Source account currency (" + account.currency() + ") must match goal currency (" + goal.currency() + ").");
        }
        long minor = MoneyUtils.toMinor(amount);
        Long currentBal = jdbc.queryForObject("SELECT balance_minor FROM accounts WHERE id = ? FOR UPDATE", Long.class, sourceAccountId);
        if (currentBal == null || currentBal < minor) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INSUFFICIENT_FUNDS", "Insufficient balance on selected account.");
        }

        jdbc.update("UPDATE accounts SET balance_minor = balance_minor - ? WHERE id = ?", minor, sourceAccountId);
        jdbc.update("UPDATE savings_goals SET saved_minor = saved_minor + ?, linked_account_id = ? WHERE id = ?", minor, sourceAccountId, goalId);
        jdbc.update(
                "INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor) VALUES (?, ?, ?, 'CONTRIBUTION', ?)",
                UUID.randomUUID(), goalId, "Manual transfer from " + account.name(), minor
        );
        return getOwnedGoal(principal.id(), goalId);
    }

    @Transactional
    public void delete(UUID customerId, UUID goalId) {
        SavingsGoalDto goal = getOwnedGoal(customerId, goalId);
        if (goal.linkedAccountId() != null && goal.savedAmount().compareTo(BigDecimal.ZERO) > 0) {
            long refundMinor = MoneyUtils.toMinor(goal.savedAmount());
            jdbc.update("UPDATE accounts SET balance_minor = balance_minor + ? WHERE id = ? AND customer_id = ?",
                    refundMinor, goal.linkedAccountId(), customerId);
        }
        jdbc.update("DELETE FROM savings_goals WHERE id = ? AND customer_id = ?", goalId, customerId);
    }

    private SavingsGoalDto getOwnedGoal(UUID customerId, UUID goalId) {
        List<SavingsGoalDto> rows = jdbc.query(
                """
                SELECT id, linked_account_id, name, icon, currency, target_minor, saved_minor,
                       target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor,
                       smart_stash_enabled, created_at
                FROM savings_goals
                WHERE id = ? AND customer_id = ?
                """,
                (rs, rowNum) -> mapGoal(rs),
                goalId, customerId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "GOAL_NOT_FOUND", "Savings goal not found.");
        }
        return rows.getFirst();
    }

    private SavingsGoalDto mapGoal(java.sql.ResultSet rs) throws java.sql.SQLException {
        long targetMinor = rs.getLong("target_minor");
        long savedMinor = rs.getLong("saved_minor");
        int pct = targetMinor > 0 ? (int) Math.min(100, Math.round((savedMinor * 100.0) / targetMinor)) : 0;
        String linkedRaw = rs.getString("linked_account_id");
        Date td = rs.getDate("target_date");
        return new SavingsGoalDto(
                UUID.fromString(rs.getString("id")),
                linkedRaw != null ? UUID.fromString(linkedRaw) : null,
                rs.getString("name"),
                rs.getString("icon"),
                rs.getString("currency"),
                MoneyUtils.toMajor(targetMinor),
                MoneyUtils.toMajor(savedMinor),
                pct,
                td != null ? td.toLocalDate() : null,
                rs.getBoolean("round_ups_enabled"),
                rs.getBoolean("monthly_recurring_enabled"),
                MoneyUtils.toMajor(rs.getLong("monthly_recurring_minor")),
                rs.getBoolean("smart_stash_enabled"),
                rs.getTimestamp("created_at").toInstant()
        );
    }
}
