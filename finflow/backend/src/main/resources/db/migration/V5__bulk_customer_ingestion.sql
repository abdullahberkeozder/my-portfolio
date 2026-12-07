-- V5: Bulk Customer Onboarding & High-Volume CSV Ingestion Engine

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS external_customer_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS first_name VARCHAR(80),
    ADD COLUMN IF NOT EXISTS last_name VARCHAR(80),
    ADD COLUMN IF NOT EXISTS national_id VARCHAR(11),
    ADD COLUMN IF NOT EXISTS birth_date DATE,
    ADD COLUMN IF NOT EXISTS source_created_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS onboarding_source VARCHAR(24) NOT NULL DEFAULT 'SELF_SERVICE',
    ADD COLUMN IF NOT EXISTS import_job_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_external_id
    ON customers(external_customer_id)
    WHERE external_customer_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_national_id
    ON customers(national_id)
    WHERE national_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_lower_email
    ON customers(LOWER(email));

CREATE INDEX IF NOT EXISTS idx_customers_import_job
    ON customers(import_job_id)
    WHERE import_job_id IS NOT NULL;

CREATE SEQUENCE IF NOT EXISTS import_job_seq START WITH 100001 INCREMENT BY 1;

CREATE TABLE import_jobs (
    id UUID PRIMARY KEY,
    job_reference VARCHAR(32) NOT NULL UNIQUE,
    uploaded_by UUID NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes >= 0),
    status VARCHAR(28) NOT NULL CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED')),
    total_rows BIGINT NOT NULL DEFAULT 0,
    processed_rows BIGINT NOT NULL DEFAULT 0,
    succeeded_rows BIGINT NOT NULL DEFAULT 0,
    failed_rows BIGINT NOT NULL DEFAULT 0,
    duplicate_rows BIGINT NOT NULL DEFAULT 0,
    failure_summary VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_import_jobs_created ON import_jobs(created_at DESC);

CREATE TABLE import_job_errors (
    id BIGSERIAL PRIMARY KEY,
    job_id UUID NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
    row_number BIGINT NOT NULL,
    error_type VARCHAR(20) NOT NULL CHECK (error_type IN ('VALIDATION', 'DUPLICATE')),
    external_customer_id VARCHAR(120),
    error_message VARCHAR(500) NOT NULL,
    raw_record VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_import_errors_job_row ON import_job_errors(job_id, row_number ASC);
CREATE INDEX idx_import_errors_job_type ON import_job_errors(job_id, error_type, row_number ASC);
