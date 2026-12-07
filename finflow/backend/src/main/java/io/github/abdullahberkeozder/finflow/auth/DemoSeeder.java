package io.github.abdullahberkeozder.finflow.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Component
public class DemoSeeder implements ApplicationRunner {
    public static final String DEMO_PASSWORD = "DemoPassword!2026";

    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final boolean seedEnabled;

    public DemoSeeder(
            JdbcTemplate jdbc,
            PasswordEncoder encoder,
            @Value("${finflow.demo.seed-enabled:true}") boolean seedEnabled
    ) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.seedEnabled = seedEnabled;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!seedEnabled) return;
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE email = 'alex@finflow.demo'",
                Integer.class
        );
        if (count != null && count > 0) return;

        UUID alexId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID sarahId = UUID.fromString("22222222-2222-2222-2222-222222222222");
        String hash = encoder.encode(DEMO_PASSWORD);

        jdbc.update(
                "INSERT INTO customers (id, full_name, email, password_hash, role, tier) VALUES (?, 'Alex Johnson', 'alex@finflow.demo', ?, 'CUSTOMER', 'Premium Member')",
                alexId, hash
        );
        jdbc.update(
                "INSERT INTO customers (id, full_name, email, password_hash, role, tier) VALUES (?, 'Sarah Williams', 'sarah@finflow.demo', ?, 'CUSTOMER', 'Premium Member')",
                sarahId, hash
        );

        UUID alexUsd = UUID.fromString("11111111-aaaa-1111-1111-111111111111");
        UUID alexTry = UUID.fromString("11111111-bbbb-1111-1111-111111111111");
        UUID sarahUsd = UUID.fromString("22222222-aaaa-2222-2222-222222222222");
        UUID sarahTry = UUID.fromString("22222222-bbbb-2222-2222-222222222222");

        jdbc.update("INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, 'Main USD Checking', 'FF-USD-4289-01', 'USD', 4259300, 'ACTIVE')", alexUsd, alexId);
        jdbc.update("INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, 'Istanbul TRY Account', 'FF-TRY-8821-02', 'TRY', 14850000, 'ACTIVE')", alexTry, alexId);
        jdbc.update("INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, 'Sarah USD Savings', 'FF-USD-4582-01', 'USD', 1842000, 'ACTIVE')", sarahUsd, sarahId);
        jdbc.update("INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, 'Sarah TRY Account', 'FF-TRY-3190-02', 'TRY', 6420000, 'ACTIVE')", sarahTry, sarahId);

        jdbc.update("INSERT INTO saved_recipients (id, customer_id, full_name, account_number, bank_name, nickname) VALUES (?, ?, 'Sarah Williams', 'FF-USD-4582-01', 'FinFlow USD', 'Sarah USD')", UUID.randomUUID(), alexId);
        jdbc.update("INSERT INTO saved_recipients (id, customer_id, full_name, account_number, bank_name, nickname) VALUES (?, ?, 'Sarah Williams (TRY)', 'FF-TRY-3190-02', 'FinFlow TRY', 'Sarah TRY')", UUID.randomUUID(), alexId);
        jdbc.update("INSERT INTO saved_recipients (id, customer_id, full_name, account_number, bank_name, nickname) VALUES (?, ?, 'Alex Johnson', 'FF-USD-4289-01', 'FinFlow USD', 'Alex USD')", UUID.randomUUID(), sarahId);

        Instant now = Instant.now();
        seedTx("TRX-90001", "DEPOSIT", "SUCCEEDED", "USD", 240000, null, alexUsd, "Income", "Upwork Escrow", "Client milestone payout", now.minus(5, ChronoUnit.DAYS));
        seedTx("TRX-90002", "WITHDRAWAL", "SUCCEEDED", "USD", 14250, alexUsd, null, "Shopping", "Whole Foods Market", "Weekly groceries", now.minus(4, ChronoUnit.DAYS));
        seedTx("TRX-90003", "WITHDRAWAL", "SUCCEEDED", "USD", 1599, alexUsd, null, "Services", "Netflix Subscription", "Monthly streaming plan", now.minus(3, ChronoUnit.DAYS));
        seedTx("TRX-90004", "WITHDRAWAL", "SUCCEEDED", "USD", 64500, alexUsd, null, "Shopping", "Apple Store", "Accessories & peripherals", now.minus(2, ChronoUnit.DAYS));
        seedTx("TRX-90005", "WITHDRAWAL", "SUCCEEDED", "USD", 4520, alexUsd, null, "Services", "City Water Bill", "Monthly utility payment", now.minus(1, ChronoUnit.DAYS));
        seedTx("TRX-90006", "TRANSFER", "SUCCEEDED", "USD", 35000, alexUsd, sarahUsd, "Transfer", "Sarah Williams", "Shared studio expenses", now.minus(6, ChronoUnit.HOURS));
        seedTx("TRX-90007", "WITHDRAWAL", "SUCCEEDED", "USD", 2480, alexUsd, null, "Food", "Artisan Roasters", "Team coffee & lunch", now.minus(2, ChronoUnit.HOURS));
        seedTx("TRX-90008", "DEPOSIT", "SUCCEEDED", "TRY", 4500000, null, alexTry, "Income", "Salary Deposit", "Monthly payroll", now.minus(3, ChronoUnit.DAYS));
        seedTx("TRX-90009", "TRANSFER", "SUCCEEDED", "TRY", 125000, alexTry, sarahTry, "Transfer", "Sarah Williams", "Dinner split", now.minus(1, ChronoUnit.DAYS));

        // Seed Phase 2 Profile details
        jdbc.update(
                "UPDATE customers SET phone = '+1 (415) 555-0192', street_address = '1245 Market Street, Suite 400', city = 'San Francisco', state_region = 'CA', zip_code = '94103', two_factor_enabled = TRUE WHERE id = ?",
                alexId
        );

        // Seed Phase 2 Savings Goals & Activities
        UUID carGoal = UUID.fromString("33333333-1111-1111-1111-111111111111");
        UUID emergencyGoal = UUID.fromString("33333333-2222-2222-2222-222222222222");
        UUID vacationGoal = UUID.fromString("33333333-3333-3333-3333-333333333333");
        java.time.LocalDate today = java.time.LocalDate.now();

        jdbc.update(
                """
                INSERT INTO savings_goals (id, customer_id, linked_account_id, name, icon, currency, target_minor, saved_minor,
                    target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor, smart_stash_enabled)
                VALUES (?, ?, ?, 'New Car Fund', 'car', 'USD', 2000000, 1500000, ?, TRUE, TRUE, 20000, FALSE)
                """,
                carGoal, alexId, alexUsd, java.sql.Date.valueOf(today.plusMonths(6))
        );
        jdbc.update(
                """
                INSERT INTO savings_goals (id, customer_id, linked_account_id, name, icon, currency, target_minor, saved_minor,
                    target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor, smart_stash_enabled)
                VALUES (?, ?, ?, 'Emergency Fund', 'shield', 'USD', 1000000, 850000, NULL, TRUE, TRUE, 30000, TRUE)
                """,
                emergencyGoal, alexId, alexUsd
        );
        jdbc.update(
                """
                INSERT INTO savings_goals (id, customer_id, linked_account_id, name, icon, currency, target_minor, saved_minor,
                    target_date, round_ups_enabled, monthly_recurring_enabled, monthly_recurring_minor, smart_stash_enabled)
                VALUES (?, ?, ?, 'Summer Vacation', 'umbrella', 'USD', 500000, 120000, ?, FALSE, TRUE, 15000, FALSE)
                """,
                vacationGoal, alexId, alexUsd, java.sql.Date.valueOf(today.plusMonths(8))
        );

        jdbc.update("INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor, created_at) VALUES (?, ?, 'Monthly Deposit', 'RECURRING', 20000, ?)", UUID.randomUUID(), carGoal, java.sql.Timestamp.from(now.minus(2, ChronoUnit.DAYS)));
        jdbc.update("INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor, created_at) VALUES (?, ?, 'Reached 50% Milestone', 'MILESTONE', 0, ?)", UUID.randomUUID(), carGoal, java.sql.Timestamp.from(now.minus(10, ChronoUnit.DAYS)));
        jdbc.update("INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor, created_at) VALUES (?, ?, 'Interest Earned', 'INTEREST', 4215, ?)", UUID.randomUUID(), carGoal, java.sql.Timestamp.from(now.minus(14, ChronoUnit.DAYS)));
        jdbc.update("INSERT INTO goal_activities (id, goal_id, description, activity_type, amount_minor, created_at) VALUES (?, ?, 'Round-ups Transfer', 'AUTO_SAVE', 1842, ?)", UUID.randomUUID(), carGoal, java.sql.Timestamp.from(now.minus(18, ChronoUnit.DAYS)));

        // Seed Phase 2 Recurring Payments
        jdbc.update(
                """
                INSERT INTO recurring_payments (id, customer_id, source_account_id, merchant_name, subtitle, currency, amount_minor,
                    frequency, category, next_payment_date, status, overdraft_protection)
                VALUES (?, ?, ?, 'House Rent', 'Landlord: Riverside Properties', 'USD', 185000, 'MONTHLY', 'Housing', ?, 'ACTIVE', TRUE)
                """,
                UUID.randomUUID(), alexId, alexUsd, java.sql.Date.valueOf(today.plusDays(2))
        );
        jdbc.update(
                """
                INSERT INTO recurring_payments (id, customer_id, source_account_id, merchant_name, subtitle, currency, amount_minor,
                    frequency, category, next_payment_date, status, overdraft_protection)
                VALUES (?, ?, ?, 'Adobe Creative', 'Subscription', 'USD', 5499, 'MONTHLY', 'Services', ?, 'ACTIVE', TRUE)
                """,
                UUID.randomUUID(), alexId, alexUsd, java.sql.Date.valueOf(today.plusDays(3))
        );
        jdbc.update(
                """
                INSERT INTO recurring_payments (id, customer_id, source_account_id, merchant_name, subtitle, currency, amount_minor,
                    frequency, category, next_payment_date, status, overdraft_protection)
                VALUES (?, ?, ?, 'Netflix', 'Subscription Service', 'USD', 1599, 'MONTHLY', 'Entertainment', ?, 'ACTIVE', TRUE)
                """,
                UUID.randomUUID(), alexId, alexUsd, java.sql.Date.valueOf(today.plusDays(12))
        );
        jdbc.update(
                """
                INSERT INTO recurring_payments (id, customer_id, source_account_id, merchant_name, subtitle, currency, amount_minor,
                    frequency, category, next_payment_date, status, overdraft_protection)
                VALUES (?, ?, ?, 'Gym Membership', 'Equinox Fitness', 'USD', 4500, 'MONTHLY', 'Health', ?, 'ACTIVE', TRUE)
                """,
                UUID.randomUUID(), alexId, alexUsd, java.sql.Date.valueOf(today.plusDays(15))
        );

        // Seed Phase 3 Cards (Physical Premium Debit + Virtual Card)
        jdbc.update(
                """
                INSERT INTO cards (id, customer_id, account_id, label, card_type, network, theme, holder_name,
                    last4, masked_number, expiry_date, cvv_code, pin_hash, billing_address,
                    frozen, international_enabled, contactless_enabled,
                    daily_atm_limit_minor, daily_atm_max_minor, daily_purchase_limit_minor, daily_purchase_max_minor, status)
                VALUES (?, ?, ?, 'Premium Debit', 'PHYSICAL', 'VISA', 'OBSIDIAN', 'ALEX JOHNSON',
                    '1024', '4289 •••• •••• 1024', '09/28', '842', ?, '1245 Market Street, Suite 400, San Francisco, CA 94103',
                    FALSE, TRUE, TRUE, 50000, 200000, 850000, 1000000, 'ACTIVE')
                """,
                UUID.fromString("44444444-1111-1111-1111-111111111111"), alexId, alexUsd, encoder.encode("4289")
        );
        jdbc.update(
                """
                INSERT INTO cards (id, customer_id, account_id, label, card_type, network, theme, holder_name,
                    last4, masked_number, expiry_date, cvv_code, pin_hash, billing_address,
                    frozen, international_enabled, contactless_enabled,
                    daily_atm_limit_minor, daily_atm_max_minor, daily_purchase_limit_minor, daily_purchase_max_minor, status)
                VALUES (?, ?, ?, 'Virtual Card', 'VIRTUAL', 'VISA', 'INDIGO', 'ALEX JOHNSON',
                    '8831', '5521 •••• •••• 8831', '11/28', '319', ?, '1245 Market Street, Suite 400, San Francisco, CA 94103',
                    FALSE, TRUE, TRUE, 20000, 200000, 350000, 1000000, 'ACTIVE')
                """,
                UUID.fromString("44444444-2222-2222-2222-222222222222"), alexId, alexUsd, encoder.encode("8831")
        );
    }

    private void seedTx(String ref, String type, String status, String currency, long minor,
                        UUID sourceId, UUID targetId, String category, String counterparty, String desc, Instant at) {
        jdbc.update(
                """
                INSERT INTO transactions (id, reference_code, type, status, currency, amount_minor,
                    source_account_id, target_account_id, category, counterparty_name, description, created_at, completed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID(), ref, type, status, currency, minor,
                sourceId, targetId, category, counterparty, desc, java.sql.Timestamp.from(at), java.sql.Timestamp.from(at)
        );
    }
}
