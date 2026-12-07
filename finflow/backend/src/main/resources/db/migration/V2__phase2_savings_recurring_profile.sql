-- Phase 2: Savings & Goals, Recurring Payments, and Profile/Settings preferences

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS phone VARCHAR(40),
    ADD COLUMN IF NOT EXISTS street_address VARCHAR(180),
    ADD COLUMN IF NOT EXISTS city VARCHAR(80),
    ADD COLUMN IF NOT EXISTS state_region VARCHAR(80),
    ADD COLUMN IF NOT EXISTS zip_code VARCHAR(24),
    ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS biometric_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS sms_alerts BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS push_notifications BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE savings_goals (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    linked_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(32) NOT NULL DEFAULT 'car',
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('USD', 'TRY')),
    target_minor BIGINT NOT NULL CHECK (target_minor > 0),
    saved_minor BIGINT NOT NULL DEFAULT 0 CHECK (saved_minor >= 0),
    target_date DATE,
    round_ups_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    monthly_recurring_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    monthly_recurring_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_recurring_minor >= 0),
    smart_stash_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_savings_goals_customer ON savings_goals(customer_id);

CREATE TABLE goal_activities (
    id UUID PRIMARY KEY,
    goal_id UUID NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
    description VARCHAR(160) NOT NULL,
    activity_type VARCHAR(24) NOT NULL CHECK (activity_type IN ('RECURRING', 'MILESTONE', 'INTEREST', 'AUTO_SAVE', 'CONTRIBUTION')),
    amount_minor BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_goal_activities_goal ON goal_activities(goal_id, created_at DESC);

CREATE TABLE recurring_payments (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    source_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    merchant_name VARCHAR(120) NOT NULL,
    subtitle VARCHAR(140),
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('USD', 'TRY')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY')),
    category VARCHAR(32) NOT NULL DEFAULT 'Services',
    next_payment_date DATE NOT NULL,
    end_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED')),
    pause_until VARCHAR(40),
    overdraft_protection BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recurring_customer ON recurring_payments(customer_id, next_payment_date ASC);
