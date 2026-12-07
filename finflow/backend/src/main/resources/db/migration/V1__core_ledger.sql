CREATE TABLE customers (
    id UUID PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    role VARCHAR(24) NOT NULL DEFAULT 'CUSTOMER',
    tier VARCHAR(32) NOT NULL DEFAULT 'Premium Member',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE accounts (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    name VARCHAR(80) NOT NULL,
    account_number VARCHAR(32) NOT NULL UNIQUE,
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('TRY', 'USD')),
    balance_minor BIGINT NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_accounts_customer ON accounts(customer_id);

CREATE TABLE transactions (
    id UUID PRIMARY KEY,
    reference_code VARCHAR(32) NOT NULL UNIQUE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER')),
    status VARCHAR(20) NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('TRY', 'USD')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    source_account_id UUID REFERENCES accounts(id),
    target_account_id UUID REFERENCES accounts(id),
    category VARCHAR(32) NOT NULL DEFAULT 'Transfer',
    counterparty_name VARCHAR(120) NOT NULL,
    description VARCHAR(240),
    failure_reason VARCHAR(240),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT chk_tx_accounts CHECK (
        (type = 'DEPOSIT' AND source_account_id IS NULL AND target_account_id IS NOT NULL) OR
        (type = 'WITHDRAWAL' AND source_account_id IS NOT NULL AND target_account_id IS NULL) OR
        (type = 'TRANSFER' AND source_account_id IS NOT NULL AND target_account_id IS NOT NULL AND source_account_id <> target_account_id)
    )
);

CREATE INDEX idx_tx_source_created ON transactions(source_account_id, created_at DESC, id DESC);
CREATE INDEX idx_tx_target_created ON transactions(target_account_id, created_at DESC, id DESC);
CREATE INDEX idx_tx_category ON transactions(category);
CREATE INDEX idx_tx_status ON transactions(status);

CREATE TABLE idempotency_keys (
    idempotency_key VARCHAR(128) NOT NULL,
    actor_id VARCHAR(128) NOT NULL,
    operation VARCHAR(32) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    transaction_id UUID NOT NULL REFERENCES transactions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (actor_id, operation, idempotency_key)
);

CREATE TABLE saved_recipients (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    full_name VARCHAR(120) NOT NULL,
    account_number VARCHAR(32) NOT NULL,
    bank_name VARCHAR(80) NOT NULL DEFAULT 'FinFlow Bank',
    nickname VARCHAR(60),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (customer_id, account_number)
);

CREATE INDEX idx_recipients_customer ON saved_recipients(customer_id);
