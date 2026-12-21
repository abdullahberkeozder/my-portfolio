# Abdullah Özder | Software Engineering Portfolio

I build web applications and backend services, with a focus on how they behave beyond the happy path: failed requests, conflicting updates, permissions, and recovery.

This repository brings together marketplace and appointment products, a multi-currency financial ledger and 1M-row bulk customer onboarding platform, a small C# resilience library, and a hotel operations application. Each project has its own setup and documentation.

## Start here

| Project | What to explore | Main technologies |
| --- | --- | --- |
| [FrameCheck](./framecheck/README.md) | Local-first subtitle review, 60-min audio/picture cut conform, batch multi-language ZIP export, and Premiere/Resolve handoff | TypeScript, React 19, Web Workers, WebCodecs, IndexedDB, Webpack, Playwright |
| [ZekaLab](./zekalab/README.md) | Adaptive cognitive quiz arena, Glicko-2 rating, procedural Raven matrices, LangGraph Blind Verifier, and n8n HITL publishing | TypeScript, React.js, Firebase (Auth & Firestore), Node.js, PostgreSQL, LangGraph, n8n |
| [FinFlow](./finflow/README.md) | Multi-currency (`USD`/`TRY`) financial ledger, deadlock-free idempotent transfers, 5-step Send Money flow, 1M-row streaming bulk CSV customer onboarding, savings goals, recurring payments, and physical/virtual card controls | Java 21, Spring Boot 3.5, PostgreSQL 16, Flyway, React 19, TypeScript, Vite, Docker |
| [Orkestra](./ankara-usta-app/README.md) | Service discovery, request-to-quote journeys, database-enforced transitions, and a transactional email worker | TypeScript, Next.js, React, PostgreSQL, Supabase, C#/ASP.NET Core |
| [Resilience Kit](./resilience-kit/README.md) | Retry policies, backoff, circuit breaking, and the trade-offs of composing them | C#, .NET 10, xUnit |
| [DevTool CLI](./devtool-cli/README.md) | Environment validation, SDK selection diagnostics, and JSON reports for CI | C#, .NET 10, System.Text.Json, xUnit |
| [Umut Usta](./the-welding-expert-app/README.md) | Appointment scheduling and service operations: [Frontend](./the-welding-expert-app/frontend/README.md) (React, TanStack Query, Vitest, Playwright) & [Backend](./the-welding-expert-app/backend/README.md) (Spring Boot 3.2, Java 17, PostgreSQL, slot locking) | React, JavaScript, Spring Boot, Java 17, PostgreSQL, Supabase, Playwright, Docker |
| [The Wild Oasis](./the-wild-oasis/README.md) | Hotel bookings, cabins, guests, and administrative screens | JavaScript, React, TanStack Query, Supabase, React Hook Form |
| [NovaBlog Full-Stack](./novablog/README.md) | Scalable enterprise content platform: [Backend](./novablog/backend/README.md) (Spring Boot 4, Spring AI Vector Search, Spring Batch ETL, PostgreSQL, Redis, MinIO S3, 195 tests) & [Next.js Showcase](./novablog/frontend/README.md) (React 19, Mac OS 9.2.2 Web Desktop, Semantic Studio, AI Lab, Batch Console) | Java 22, Spring Boot 4, Spring AI, Next.js 16, React 19, TypeScript, PostgreSQL, Redis, MinIO S3, Docker |

For backend and reliability work, start with [ZekaLab](./zekalab/README.md), [FinFlow](./finflow/README.md), the [notification worker](./ankara-usta-app/services/AnkaraUsta.NotificationWorker/README.md), [Resilience Kit](./resilience-kit/README.md), and [DevTool CLI](./devtool-cli/README.md).
For product flows and interfaces, start with [FrameCheck](./framecheck/README.md), [ZekaLab](./zekalab/README.md), [FinFlow](./finflow/README.md), [Orkestra](./ankara-usta-app/README.md), or [Umut Usta](./the-welding-expert-app/README.md).

## FrameCheck | Local-first subtitle review, conform, and NLE handoff studio

FrameCheck is a browser-native subtitle QC, cut-alignment, and editor handoff studio designed in a DaVinci Resolve 19 × Apple Pro Studio and Liquid Glass aesthetic. All video, audio, and subtitle processing runs locally in the browser with zero server uploads.

### Engineering work

- Zoomable `<canvas>` NLE timeline (`1×–16×`) with a progressive Worker-decoded dual-tone audio waveform (soft-knee percentile scaling), live 12-segment broadcast VU dB meter, Cut-Map overlay, color-coded issue pills, and drag-to-trim subtitle handles.
- Long-form streaming conform up to **60 minutes / 2 GiB**: Web Worker audio peak fingerprinting (`5.1` front-weighted downmix + 12-band log-spectral boundary recovery), sequential WebCodecs `VideoSampleSink` picture matching with in-memory `sliceFrames` + `walkBoundaryWindowed` refinement (`7.45 s → 2.69 s`, **2.8× speedup** on a 3-min 1080p long-GOP `-g 240` pair, `12/12` cues, `0 ms` error), and fast 5-point sampled SHA-256 fingerprinting for files `> 32 MiB`.
- **Batch Multi-Language Conform**: drag-and-drop multiple `.srt`/`.vtt` files onto a saved cut-map to realign them without re-decoding media and export a zero-dependency Store-mode CRC-32 **ZIP** (`batch-conform-summary.json` included).
- Inline subtitle editing (`+ Cue`, `Split`, `Merge next`, `Delete`, 50-step Undo/Redo, style-preserving HTML/ASS `rawText` SRT export), custom project FPS (`23.976–30 fps`), Premiere Pro Marker CSV, DaVinci Resolve CMX 3600 Marker EDL, and versioned full-review IndexedDB backups.
- Verified with `33/33` unit tests, `21/21` Chromium E2E, `21/21` Firefox E2E, and `2/2` WebKit static HTTP 206 tests (`scrollWidth === 375` on mobile).

[Project documentation and benchmarks](./framecheck/README.md) |
[Source](./framecheck/src/) |
[Tests](./framecheck/tests/) |
[CI workflow](./.github/workflows/framecheck-ci.yml)

## ZekaLab | Adaptive cognitive arena and agentic puzzle studio

ZekaLab is a cognitive assessment and mini-tournament platform built around a CQRS-lite hybrid architecture. PostgreSQL 16 acts as the transactional system of record (authoritative question versions with hidden answer keys, replay-proof answer logs, Glicko-2/Elo history, and `PERCENT_RANK` / `DENSE_RANK` window-function analytics), while Firebase handles JWT authentication and read-only `onSnapshot` projections for live sessions and leaderboards (`allow write: if false` for clients).

### Engineering work

- Server-enforced timed sessions (`+2s` grace), anti-spoiler payloads (answer keys and explanations never leave the server before submission), replay protection (`UNIQUE(session_id, question_version_id)`), anomaly flagging (`<400ms`), and mid-quiz browser refresh recovery.
- Glicko-2 / psychometric rating engine with 4-option guessing adjustment (`c = 0.25`) plus procedural 3x3 Raven's Progressive Matrices rendered as SVG.
- Stateful `@langchain/langgraph` puzzle authoring pipeline (`generatorNode -> blind verifierNode -> conditional retry (<3) -> calibratorNode`) paired with a Socratic Hint Agent (deterministic EN/TR answer-leak guardrails), an accessible TR/EN HITL Draft Editor (`PATCH /api/agent/questions/:id`), and two exportable n8n workflows (`hitl-question-publishing.json`, `weekly-cognitive-digest.json`).
- 4 redesigned bilingual (`TR`/`EN`) Light/Dark UI views (**Arena**, **Analytics**, **Leaderboard**, **AI Studio**) verified by Playwright E2E, a measured PostgreSQL 16 composite-index benchmark (`idx_elo_user_cat_time` on 20,000 rows: `3.91 ms -> 1.04 ms`, `3.76x` speedup), and 16 passing Vitest/Supertest API, anti-cheat, SQL, and LangGraph tests.

[Project documentation and benchmarks](./zekalab/README.md) |
[API source](./zekalab/apps/api/src/) |
[Web UI](./zekalab/apps/web/src/) |
[Firestore rules](./zekalab/firebase/firestore.rules) |
[n8n workflows](./zekalab/n8n-workflows/)

## FinFlow | Multi-currency financial ledger, digital banking & bulk onboarding

FinFlow is a full-stack financial ledger, digital banking, and high-volume customer onboarding platform built with Java 21, Spring Boot 3.5, PostgreSQL 16 (Flyway), and React 19 + TypeScript. It focuses on transactional consistency under concurrency and constant-memory streaming ingestion alongside a complete consumer fintech and operations interface.

### Engineering work

- Exact `BIGINT` minor-unit accounting (`USD` and `TRY` wallets) eliminates floating-point rounding drift.
- Transfers acquire PostgreSQL row locks (`FOR UPDATE`) in deterministic UUID order with configurable `lock_timeout` to prevent deadlocks.
- Mandatory `Idempotency-Key` enforcement hashes payloads (`SHA-256`) and handles first execution (`201`), safe replay (`200`), payload conflict (`409`), and lock timeout (`503`).
- Five Flyway migrations (`V1–V5`) — including `V4` database-level ledger immutability triggers (`BEFORE DELETE` / `BEFORE UPDATE`) and `V5` central KYC uniqueness indexes & async ingestion tables — model accounts, ledger transactions, idempotency records, saved recipients, savings goals & auto-save rules, scheduled recurring payments, physical/virtual cards, and background import jobs (`import_jobs`, `import_job_errors`).
- Streaming **Bulk Customer Onboarding** engine processes up to 1,000,000 CSV rows in 2,500-row `BufferedReader` chunks (`O(chunkSize)` memory), validates 8 mandatory KYC columns including 11-digit Turkish National ID modular checksums, deduplicates intra-file/DB/concurrent uploads with `reWriteBatchedInserts=true`, and streams error reports to CSV alongside a bundled 10,500-row sample dataset and 1M-row CLI stress generator.
- Standardized RFC 7807 `ProblemDetail` validation contracts (`fieldErrors`), `O(1)` keyset cursor pagination, and 78 automated unit and PostgreSQL integration tests (EmbeddedPostgres & Testcontainers).
- The React + TypeScript frontend covers a `Ctrl+K` Command Palette, 5-step Send Money flow, filterable transaction history with CSV export and slide-over detail drawer, 7-day weekly spending & cash-flow reports, bulk CSV drag-and-drop ingestion with live `900ms` progress & error drawer, savings goal CRUD with atomic funding, recurring payment pause/resume, card limit sliders & PIN changes, and profile security settings.

[Project documentation](./finflow/README.md) |
[Architecture decisions](./finflow/docs/ARCHITECTURE.md) |
[Backend source](./finflow/backend/src/main/java/io/github/abdullahberkeozder/finflow/) |
[Flyway migrations](./finflow/backend/src/main/resources/db/migration/) |
[Frontend source](./finflow/frontend/src/)

## Orkestra | Local services marketplace

Orkestra is an Ankara-focused marketplace foundation in active development. Customers describe a problem, select a service, create a request, and compare quotes. Tradespeople manage applications and jobs, while administrators review evidence and moderation cases.

The catalog contains six categories and 26 services, with service-specific question definitions. The request flow supports conditional questions, district and neighborhood selection, private media, draft recovery, and an editable review before submission.

### Engineering work

- Request and job state machines separate domain rules from the interface.
- PostgreSQL functions handle concurrency-sensitive operations such as quote acceptance and job creation.
- Authentication, row-level policies, and private storage define access for customers, tradespeople, and administrators.
- Versioned quotes, scope changes, messaging, and audit events make the job history inspectable.
- A separate ASP.NET Core worker processes a transactional notification outbox and integrates with Resend. Delivery retries and dead-letter state are recorded separately from the business operation.

The email worker has its own deployment and configuration requirements. This repository represents an implemented product foundation; it does not establish live marketplace supply, production traffic, or completed payment integration.

### Design and validation

The customer experience uses a question-first flow, responsive layouts, and a cobalt/yellow visual identity. Domain and component tests cover rules and interactions; Playwright suites exercise browser journeys. Written decisions explain the backend boundaries and delivery model.

The visual system preserves a five-circle mark and white/lemonade surfaces. Validation is recorded per journey and environment: a passing local browser test is not a production release or proof that every viewport and role has been verified. The next UI validation slice covers the professional directory, profile-to-request navigation, and mobile draft recovery.

[Source](./ankara-usta-app/app/) |
[Tests](./ankara-usta-app/tests/) |
[Architecture decisions](./ankara-usta-app/docs/adr/) |
[Requirements traceability](./ankara-usta-app/docs/engineering/REQUIREMENTS-TRACEABILITY.md) |
[Notification worker](./ankara-usta-app/services/AnkaraUsta.NotificationWorker/)

## Resilience Kit | Retry and circuit breaker

A small .NET 10 library built to understand how retry policies and circuit breakers interact. It supports configurable exception filters, constant and exponential backoff, jitter, cancellation, and policy composition.

The interesting part is the behavior at the boundaries: how each retry contributes to the failure threshold, how an open circuit affects the retry loop, and what recovery means when requests overlap. The README explains these choices and the remaining concurrency and configuration-validation limitations.

The xUnit suite covers retry outcomes, cancellation, callbacks, circuit transitions, and composition. Some recovery tests use real-time waits. This is a separate learning project and is not currently integrated into Orkestra's notification worker.

[Usage and design notes](./resilience-kit/README.md) |
[Source](./resilience-kit/src/ResilienceKit/) |
[Tests](./resilience-kit/tests/ResilienceKit.Tests/)

## DevTool CLI | Configuration validation and project info

A .NET 10 command-line tool for checking environment configuration and inspecting project SDK requirements. It uses a small argument parser and System.Text.Json, with no third-party runtime dependencies. Text and JSON reports include meaningful exit codes for local use and CI.

The `check` command validates required variables and supported formats without printing their values. Typed schema deserialization rejects unsupported fields; it does not validate credentials against external services.

The `info` command reports the SDK selected by dotnet in the project directory, including global.json resolution. Its target-framework comparison is a preliminary major-version check, not a guarantee that restore or build will succeed.

[Usage and source](./devtool-cli/README.md) |
[Tests](./devtool-cli/tests/DevTool.Tests/)

## Umut Usta | Appointment and service operations

Umut Usta connects customer appointment requests with a protected workspace for a local welding and maintenance business. Customers choose a service and time, submit contact details, and use a private link for tracking and self-service changes.

The project includes availability management, role-based team access, a work gallery, and operational dashboards. Database-backed slot locking handles scheduling conflicts, while analytics capture booking and self-service activity.

The interface work includes a three-step booking flow, mobile layouts, keyboard interaction, and explicit loading, validation, and submission states. Vitest, Testing Library, and Playwright support the critical journeys.

[Project documentation and screenshots](./the-welding-expert-app/README.md) |
[Source](./the-welding-expert-app/src/) |
[Browser tests](./the-welding-expert-app/e2e/)

## The Wild Oasis | Hotel operations

A React application for managing bookings, cabins, guests, and hotel settings. It brings together protected routes, server-state management, forms, and reusable administrative interfaces.

[Project documentation](./the-wild-oasis/README.md) |
[Source](./the-wild-oasis/src/)

## Development and delivery

These are independent projects rather than a single application. Dependencies, environment variables, and commands belong to each project directory.

| Project | Getting started |
| --- | --- |
| FrameCheck | Node.js 20.19+; run `npm ci && npm run dev` inside `framecheck`. Opens at `http://127.0.0.1:4173` with zero backend required. |
| ZekaLab | Node.js 20+; run `npm install && npm run build && npm run test:api` inside `zekalab` (boots embedded PostgreSQL 16 + `AI_MODE=mock` with zero Docker setup; optional `docker compose up -d` for Postgres 16 + n8n). |
| FinFlow | Docker or JDK 21+ & Node.js 20+; copy `finflow/.env.example` to `.env` and run `docker compose up --build -d` (or zero-install embedded PostgreSQL via `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"` in `finflow/backend`), start the dashboard (`npm --prefix frontend install` and `npm --prefix frontend run dev`), and optionally generate a 1M-row stress CSV with `node scripts/generate-customers-csv.mjs --rows 1000000 --out samples/customers-stress-1m.csv` in `finflow`. |
| Orkestra | Node.js 22.13+; see its README for environment setup, then run `npm ci` and `npm run dev` in `ankara-usta-app`. The worker requires .NET 10. |
| Resilience Kit | Install the .NET 10 SDK, then run `dotnet test resilience-kit/ResilienceKit.slnx` from the repository root. |
| DevTool CLI | Install the .NET 10 SDK, then run `dotnet test devtool-cli/DevTool.slnx`. You can pack it via `dotnet pack devtool-cli/src/DevTool/DevTool.csproj --configuration Release`. |
| Umut Usta | Node.js 20+ & Java 17+; run `docker compose up -d` in `the-welding-expert-app`, then start `backend` (`mvn spring-boot:run` in `the-welding-expert-app/backend`) and `frontend` (`npm run dev` in `the-welding-expert-app/frontend`). |
| The Wild Oasis | Follow its README for database and environment setup, then run `npm ci` and `npm run dev` in `the-wild-oasis`. |
| NovaBlog Full-Stack | Docker, Java 22+ & Node.js 20+; run `docker compose up -d` in `novablog` for complete infrastructure (PostgreSQL, Redis, MinIO S3, Mailpit, Prometheus), then start `backend` (`.\mvnw.cmd spring-boot:run` on port 5555; 184 tests pass) and `frontend` (`npm run dev` on port 3000). Full documentation: [NovaBlog README](./novablog/README.md). |

The [FrameCheck CI workflow](./.github/workflows/framecheck-ci.yml) runs unit tests, production build, Chrome and Firefox browser suites, and a 3-engine static HTTP 206 preview check. The [ZekaLab CI workflow](./.github/workflows/zekalab-ci.yml) builds all three TypeScript workspaces (`shared`, `api`, `web`), runs the 15 API/SQL/LangGraph tests, and executes the PostgreSQL 16 composite-index benchmark. The [Orkestra CI workflow](./.github/workflows/ankara-usta-ci.yml) runs repository checks, lint, TypeScript validation, unit/component coverage, a production build, .NET worker checks, and browser tests. Its authenticated integration job requires configured credentials; a skipped job is not evidence that those scenarios passed.

Umut Usta has a [separate workflow](./.github/workflows/welding-app-ci.yml). The [.NET tools workflow](./.github/workflows/dotnet-tools-ci.yml) builds and tests Resilience Kit and DevTool CLI on Windows and Linux, then packs and locally installs DevTool for a command smoke check. Test boundaries are documented in each project README.

## How I work

I use AI coding tools to explore implementation options, inspect unfamiliar code, draft tests, and investigate failures. I review the output against the intended behavior and use type checks, tests, and written decisions to evaluate changes. The project documentation records limitations as well as implemented features.

This public repository contains selected work. Private client projects, including the psychology platform, are not included here. Follow each project's environment template; private credentials and deployment secrets do not belong in commits.

## Contact

- [GitHub](https://github.com/abdullahberkeozder)
- [LinkedIn](https://www.linkedin.com/in/abdullah-ozder/)
- Email: abdullahberkeozder@gmail.com

