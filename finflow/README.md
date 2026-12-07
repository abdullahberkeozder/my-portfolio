# FinFlow — Multi-Currency Financial Ledger & Digital Banking Platform

**FinFlow** is a full-stack personal finance and transactional ledger platform engineered with **Java 21**, **Spring Boot 3.5**, **PostgreSQL 16 (Flyway)**, and **React 19 + TypeScript (Vite)**.

Built to combine **bank-grade ledger correctness** (integer minor-unit accounting, deadlock-free deterministic row locking, and strict `Idempotency-Key` enforcement) with a **modern fintech dashboard** spanning multi-currency wallets (`USD` & `TRY`), 5-step money transfers, filterable transaction history with CSV export, cash-flow analytics, automated savings goals, scheduled recurring payments, and physical/virtual card controls.

---

## System Architecture

```mermaid
flowchart LR
  UI["React 19 + TypeScript SPA<br/>(Vite 6 · FinanceHub Design System)"] -->|REST JSON + Idempotency-Key| API["Spring Boot 3.5 API<br/>(Java 21 · Spring Security BCrypt)"]
  API --> LEDGER["Transactional Ledger Core<br/>(Spring JDBC · Deterministic FOR UPDATE)"]
  API --> INGEST["Bulk CSV Ingestion Engine<br/>(Async Streaming · 1M Rows · O(chunk) RAM)"]
  API --> MODULES["Domain Services<br/>(Savings · Recurring · Cards · Reports · Profile)"]
  LEDGER --> DB[("PostgreSQL 16<br/>Flyway V1 – V5")]
  INGEST --> DB
  MODULES --> DB
  API --> DOCS["OpenAPI 3 / Swagger UI<br/>Spring Actuator Health"]
```

---

## Engineering Highlights

### 1. Transactional Integrity & Concurrency Safety
- **Exact Minor-Unit Arithmetic:** All monetary values (`balance_minor`, `amount_minor`, `target_minor`, `saved_minor`, card limits) are persisted as `BIGINT` minor units (cents/kuruş) and converted only at the API boundary via `MoneyUtils`, eliminating IEEE-754 floating-point drift.
- **Deadlock-Free Deterministic Locking:** Account-to-account transfers acquire PostgreSQL row locks (`SELECT ... FROM accounts WHERE id IN (?, ?) ORDER BY id ASC FOR UPDATE`) in canonical UUID order with a configurable `SET LOCAL lock_timeout` (`MONEY_LOCK_TIMEOUT_MS`, default `1000ms`), preventing circular wait deadlocks under concurrent load.
- **Strict Idempotency (`Idempotency-Key`):** Every money-moving operation (`POST /deposits`, `POST /withdrawals`, `POST /transfers`) requires a unique `Idempotency-Key` header hashed alongside the canonical request payload (`SHA-256`):
  - First execution → **`201 Created`**
  - Identical retry with same key & payload → **`200 OK`** (replays original transaction without duplicate debit)
  - Same key reused with a different payload → **`409 Conflict`** (`IDEMPOTENCY_CONFLICT`)
  - Lock contention beyond timeout → **`503 Service Unavailable`** (`LOCK_TIMEOUT`)
- **Multi-Currency Guardrails:** Customers can hold multiple `USD` and `TRY` accounts simultaneously; same-currency transfer validation prevents unintended cross-currency ledger corruption (`422 CURRENCY_MISMATCH`).
- **Standardized Error Contracts:** Global `RestControllerAdvice` emits RFC 7807 `ProblemDetail` payloads with structured error codes and timestamps.

---

## Product Modules & UX Flows

### Overview Dashboard
- **Total Balance Hero** with multi-currency wallet switcher (`USD` / `TRY`), 30-day net cash-flow trend, and primary **Send Money** CTA.
- **Multi-Currency Wallets** widget with instant account switching and **Open New Account** (`USD`/`TRY`) modal.
- **Weekly Spending Chart** — 7-day bar visualization with automatic peak-day lime highlighting.
- **Recent Transactions** feed with category pills and click-to-inspect detail drawer.
- **Live Sidebar Widgets** — Interactive metallic Account Card (one-click copy), Quick Actions (*Deposit*, *Withdraw*, *Send Transfer*), live **Upcoming Payments** feed, and featured **Savings Goal** progress card.

### 5-Step Send Money Flow & Saved Recipients
1. **Select Recipient:** Searchable directory of saved recipients (`Recent Recipients`).
2. **Add New Recipient:** Inline sub-modal (Full Name, Account Number, Bank/Network, optional Nickname, *Save to my recipients*).
3. **Transfer Details:** Source wallet selector with live available balance, amount, category, and reference note.
4. **Review Transfer:** Full breakdown (From, To, Category, `$0.00` Fee, Total to deduct) with preserved `Idempotency-Key`.
5. **Confirmation Receipt:** Reference code (`#TRX-...`), timestamp, status badge, and safe retry protection on network errors.

### Transactions, Filtering & CSV Export
- Unified filter bar: full-text search (counterparty, category, description, reference), date range (`From` / `To`), multi-select **Categories**, and multi-select **Status** (`Completed`, `Pending`, `Failed`).
- **488px Slide-Over Detail Drawer** displaying signed amount, status, counterparty, reference code, type, category, timestamp, and notes.
- **One-Click Export CSV** (`GET /api/v1/accounts/{id}/transactions/export.csv`) respecting active filters.

### Cash Flow Reports & Analytics
- Summary KPIs (**Total Inflow**, **Total Outflow**, **Net Cash Flow**) across configurable windows (7 / 30 / 90 days) and grouping granularities (**Daily**, **Weekly**, **Monthly**).
- **Spending by Category** progress bars and structured period cash-flow table.

### Savings & Goals
- **Total Savings Balance** hero with estimated monthly interest badge, 3-column Goal Cards with progress bars, 6-month **Savings Insights** area chart, and **Auto-Save Rules** toggles (*Round-ups*, *Monthly Recurring*, *Smart Stash*).
- **3-Step Create New Goal Wizard** (Goal Identity & Icon → Target Amount & Date → Auto-Save Rules & Summary).
- **Goal Detail Screen:** Progress card (`ON TRACK`), **Projected Growth** curve, **Add Funds** atomic transfer from a matching-currency account, **Edit Goal**, **Delete Goal** (automatically refunds saved balance to the linked account), and **Recent Activity** ledger.

### Scheduled & Recurring Payments
- KPI header (**Monthly Total**, **Active Subscriptions**, **Next Payment Due**).
- **3-Step Add Recurring Payment Wizard** (Merchant, Amount, Frequency, Start Date, Category → Source Account & Overdraft Protection → Review & Confirm).
- **Pause** (with duration selector: *Until I resume*, *1 / 3 / 6 months*), **Resume**, and **Delete** controls feeding directly into the Dashboard's **Upcoming Payments** widget.

### Physical & Virtual Cards
- **Interactive Card Carousel** supporting *Obsidian Metal*, *Indigo Virtual*, and *FinFlow Emerald* finishes with live `FROZEN` visual state.
- **Instant Security Toggles:** *Freeze Card*, *International Payments*, and *Contactless*.
- **Card Details:** Masked number with one-click copy, expiry date, toggleable CVV reveal, and billing address.
- **Real-Time Spending Limit Sliders:** Live *Daily ATM Withdrawal* and *Daily Purchase Limit* controls persisted immediately.
- **Security Flows:** Password-verified **3-Step Change PIN** modal, **Report Lost or Stolen** permanent block, and **3-Step Request New Card** wizard (*Physical Metal* or *Instant Virtual*).

### Bulk Customer Onboarding & High-Volume CSV Ingestion (Up to 1,000,000 Rows)
- **Constant-Memory Streaming Pipeline (`O(chunkSize)`):** Multipart `.csv` uploads are staged to disk and streamed via a 64 KB `BufferedReader` in 2,500-row chunks without loading full files into heap memory.
- **Parallel Background Execution:** A bounded `ThreadPoolTaskExecutor` (`bulkImportExecutor`) processes multiple concurrent CSV files simultaneously while updating live progress counters (`PENDING` → `PROCESSING` → `COMPLETED` / `PARTIALLY_COMPLETED` / `FAILED`).
- **KYC Validation & Multi-Layer Deduplication:** Validates 8 mandatory columns (`Customer ID`, `First Name`, `Last Name`, `National ID`, `Email`, `Phone`, `Birth Date`, `Created Date`), including the 11-digit Turkish National ID modular checksum, email/phone/date formats, intra-file duplicates, central database duplicates (`ANY(?)` batch lookup), and concurrent multi-file insert races (`ON CONFLICT DO NOTHING` + `reWriteBatchedInserts=true`).
- **Error Inspection & Streaming CSV Export:** 488px slide-over Error Report Drawer lists exact row numbers, error types (`VALIDATION` / `DUPLICATE`), reasons, and raw records, with streaming CSV export (`GET /api/v1/imports/{jobId}/errors/export.csv`).
- **Included Sample & 1M Stress Generator:** Ready-to-run `samples/customers-onboarding-10k.csv` (10,500 rows) plus `scripts/generate-customers-csv.mjs --rows 1000000 --out samples/stress-1m.csv` for local 1M-row stress testing.

### Profile, Security & Authentication
- Split-screen **Sign-In**, **Sign-Up** (auto-provisions default `USD` & `TRY` wallets), **Reset Password**, and **Instant Demo Access** (`Alex Johnson` & `Sarah Williams` pre-seeded with transactions, goals, recurring payments, and cards).
- **Settings Hub:** Personal info, residential address, 2FA & Biometric toggles, Email/SMS/Push notification preferences, and password change with current-password verification.

---

## Database Schema (Flyway Migrations)

| Migration | Tables & Responsibilities |
| --- | --- |
| `V1__core_ledger.sql` | `customers`, `accounts`, `transactions`, `idempotency_keys`, `saved_recipients` (check constraints, composite indexes, unique reference codes) |
| `V2__phase2_savings_recurring_profile.sql` | `savings_goals`, `goal_activities`, `recurring_payments`, plus profile address, 2FA, biometric, and notification columns on `customers` |
| `V3__phase3_cards.sql` | `cards` (physical/virtual card metadata, BCrypt `pin_hash`, security toggles, and daily ATM/purchase limits) |
| `V4__ledger_immutability_and_sequence.sql` | PostgreSQL `tx_reference_seq` sequence and `BEFORE DELETE` / `BEFORE UPDATE` triggers enforcing immutable finalized ledger rows |
| `V5__bulk_customer_ingestion.sql` | Central KYC columns & uniqueness indexes on `customers`, `import_job_seq`, `import_jobs`, and `import_job_errors` |

For a deep dive into locking, idempotency, and database invariants, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Java 21, Spring Boot 3.5.16, Spring Web, Spring JDBC, Spring Security (BCrypt), Spring Validation, Spring Actuator, SpringDoc OpenAPI 2.10 |
| **Database** | PostgreSQL 16, Flyway Migrations |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, Lucide React, CSS Custom Properties Design System |
| **Testing** | JUnit 5, AssertJ, Spring MockMvc, Testcontainers (PostgreSQL 16) |
| **DevOps** | Multi-stage Docker build (Eclipse Temurin 21 Alpine), Docker Compose v2 |

---

## REST API Reference (`/api/v1`)

| Domain | Method & Endpoint | Description |
| --- | --- | --- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/demo-login`, `POST /auth/reset-password`, `GET /auth/me` | Registration, authentication, demo login, password reset |
| **Customers** | `GET/POST /customers`, `GET/PATCH /customers/{id}` | Admin customer directory, creation, and profile updates |
| **Accounts** | `GET /accounts`, `GET /accounts/{id}`, `POST /accounts`, `PATCH /accounts/{id}/status` | Multi-currency `USD` & `TRY` wallets and `ACTIVE`/`FROZEN`/`CLOSED` lifecycle |
| **Recipients** | `GET /recipients`, `POST /recipients`, `DELETE /recipients/{id}` | Saved transfer contacts |
| **Ledger** | `POST /accounts/{id}/deposits`, `POST /accounts/{id}/withdrawals`, `POST /transfers` | Idempotent, row-locked money movements (`Idempotency-Key` required) + `FAILED` audit logging |
| **History** | `GET /accounts/{id}/transactions`, `GET /transactions/{id}`, `GET /accounts/{id}/transactions/export.csv` | Filtered (`type`, `category`, `status`, `minAmount`, `maxAmount`, `from`/`to`), paginated history & CSV export |
| **Reports** | `GET /accounts/{id}/reports`, `GET /reports/system` | Cash flow buckets, category breakdown, 7-day weekly spending, and success/failure statistics |
| **Savings** | `GET/POST /savings`, `GET/PATCH/DELETE /savings/{id}`, `POST /savings/{id}/contributions` | Goals CRUD, auto-save rules, atomic goal funding & refund |
| **Recurring** | `GET/POST /recurring-payments`, `PATCH/DELETE /recurring-payments/{id}`, `POST .../pause`, `POST .../resume` | Scheduled & recurring payment lifecycle |
| **Cards** | `GET/POST /cards`, `PATCH /cards/{id}`, `POST /cards/{id}/pin`, `POST /cards/{id}/report-lost` | Card issuance, freeze/limits toggles, PIN update, lost/stolen block |
| **Profile** | `GET/PATCH /profile`, `POST /profile/password` | Personal details, address, notification/security preferences |
| **Ingestion** | `POST /imports`, `POST /imports/sample`, `GET /imports`, `GET /imports/{id}/errors`, `GET .../errors/export.csv` | Streaming bulk CSV onboarding (up to 1M rows), live job tracking & error CSV export |

---

## Getting Started

### Prerequisites
- Docker Engine & Docker Compose v2 (for PostgreSQL 16 + containerized backend)
- Node.js 20+ & npm (for the frontend dev server)
- JDK 21+ (optional, for running Maven locally)

### 1. Start PostgreSQL & Backend API

With Docker Compose:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Or zero-install locally with embedded PostgreSQL (`local` profile, no external database required):

```powershell
cd backend
.\mvnw.cmd -B -ntp spring-boot:run "-Dspring-boot.run.profiles=local"
```

- Health Check: `http://127.0.0.1:8080/actuator/health`
- Interactive Swagger UI: `http://127.0.0.1:8080/swagger-ui/index.html`

> **v3.1.0 UX/UI Highlights:** Includes `Ctrl+K` / `⌘K` Command Palette, interactive notification & profile popovers, stacked toast feedback, spring-eased modals & mobile slide-over drawer, interactive charts with tooltips/ring gauge, account freeze controls, full recurring/card/savings/settings modals, and live password strength checks.

### 2. Start the Frontend Dashboard

```powershell
npm --prefix frontend install
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173` and choose **Alex Johnson** or **Sarah Williams** under **Instant Demo Access**, or register a new account.

---

## Verification & Testing

```powershell
# Backend unit & Testcontainers PostgreSQL 16 integration tests
cd backend
.\mvnw.cmd -B -ntp clean test

# Frontend TypeScript strict check & production bundle
cd ..\frontend
npm run typecheck
npm run build
```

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
│       │   └── transaction/     # Idempotent transfers, history & CSV
│       ├── main/resources/db/migration/
│       │   ├── V1__core_ledger.sql
│       │   ├── V2__phase2_savings_recurring_profile.sql
│       │   ├── V3__phase3_cards.sql
│       │   ├── V4__ledger_immutability_and_sequence.sql
│       │   └── V5__bulk_customer_ingestion.sql
│       └── test/java/.../       # Unit & EmbeddedPostgres / Testcontainers tests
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
