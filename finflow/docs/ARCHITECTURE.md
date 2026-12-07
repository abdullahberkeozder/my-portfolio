# FinFlow — Architecture & Engineering Decisions

This document describes the architectural design, concurrency controls, data-consistency guarantees, and technical trade-offs behind **FinFlow**.

---

## 1. Architectural Style: Modular Monolith

FinFlow is structured as a **domain-oriented modular monolith** on **Java 21 + Spring Boot 3.5** backed by **PostgreSQL 16** and a **React 19 + TypeScript** SPA:

- `auth/` — Stateless HTTP Basic + BCrypt authentication, customer registration, password reset, and demo seeding.
- `customer/` — Customer directory, creation, and profile updates with role-based access (`ADMIN` vs `CUSTOMER`).
- `account/` — Multi-currency (`USD`, `TRY`) wallet lifecycle (`ACTIVE`, `FROZEN`, `CLOSED`) and balance queries.
- `transaction/` — Core financial ledger (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`), idempotency enforcement, deterministic row locking, failure audit recording, filtered history, and CSV export.
- `report/` — Account-level cash-flow analytics (daily/weekly/monthly buckets, 7-day spending chart, category breakdown, success/failure statistics) and admin system-wide reports.
- `ingestion/` — Asynchronous constant-memory (`O(chunkSize)`) CSV customer onboarding engine scaling to 1,000,000 rows per file, 11-digit National ID & KYC validation, multi-layer deduplication, and streaming CSV error exports.
- `recipient/`, `savings/`, `recurring/`, `card/`, `profile/` — Consumer banking modules built cleanly on top of the core ledger.

**Why Spring JDBC over ORM/JPA?**  
Financial ledger operations require explicit SQL control over row-level lock ordering (`ORDER BY id ASC FOR UPDATE`), `SET LOCAL lock_timeout`, and predictable query plans without hidden lazy-loading or flush-order surprises.

---

## 2. Exact Monetary Representation

All monetary columns (`balance_minor`, `amount_minor`, `target_minor`, `saved_minor`, card limits) are stored as **`BIGINT` minor units** (cents for `USD`, kuruş for `TRY`). Conversion to/from `BigDecimal` happens strictly at the API boundary in `MoneyUtils` with `RoundingMode.HALF_UP`. This prevents IEEE-754 floating-point drift and guarantees exact conservation of funds across transfers.

---

## 3. Concurrency & Deadlock Prevention

Under high concurrency, two opposing transfers (`A -> B` and `B -> A`) executed simultaneously will deadlock if each transaction locks its source account first and then waits for its target account.

FinFlow eliminates circular waits by **canonical lock ordering**:

```sql
SET LOCAL lock_timeout = '1000ms';
SELECT id, customer_id, name, account_number, currency, balance_minor, status
FROM accounts
WHERE id IN (?, ?)
ORDER BY id ASC
FOR UPDATE;
```

- Both accounts are always locked in ascending UUID order inside a single ACID transaction.
- If lock contention exceeds `MONEY_LOCK_TIMEOUT_MS` (default `1000ms`), PostgreSQL aborts the statement and the API returns `503 Service Unavailable (LOCK_TIMEOUT)` so clients can safely retry with the same `Idempotency-Key`.

---

## 4. Idempotency Protocol

Network timeouts between client and server can leave a client unsure whether a transfer succeeded. Every money-moving endpoint (`POST /deposits`, `POST /withdrawals`, `POST /transfers`) enforces an `Idempotency-Key` header:

1. The service computes a deterministic `SHA-256` digest of the operation and canonical request fields.
2. It looks up `(actor_id, operation, idempotency_key)` in `idempotency_keys`.
3. Outcomes:
   - **New key:** Executes the operation atomically, inserts into `transactions` and `idempotency_keys`, returns **`201 Created`**.
   - **Existing key + identical hash:** Returns the original transaction with **`200 OK`** without repeating the debit.
   - **Existing key + different hash:** Rejects with **`409 Conflict (IDEMPOTENCY_CONFLICT)`**.

---

## 5. Immutable Ledger & Failed Transaction Auditing

- **Database-Enforced Immutability (`V4__ledger_immutability_and_sequence.sql`):**
  - A `BEFORE DELETE` trigger (`trg_transactions_no_delete`) raises a `restrict_violation` exception if anything attempts to delete a row from `transactions`.
  - A `BEFORE UPDATE` trigger (`trg_transactions_no_update_final`) blocks mutations to finalized (`SUCCEEDED` or `FAILED`) ledger rows.
  - A PostgreSQL sequence (`tx_reference_seq`) generates collision-free, monotonically increasing `TRX-XXXXXX` reference numbers.
- **Durable `FAILED` Audit Trail (`FailedTransactionRecorder`):**
  - When a withdrawal, deposit, or transfer is rejected by a business rule (insufficient funds, frozen/closed account, currency mismatch), `FailedTransactionRecorder` writes a `FAILED` ledger entry with `failure_reason` using `@Transactional(propagation = Propagation.REQUIRES_NEW)`.
  - Even though the outer balance-mutating transaction rolls back cleanly, the failed attempt remains permanently auditable in transaction history and feeds the `failedCount` and `successRate` metrics in account & system reports.

---

## 6. Relational Data Model & Indexing

- **Core Tables:** `customers`, `accounts`, `transactions`, `idempotency_keys`, `saved_recipients`.
- **Extended Banking Tables:** `savings_goals`, `goal_activities`, `recurring_payments`, `cards`.
- **Key Constraints & Indexes:**
  - `CHECK (balance_minor >= 0)` and `CHECK (amount_minor > 0)` enforce non-negative invariants at the database layer.
  - `chk_tx_accounts` enforces valid source/target account combinations per transaction type (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`).
  - Composite descending indexes (`idx_tx_source_created`, `idx_tx_target_created`) accelerate paginated account history and date-range reporting queries.

---

## 7. High-Volume Pagination & Keyset Cursor Design

For transaction history (`GET /api/v1/accounts/{accountId}/transactions`), FinFlow supports two complementary pagination strategies:

1. **Keyset Cursor Pagination (`?cursor=<base64url>`):**
   - Uses a Base64URL-encoded `(created_at, id)` composite cursor (`TransactionCursor`) evaluated against the composite descending index `(source_account_id, created_at DESC, id DESC)`.
   - Fetches `LIMIT size + 1` rows to compute `hasNext` and `nextCursor` in **O(1)** index seek time, intentionally skipping `COUNT(*)` (`totalCount = -1`) to avoid full index scans on multi-million-row ledgers.
2. **Offset Pagination (`?page=0&size=10`):**
   - Supported for interactive dashboard tables and arbitrary sort orders (`sortBy=amount`), while still using `LIMIT size + 1` for accurate `hasNext` detection.

---

## 8. RFC 7807 Problem Details & Structured Validation Errors

`spring.mvc.problemdetails.enabled: true` is paired with a custom `@RestControllerAdvice` (`GlobalExceptionHandler`) so every error follows **RFC 7807** (`application/problem+json`) with machine-readable `code`, `timestamp`, and—for `@Valid` bean-validation failures—a structured `fieldErrors` list (`field`, `message`, `rejectedValue`) rather than only a generic `"Invalid request content."` message.

---

## 9. Bulk Customer Onboarding & 1M-Row Streaming CSV Ingestion

FinFlow's `ingestion` module is engineered to process CSV files up to **1,000,000 rows** under bounded heap memory while supporting concurrent multi-file uploads:

- **Constant-Memory Streaming (`O(chunkSize)`):** Uploaded multipart files are streamed to a temporary file (`MultipartFile.transferTo`), pre-scanned for data row count with a 64 KB buffer, and processed line by line via `BufferedReader` in **2,500-row chunks**. Full files are never materialized in JVM memory.
- **Parallel Worker Pool:** `IngestionAsyncConfig` configures a dedicated `ThreadPoolTaskExecutor` (`bulkImportExecutor`) so multiple uploaded CSV files execute concurrently without blocking HTTP request threads (`202 Accepted` + `Location` header).
- **Multi-Stage Deduplication & Batch Writes:**
  1. **Field & Checksum Validation (`CsvCustomerRowParser` + `NationalIdValidator`):** Validates all 8 columns (`Customer ID`, `First Name`, `Last Name`, `National ID` 11-digit modular checksum, `Email`, `Phone`, `Birth Date`, `Created Date`) and aggregates every per-row error.
  2. **Intra-Chunk Deduplication:** `HashSet` checks catch duplicates within the active 2,500-row chunk before touching PostgreSQL.
  3. **Batched Database Lookup:** A single `ANY(?)` PostgreSQL query checks `external_customer_id`, `national_id`, and `LOWER(email)` across the entire chunk.
  4. **Concurrent-Safe Batch Inserts:** Valid survivors are written via `JdbcTemplate.batchUpdate` with `reWriteBatchedInserts=true` and `ON CONFLICT DO NOTHING`, followed by an index-backed lookup on `import_job_id` to detect and audit any concurrent cross-file duplicate collisions.
- **Streaming Error Reports:** Failed and duplicate rows are persisted to `import_job_errors` with exact 1-based row numbers and streamed back to clients via `StreamingResponseBody` in 5,000-row keyset batches (`GET /api/v1/imports/{jobId}/errors/export.csv`).
