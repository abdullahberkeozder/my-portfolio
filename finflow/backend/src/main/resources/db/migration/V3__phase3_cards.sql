-- Phase 3: Physical & Virtual Cards, Spending Limits, Security Controls

CREATE TABLE cards (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    label VARCHAR(80) NOT NULL,
    card_type VARCHAR(20) NOT NULL CHECK (card_type IN ('PHYSICAL', 'VIRTUAL')),
    network VARCHAR(20) NOT NULL DEFAULT 'VISA',
    theme VARCHAR(24) NOT NULL DEFAULT 'OBSIDIAN',
    holder_name VARCHAR(120) NOT NULL,
    last4 VARCHAR(4) NOT NULL,
    masked_number VARCHAR(32) NOT NULL,
    expiry_date VARCHAR(7) NOT NULL,
    cvv_code VARCHAR(4) NOT NULL,
    pin_hash VARCHAR(100) NOT NULL,
    billing_address VARCHAR(240),
    frozen BOOLEAN NOT NULL DEFAULT FALSE,
    international_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    contactless_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    daily_atm_limit_minor BIGINT NOT NULL DEFAULT 50000 CHECK (daily_atm_limit_minor >= 0),
    daily_atm_max_minor BIGINT NOT NULL DEFAULT 200000,
    daily_purchase_limit_minor BIGINT NOT NULL DEFAULT 850000 CHECK (daily_purchase_limit_minor >= 0),
    daily_purchase_max_minor BIGINT NOT NULL DEFAULT 1000000,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'REPLACED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cards_customer ON cards(customer_id, created_at ASC);
