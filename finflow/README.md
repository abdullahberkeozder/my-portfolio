# FinFlow — Multi-Currency Financial Ledger, Digital Banking & High-Volume Customer Onboarding Platform

**FinFlow** is a full-stack financial ledger, digital banking, and enterprise customer operations platform engineered with **Java 21**, **Spring Boot 3.5**, **PostgreSQL 16 (Flyway)**, and **React 19 + TypeScript (Vite)**.

Built to unify **bank-grade transactional ledger correctness** (`BIGINT` minor-unit accounting, deadlock-free deterministic row locking, immutable ledger triggers, and strict `Idempotency-Key` enforcement) with a **1,000,000-row streaming Bulk Customer Onboarding & CSV Ingestion Engine** (`O(chunkSize)` constant memory, async parallel workers, 8-column KYC + 11-digit Turkish National ID checksum validation, 3-tier deduplication, and streaming CSV error exports) — all surfaced through a **modern fintech dashboard** spanning multi-currency wallets (`USD` & `TRY`), 5-step money transfers, filterable transaction history, cash-flow analytics, savings goals, scheduled recurring payments, and physical/virtual card controls.

---

## System Architecture

```mermaid
flowchart LR
  UI["React 19 + TypeScript SPA<br/>(Vite 6 · FinanceHub Design System)"] -->|REST JSON + Idempotency-Key / Multipart CSV| API["Spring Boot 3.5 API<br/>(Java 21 · Spring Security BCrypt)"]
  API --> LEDGER["Transactional Ledger Core<br/>(Spring JDBC · Deterministic FOR UPDATE)"]
  API --> INGEST["Bulk CSV Ingestion Engine<br/>(Async Streaming · 1M Rows · O(chunkSize) RAM)"]
  API --> MODULES["Domain Services<br/>(Savings · Recurring · Cards · Reports · Profile)"]
  LEDGER --> DB[("PostgreSQL 16<br/>Flyway V1–V5 + Immutability Triggers")]
  INGEST --> DB
  MODULES --> DB
  API --> DOCS["OpenAPI 3 / Swagger UI<br/>Spring Actuator Health"]
```

---

## Engineering Highlights

### 1. Transactional Integrity & Concurrency Safety
- **Exact Minor-Unit Arithmetic:** All monetary values (`balance_minor`, `amount_minor`, `target_minor`, `saved_minor`, card limits) are persisted as `BIGINT` minor units (cents/kuruş) and converted only at the API boundary via `MoneyUtils`, eliminating IEEE-754 floating-point drift.
- **Deadlock-Free Deterministic Locking:** Account-to-account transfers acquire PostgreSQL row locks (`SELECT ... FROM accounts WHERE id IN (?, ?) ORDER BY id ASC FOR UPDATE`) in canonical UUID order with a configurable `SET LOCAL lock_timeout` (`MONEY_LOCK_TIMEOUT_MS`, default `1000ms`), preventing circular-wait deadlocks under high concurrency.
- **Strict Idempotency (`Idempotency-Key`):** Every money-moving operation (`POST /deposits`, `POST /withdrawals`, `POST /transfers`) requires a unique `Idempotency-Key` header hashed alongside the canonical request payload (`SHA-256`):
  - First execution → **`201 Created`**
  - Identical retry with same key & payload → **`200 OK`** (replays original transaction without duplicate debit)
  - Same key reused with a different payload → **`409 Conflict`** (`IDEMPOTENCY_CONFLICT`)
  - Lock contention beyond timeout → **`503 Service Unavailable`** (`LOCK_TIMEOUT`)
- **Multi-Currency Guardrails:** Customers can hold multiple `USD` and `TRY` accounts simultaneously; same-currency transfer validation prevents unintended cross-currency ledger corruption (`422 CURRENCY_MISMATCH`).

### 2. Immutable Ledger Auditing, Keyset Pagination & RFC 7807 Contracts
- **Database-Enforced Ledger Immutability (`V4`):** PostgreSQL `BEFORE DELETE` (`trg_transactions_no_delete`) and `BEFORE UPDATE` (`trg_transactions_no_update_final`) triggers block any deletion or modification of finalized ledger entries, while `tx_reference_seq` generates collision-free `TRX-XXXXXX` reference numbers.
- **Durable `FAILED` Audit Trail (`FailedTransactionRecorder`):** Rejected business-rule attempts (insufficient funds, frozen/closed accounts, currency mismatches) are recorded in a separate `Propagation.REQUIRES_NEW` transaction as `FAILED` entries with `failure_reason`, ensuring failed attempts remain permanently auditable and drive real-time report `failedCount` and `successRate` metrics.
- **High-Volume Pagination (`O(1)` Keyset Cursor + `LIMIT size + 1`):** Transaction history supports both keyset cursor pagination (`?cursor=<base64url>` evaluated against composite descending indexes without full `COUNT(*)` scans) and offset pagination using `LIMIT size + 1` for fast `hasNext` calculation.
- **Standardized RFC 7807 Contracts:** `GlobalExceptionHandler` emits `application/problem+json` `ProblemDetail` responses with machine-readable error `code`, `timestamp`, and structured `fieldErrors` (`field`, `message`, `rejectedValue`) for Bean Validation failures.

### 3. High-Volume Streaming CSV Ingestion & Bounded Memory (Up to 1,000,000 Rows)
- **Constant-Memory Disk Staging & Streaming (`O(chunkSize)`):** Multipart `.csv` uploads (up to 150 MB / 157,286,400 bytes per file) are validated on line 1 synchronously, staged to disk via `MultipartFile.transferTo`, pre-counted and streamed line by line with a 64 KB `BufferedReader` in **2,500-row chunks** without materializing files into JVM heap memory. Temporary files are cleaned up automatically in a `finally` block.
- **Parallel Asynchronous Processing:** `IngestionAsyncConfig` configures a dedicated `ThreadPoolTaskExecutor` (`bulkImportExecutor`) so multiple uploaded CSV files run concurrently (`202 Accepted` + `Location` header) while updating live job counters.
- **KYC Validation (`CsvCustomerRowParser` + `NationalIdValidator`):** Parses RFC-4180 quoted fields, strips UTF-8 BOM, validates all 8 mandatory columns, enforces the 11-digit Turkish National ID (T.C. Kimlik No) modular checksum, normalizes emails (`Locale.ROOT`) and 10–15 digit phone numbers, and validates `Birth Date` (`YYYY-MM-DD` / `dd.MM.yyyy`, `1900-01-01`..today) and `Created Date` (`ISO-8601` / `YYYY-MM-DD`, not preceding `Birth Date`).
- **3-Stage Deduplication & Concurrency-Safe Batch Writes:**
  1. Intra-chunk `HashSet` filtering on `Customer ID`, `National ID`, and normalized `Email`.
  2. Chunk-wide PostgreSQL `ANY(?)` lookup against existing `customers`.
  3. JDBC `batchUpdate` with `reWriteBatchedInserts=true` and `ON CONFLICT DO NOTHING`, followed by an `idx_customers_import_job`-backed lookup to accurately attribute concurrent cross-file duplicate collisions.
- **Streaming Error Reports:** Every rejected or duplicate row is stored in `import_job_errors` with exact 1-based row numbers and streamed back to clients via `StreamingResponseBody` in 5,000-row keyset batches (`GET /api/v1/imports/{jobId}/errors/export.csv`).

---

## Product Modules & UX Flows

- **Overview Dashboard:** Total Balance hero with `USD`/`TRY` switcher, 30-day net cash-flow trend, multi-currency wallet cards with **Open New Account** & freeze controls, 7-day **Weekly Spending** bar chart with peak-day highlighting, Recent Transactions feed, interactive metallic Account Card copy, Quick Actions (*Deposit*, *Withdraw*, *Send Transfer*), live **Upcoming Payments**, and featured **Savings Goal** card.
- **5-Step Send Money Flow & Saved Recipients:** Directory search → inline Add New Recipient → source wallet & transfer details → transfer review preserving `Idempotency-Key` → confirmation receipt (`#TRX-...`) with retry safety.
- **Transactions, Filtering & CSV Export:** Full-text search, date range (`From` / `To`), multi-select Categories & Statuses (`Completed`, `Pending`, `Failed`), min/max amount filters, **488px Slide-Over Detail Drawer**, and filter-aware CSV export.
- **Cash Flow Reports & Analytics:** Summary KPIs (**Total Inflow**, **Total Outflow**, **Net Cash Flow**) over configurable 7 / 30 / 90-day windows and Daily / Weekly / Monthly buckets, category progress bars, and period breakdown table.
- **Savings & Goals:** Goal cards, 6-month **Savings Insights** chart, **Auto-Save Rules** toggles, 3-step Create Goal wizard, and Goal Detail view with atomic contributions and automatic balance refund on deletion.
- **Scheduled & Recurring Payments:** Monthly Total KPI header, 3-step creation wizard with overdraft protection options, plus **Pause** (*Until I resume*, *1 / 3 / 6 months*), **Resume**, and **Delete** controls.
- **Physical & Virtual Cards:** Interactive carousel (*Obsidian Metal*, *Indigo Virtual*, *FinFlow Emerald*) with instant Freeze / International / Contactless toggles, CVV reveal, daily ATM/purchase spending limit sliders, password-verified 3-step PIN change, Report Lost/Stolen, and New Card issuance wizard.
- **Bulk Customer Onboarding & CSV Operations Console (`/imports`):**
  - 4 live KPI cards (**Central Onboarded Customers**, **Total Import Jobs**, **Active Background Workers**, **Latest Throughput** in `rows/sec`).
  - Multi-file **Drag & Drop CSV Upload** dropzone (up to 150 MB per file), **Download 10k Sample CSV**, and one-click **Run 10,500-Row Sample Import** demo trigger.
  - `900ms` live auto-polling progress cards (`processedRows / totalRows`, `rows/sec`, `Succeeded`, `Duplicates`, `Invalid`), status filter bar, and paginated jobs table.
  - **488px Error Report Drawer** featuring timestamps, visual outcome distribution bar, `All Issues` / `Validation Errors` / `Duplicates` tabs, search box, collapsible raw CSV line inspector, and streaming CSV error export.
- **Authentication, Profile & Command Palette:** `Ctrl+K` / `⌘K` global Command Palette, Split-screen Sign-In / Sign-Up / Reset Password, **Instant Demo Access** (`Alex Johnson`, `Sarah Williams`), and Settings Hub (profile details, address, 2FA/biometric toggles, notification preferences, and password update).

---

## Bulk Onboarding CSV Schema & Job Lifecycle

### Expected CSV Format (`UTF-8`, Header Mandatory)

| Column | Header Name | Validation & Uniqueness Rules |
| --- | --- | --- |
| `1` | `Customer ID` | Mandatory, `2–64` characters, unique across central registry (`external_customer_id`) |
| `2` | `First Name` | Mandatory, `2–60` characters |
| `3` | `Last Name` | Mandatory, `2–60` characters |
| `4` | `National ID` | Mandatory, exact 11-digit T.C. Kimlik No passing modular checksum, unique (`national_id`) |
| `5` | `Email` | Mandatory, max 160 characters, valid email regex, normalized lowercase (`Locale.ROOT`), unique (`LOWER(email)`) |
| `6` | `Phone` | Mandatory, normalized `10–15` digits (with optional leading `+`) |
| `7` | `Birth Date` | Mandatory, `YYYY-MM-DD` or `dd.MM.yyyy`, range `1900-01-01` .. today |
| `8` | `Created Date` | Mandatory, `ISO-8601` timestamp or `YYYY-MM-DD`, cannot precede `Birth Date` |

### Job Status Lifecycle & Telemetry

Every upload receives a sequential job reference (`IMP-100001`, ...) via PostgreSQL `import_job_seq` and tracks `totalRows`, `processedRows`, `succeededRows`, `failedRows`, `duplicateRows`, `progressPercent`, `durationMs`, `rowsPerSecond`, `startedAt`, and `completedAt`:

- **`PENDING`**: File staged cleanly and queued on `bulkImportExecutor`.
- **`PROCESSING`**: Background worker actively streaming 2,500-row chunks and flushing progress counters.
- **`COMPLETED`**: All rows passed validation and inserted with `0` validation or duplicate errors.
- **`PARTIALLY_COMPLETED`**: At least one customer inserted alongside `VALIDATION` and/or `DUPLICATE` records logged in `import_job_errors`.
- **`FAILED`**: Processing aborted (e.g., unreadable stream or zero valid customer rows accepted).

---

## Database Schema (Flyway Migrations)

| Migration | Tables & Responsibilities |
| --- | --- |
| `V1__core_ledger.sql` | `customers`, `accounts`, `transactions`, `idempotency_keys`, `saved_recipients` (check constraints, composite indexes, unique reference codes) |
| `V2__phase2_savings_recurring_profile.sql` | `savings_goals`, `goal_activities`, `recurring_payments`, plus profile address, 2FA, biometric, and notification columns on `customers` |
| `V3__phase3_cards.sql` | `cards` (physical/virtual card metadata, BCrypt `pin_hash`, security toggles, and daily ATM/purchase limits) |
| `V4__ledger_immutability_and_sequence.sql` | PostgreSQL `tx_reference_seq` sequence and `BEFORE DELETE` / `BEFORE UPDATE` triggers enforcing immutable finalized ledger rows |
| `V5__bulk_customer_ingestion.sql` | Central KYC columns & unique partial indexes (`external_customer_id`, `national_id`, `LOWER(email)`), `idx_customers_import_job`, `import_job_seq`, `import_jobs`, and `import_job_errors` |

For a deep dive into locking, idempotency, keyset cursors, and streaming batch ingestion, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Java 21, Spring Boot 3.5.16, Spring Web, Spring JDBC, Spring Security (BCrypt), Spring Validation, Spring Actuator, SpringDoc OpenAPI 2.10 |
| **Database** | PostgreSQL 16, Flyway Migrations (`V1`–`V5`) |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, Lucide React, CSS Custom Properties Design System |
| **Testing** | JUnit 5, AssertJ, Spring MockMvc, EmbeddedPostgres & Testcontainers (PostgreSQL 16) |
| **DevOps** | Multi-stage Docker build (Eclipse Temurin 21 Alpine), Docker Compose v2 |

---

## REST API Reference (`/api/v1`)

| Domain | Method & Endpoint | Description |
| --- | --- | --- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/demo-login`, `POST /auth/reset-password`, `GET /auth/me` | Registration, authentication, instant demo login, password reset |
| **Customers** | `GET/POST /customers`, `GET/PATCH /customers/{id}` | Admin customer directory, creation, and profile updates |
| **Accounts** | `GET /accounts`, `GET /accounts/{id}`, `POST /accounts`, `PATCH /accounts/{id}/status` | Multi-currency `USD` & `TRY` wallets and `ACTIVE`/`FROZEN`/`CLOSED` lifecycle |
| **Recipients** | `GET /recipients`, `POST /recipients`, `DELETE /recipients/{id}` | Saved transfer contacts |
| **Ledger** | `POST /accounts/{id}/deposits`, `POST /accounts/{id}/withdrawals`, `POST /transfers` | Idempotent, row-locked money movements (`Idempotency-Key` required) + `FAILED` audit logging |
| **History** | `GET /accounts/{id}/transactions`, `GET /transactions/{id}`, `GET /accounts/{id}/transactions/export.csv` | Filtered (`type`, `category`, `status`, `minAmount`, `maxAmount`, `from`/`to`), keyset/offset paginated history & CSV export |
| **Reports** | `GET /accounts/{id}/reports`, `GET /reports/system` | Cash-flow buckets (`DAILY`/`WEEKLY`/`MONTHLY`), category breakdown, 7-day weekly spending, success/failure stats |
| **Savings** | `GET/POST /savings`, `GET/PATCH/DELETE /savings/{id}`, `POST /savings/{id}/contributions` | Goals CRUD, auto-save rules, atomic goal funding & refund |
| **Recurring** | `GET/POST /recurring-payments`, `PATCH/DELETE /recurring-payments/{id}`, `POST .../pause`, `POST .../resume` | Scheduled & recurring payment lifecycle |
| **Cards** | `GET/POST /cards`, `PATCH /cards/{id}`, `POST /cards/{id}/pin`, `POST /cards/{id}/report-lost` | Card issuance, freeze/limit toggles, PIN update, lost/stolen block |
| **Profile** | `GET/PATCH /profile`, `POST /profile/password` | Personal details, address, notification/security preferences |
| **Ingestion** | `POST /imports`, `POST /imports/sample`, `GET /imports/sample.csv`, `GET /imports`, `GET /imports/{jobId}`, `GET /imports/{jobId}/errors`, `GET /imports/{jobId}/errors/export.csv` | Streaming bulk CSV onboarding (up to 1M rows), async job telemetry, paginated errors & CSV export |

### API Quickstart (`curl`)

```bash
# 1. Authenticate (or use demo-login: alex@finflow.demo / DemoPassword!2026)
AUTH="Authorization: Basic $(printf 'alex@finflow.demo:DemoPassword!2026' | base64)"

# 2. Execute an idempotent transfer between two same-currency accounts
curl -X POST http://127.0.0.1:8080/api/v1/transfers \
  -H "$AUTH" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: transfer-demo-001" \
  -d '{"sourceAccountId":"<UUID>","targetAccountNumber":"FF-USD-0002-01","amount":125.50,"category":"Transfers","description":"Supplier settlement"}'

# 3. Upload a CSV batch for asynchronous streaming ingestion (returns 202 Accepted)
curl -i -X POST http://127.0.0.1:8080/api/v1/imports \
  -H "$AUTH" \
  -F "file=@samples/customers-onboarding-10k.csv"

# 4. Inspect job telemetry, paginated errors, or stream the full error CSV report
curl -H "$AUTH" http://127.0.0.1:8080/api/v1/imports/<JOB_UUID>
curl -H "$AUTH" "http://127.0.0.1:8080/api/v1/imports/<JOB_UUID>/errors?errorType=VALIDATION&page=0&size=20"
curl -H "$AUTH" "http://127.0.0.1:8080/api/v1/imports/<JOB_UUID>/errors/export.csv" -o import-errors.csv
```

---

## Getting Started

### Prerequisites
- **Option A (Containers):** Docker Engine & Docker Compose v2
- **Option B (Zero-Install Local):** JDK 21+ (uses built-in `EmbeddedPostgres` via Spring `local` profile — no Docker or external PostgreSQL required)
- **Frontend:** Node.js 20+ & npm

### 1. Start PostgreSQL & Backend API

With Docker Compose:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Or zero-install locally with embedded PostgreSQL (`local` profile, runs all Flyway `V1`–`V5` migrations automatically):

```powershell
cd backend
.\mvnw.cmd -B -ntp spring-boot:run "-Dspring-boot.run.profiles=local"
```

- Health Check: `http://127.0.0.1:8080/actuator/health`
- Interactive Swagger UI: `http://127.0.0.1:8080/swagger-ui/index.html`

> **v3.1.0 UX/UI Highlights:** Includes `Ctrl+K` / `⌘K` Command Palette, interactive notification & profile popovers, stacked toast feedback, spring-eased modals & mobile slide-over drawer, interactive charts with tooltips/ring gauge, account freeze controls, full recurring/card/savings/settings modals, live password strength checks, and the Bulk Customer Onboarding console.

### 2. Start the Frontend Dashboard

```powershell
npm --prefix frontend install
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173` and choose **Alex Johnson** (`alex@finflow.demo` / `DemoPassword!2026`) or **Sarah Williams** (`sarah@finflow.demo` / `DemoPassword!2026`) under **Instant Demo Access**, or register a new account.

### 3. Bundled Sample Dataset & 1,000,000-Row Stress Test Generator

FinFlow ships with a tracked **10,500-row** sample dataset (`samples/customers-onboarding-10k.csv`, ~1.20 MB containing ~95% valid customers, ~2% duplicate records, and ~3% realistic validation errors) plus a constant-memory streaming CLI generator for local **1,000,000-row** benchmarks:

```powershell
# Trigger the 10,500-row sample directly from Bulk Onboarding UI -> "Run 10,500-Row Sample Import"
# Or generate a 1,000,000-row stress test CSV locally (git-ignored via *1m*.csv / *stress*.csv):
node scripts/generate-customers-csv.mjs --rows 1000000 --out samples/customers-stress-1m.csv
```

You can upload the generated file through the **Bulk Onboarding** drag-and-drop console or `POST /api/v1/imports` and monitor `rows/sec` throughput and error breakdown live.

---

## Verification & Testing

```powershell
# Backend unit & PostgreSQL integration tests (78 tests across unit + EmbeddedPostgres + Testcontainers suites)
cd backend
.\mvnw.cmd -B -ntp clean test

# Frontend TypeScript strict check & production bundle
cd ..\frontend
npm run typecheck
npm run build
```

*Test coverage spans monetary arithmetic (`MoneyMovementAmountTest`), period/cursor encoding (`ReportPeriodTest`, `TransactionCursorTest`), RFC 7807 validation contracts (`GlobalExceptionHandlerTest`), T.C. Kimlik No checksums (`NationalIdValidatorTest`), RFC-4180 CSV parsing (`CsvCustomerRowParserTest`), concurrent overlapping bulk uploads (`BulkImportIntegrationTest`), and ledger concurrency/deadlock/immutability triggers (`FinFlowLedgerIntegrationTest`, `FinFlowLocalPostgresIntegrationTest`).*

---

## Project Structure

```text
finflow/
├── backend/                     # Spring Boot 3.5 (Java 21) API
│   ├── Dockerfile
│   ├── pom.xml
│   └── src/
│       ├── main/java/.../finflow/
│       │   ├── account/         # Multi-currency accounts
│       │   ├── auth/            # SecurityConfig, BCrypt auth & DemoSeeder
│       │   ├── card/            # Physical/virtual cards, limits & PIN
│       │   ├── common/          # ProblemDetail handler, MoneyUtils & local embedded PG
│       │   ├── customer/        # Customer directory & updates
│       │   ├── ingestion/       # Streaming 1M-row CSV bulk onboarding engine
│       │   ├── profile/         # Profile, address & security preferences
│       │   ├── recipient/       # Saved recipients
│       │   ├── recurring/       # Scheduled & recurring payments
│       │   ├── report/          # Cash-flow & weekly spending analytics
│       │   ├── savings/         # Savings goals, rules & atomic funding
│       │   └── transaction/     # Idempotent transfers, keyset/offset history & CSV
│       ├── main/resources/db/migration/
│       │   ├── V1__core_ledger.sql
│       │   ├── V2__phase2_savings_recurring_profile.sql
│       │   ├── V3__phase3_cards.sql
│       │   ├── V4__ledger_immutability_and_sequence.sql
│       │   └── V5__bulk_customer_ingestion.sql
│       └── test/java/.../       # Unit, EmbeddedPostgres & Testcontainers tests
├── docs/
│   └── ARCHITECTURE.md          # Concurrency, locking, cursor & 1M streaming deep dive
├── frontend/                    # React 19 + TypeScript + Vite 6 SPA
│   └── src/
│       ├── components/          # AppShell, CommandPalette, Toast
│       ├── features/            # auth, dashboard, transfer, transactions,
│       │                        # recurring, cards, savings, imports, reports, settings
│       ├── lib/                 # Typed API client, types & formatters
│       └── styles/              # FinanceHub-inspired CSS design system
├── samples/                     # customers-onboarding-10k.csv (10,500-row sample dataset)
├── scripts/                     # generate-customers-csv.mjs (10k / 1M streaming CSV generator)
├── compose.yaml
├── .env.example
└── README.md
```

---

## Design Attribution

Visual language and layout patterns are inspired by the **FinanceHub — Fintech Dashboard UI Kit** by Zannen Design ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
