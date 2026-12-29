<div align="center">

# ZekaLab

### Adaptive Cognitive Arena & Verified Agentic Puzzle Studio

*Combining psychometrically calibrated reasoning games, a CQRS-lite hybrid **PostgreSQL 16 + Firebase** backend, a self-healing **LangGraph Blind Verifier** pipeline, and **n8n** Human-in-the-Loop automation.*

![React](https://img.shields.io/badge/React.js-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-Express_TS-339933?style=for-the-badge&logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-Blind_Verifier-1D4ED8?style=for-the-badge)
![n8n](https://img.shields.io/badge/n8n-HITL_Workflows-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)

**[Overview](#-why-zekalab-exists) · [Product Showcase](#-product-showcase) · [Architecture](#-hybrid-architecture-cqrs-lite) · [AI Pipeline](#-langgraph-blind-verifier--n8n-automation) · [API](#-rest-api-reference) · [Benchmarks](#-measured-benchmarks--verification) · [Quick Start](#-quick-start)**

*Part of [Abdullah Özder's Software Engineering Portfolio](../README.md)*

</div>

---

## 🎯 Why ZekaLab Exists

Most AI quiz demos fail on **two engineering fronts** as soon as they move beyond a prototype:

| Failure Mode | What Typically Breaks | How ZekaLab Solves It |
| :--- | :--- | :--- |
| **Unreliable AI Puzzles** | Single-prompt LLM generators produce ambiguous stems, duplicate distractors, or wrong answer keys. | A stateful **`@langchain/langgraph`** graph where an independent **`verifierNode` is blind**—it solves the puzzle without seeing the answer key and routes back for critique-guided revision (`retry < 3`) before reaching an editor's **HITL ApprovalGate**. |
| **Single-Database Trade-offs** | Firestore-only apps expose answer keys or lack SQL window functions and ACID integrity; Postgres-only apps require custom WebSocket presence/fan-out plumbing. | **CQRS-lite polyglot split:** **PostgreSQL 16** owns ACID writes, hidden answer keys, replay-proof logs, and `PERCENT_RANK` / `DENSE_RANK` analytics. **Firebase** owns JWT identity and read-only `onSnapshot` live projections (`allow write: if false;` for clients). |
| **Client-Trusted Scoring** | Shipping `correctOption` to the browser or computing timers/scores client-side makes cheating trivial. | **Anti-spoiler payloads**, server-authoritative timers (`expires_at + 2s` grace), replay prevention (`UNIQUE(session_id, question_version_id)`), and sub-human speed anomaly flagging (`<400ms`). |

---

## 🖥️ Product Showcase

ZekaLab is a **bilingual (`TR` / `EN`)**, **Light/Dark** workspace with a persistent desktop sidebar rail, mobile bottom navigation dock, and a **1-click Demo Role Switcher** (`Player` / `Editor` / `Admin`) so reviewers can test every workflow in under 10 seconds with zero signup.

### The 4 Flagship Views

| View | Role | Highlights & Design Craft |
| :--- | :--- | :--- |
| **Arena** *(Interactive Quiz Stage)* | `player` | **Daily Quests & Active Streak Strip** (`5 Soru`, `3× Seri`, `1 Uzamsal/Raven`), split editorial hero with symmetric **2×2 pillar grid** + full-width Adaptive bar, **4-Domain Interactive Lab** (**`Raven 3×3`** \| **`Ordering Lab`** \| **`Function Machine`** \| **`Analogy Bridge`**), **direct-manipulation Raven hover ghost preview**, segmented pill progress bar, circular SVG countdown ring (`≤15s` amber, `≤8s` crimson), zero-reflow shadow-driven 3D answer cards (`[1]–[4]`), **Socratic Hint** callouts, **Web Audio procedural synth**, HiDPI **Canvas confetti**, and **Session Review Adaptive Difficulty & Elo Curve** (`ComposedChart`). |
| **Analytics** *(Cognitive Domain Mastery)* | `player` | Composite **Zeka Index (Elo)** hero ring, **28-Day Cognitive Activity Heatmap** (PostgreSQL `generate_series` + Gaps-and-Islands streak CTE with interactive hover/focus details), strongest vs. focus domain insight, 4 color-coded cognitive pillar cards (**Logic**, **Numeric**, **Verbal**, **Spatial**) driven by PostgreSQL `PERCENT_RANK` & `DENSE_RANK`, Recharts **4-Axis Cognitive Radar**, pre-attentive semantic-colored **Elo Progression AreaChart**, and **shimmer skeleton loaders**. |
| **Leaderboard** *(Live Standings)* | Public | **Top-3 Podium** (`2nd | 1st Gold Crown | 3rd`) seeded with realistic session/accuracy telemetry, instant player search, tier filter chips (**`GM`** / **`FM`** / **`CM`** / **`CL`**), monogram avatars with live indicator, accuracy bars, **shimmer skeleton rows**, and `onSnapshot` live Firestore sync with automatic PostgreSQL fallback. |
| **AI Studio** *(Neuro-Symbolic LangGraph & HITL Ops)* | `editor` / `admin` | Built with **MUI v7 + Atomic Design** (`zekaTheme.ts`, `atoms/`, `molecules/`, `organisms/`, `templates/` via `StyledEngineProvider injectFirst` alongside Tailwind v4). Features a 4-card telemetry strip, **Neuro-Symbolic `ordering_slots` toggle** (`4! = 24` formal permutation uniqueness proof), dynamic **5-node StateGraph diagram**, **`TraceInspectorDrawer`** (`Blind Contract`, `Repair Diff`, `n8n & JSON` tabs), **HITL ApprovalGate** cards with live playable **`motion/react` `useId()` layout-spring `InteractiveOrderingBoard`** preview (`1/24 Formal Verified`), accessible **TR/EN Draft Editor Modal**, and stacked toast notifications. |

### Visual Gallery

#### Arena — Daily Quests Strip, Split Hero & Live 3×3 Raven Preview
![ZekaLab Arena Hero](./docs/screenshots/arena-hero-light.png)

#### Interactive Ordering Lab — Drag-and-Drop & Keyboard Constraint Solver
![ZekaLab Ordering Lab](./docs/screenshots/ordering-lab-light.png)

#### Numeric Function Machine — Δ1 Difference Explorer & Hypothesis Tester
![ZekaLab Function Machine](./docs/screenshots/function-machine-light.png)

#### Verbal Analogy Bridge — Semantic Pair Matcher
![ZekaLab Analogy Bridge](./docs/screenshots/analogy-bridge-light.png)

#### Active Quiz Stage — Socratic Hint & Tactile Result Drawer
![ZekaLab Active Quiz Stage](./docs/screenshots/arena-quiz-active.png)

#### Session Review — Adaptive Difficulty & Glicko-2 Elo Trajectory
![ZekaLab Session Review Curve](./docs/screenshots/session-review-light.png)

#### Cognitive Analytics — Zeka Index, 28-Day Heatmap, SQL Percentiles & Radar
![ZekaLab Analytics Radar](./docs/screenshots/analytics-radar-light.png)

#### Live Leaderboard — Top-3 Podium & Tier Filtering
![ZekaLab Live Leaderboard](./docs/screenshots/leaderboard-podium-light.png)

#### AI Studio (Dark Mode) — LangGraph StateGraph & Waterfall Trace
![ZekaLab AI Studio Dark Mode](./docs/screenshots/studio-langgraph-dark.png)

#### Neuro-Symbolic AI Studio — Formal 1/24 Uniqueness Proof & Playable HITL Board
![ZekaLab Neuro-Symbolic Studio](./docs/screenshots/studio-neuro-symbolic-dark.png)

#### Blind Proof & Repair Diff Inspector Drawer (Dark Mode)
![ZekaLab Blind Proof Drawer](./docs/screenshots/studio-drawer-blind-proof-dark.png)

#### Command Palette (Dark Mode) — Raycast-Grade Keyboard Navigation & Toasts
![ZekaLab Command Palette Dark Mode](./docs/screenshots/command-palette-dark.png)

### Keyboard-First Navigation & Accessibility

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Ctrl + K` / `⌘ + K` | Global | Open Raycast-grade **Command Palette** (`combobox` / `listbox`, arrow `scrollIntoView`, fuzzy search) |
| `Alt + 1` .. `Alt + 4` | Global | Jump instantly between Arena, Analytics, Leaderboard, and AI Studio (isolated behind open modals) |
| `1` – `4` | Active Quiz | Select answer option A–D (with live Raven matrix ghost preview on hover/focus) |
| `H` | Active Quiz | Request progressive Socratic Hint (max 2 per question) |
| `Enter` | Active Quiz | Submit selected answer / advance to next question or finish |
| `Esc` | Modals | Dismiss Command Palette or HITL Draft Editor with focus restoration |

---

## 🏗️ Hybrid Architecture (CQRS-Lite)

```mermaid
flowchart LR
    UI["React.js 19 + TypeScript\n(Vite, Tailwind v4, TanStack Query, Recharts)"]
    Auth["Firebase Auth\n(JWT Verification)"]
    FS["Cloud Firestore\n(Read-Only onSnapshot\nLeaderboards & Live Sessions)"]
    API["Node.js + Express API\n(RBAC, Anti-Cheat, Glicko-2)"]
    PG["PostgreSQL 16\n(System of Record:\nACID TX & Window SQL)"]
    LG["LangGraph StateGraph\n(Generator -> Blind Solver -> Judge\n-> Calibrator -> n8n Router)"]
    N8N["n8n Workflows\n(HITL Publish & Weekly Digest)"]

    UI -->|Login| Auth
    UI -->|Live Subscribe| FS
    UI -->|REST + JWT / Demo Role| API
    API -->|ACID Write & Analytics| PG
    API -->|Admin SDK Projection| FS
    API -->|Invoke Graph| LG
    N8N -->|Signed Webhook / Cron| API
```

### Data Authority & Security Rules
* **Write Path:** `Client → Express API → PostgreSQL Transaction → Post-Commit Firebase Admin SDK Projection → Client onSnapshot`
* **Firestore Rules ([`firebase/firestore.rules`](./firebase/firestore.rules)):**
  * `leaderboards/{period}/entries/{uid}` → `allow read: if true; allow write: if false;`
  * `public_stats/{docId}` → `allow read: if true; allow write: if false;`
  * `live_sessions/{sessionId}` → `allow read: if request.auth != null && request.auth.uid == resource.data.uid; allow write: if false;`
  * Everything else → **deny-by-default**.

### Adaptive Psychometrics & Infinite Procedural 4-Domain Engine
* **Glicko-2 / IRT 3PL Rating Engine ([`rating.ts`](./apps/api/src/services/rating.ts)):** Adjusts expected solve probability with a 4-option guessing floor ($c = 0.25$), scales dynamic $K$-factor by Rating Deviation ($RD$), applies hint credit penalties (`-25%` Elo / `-30%` points), and decays $RD$ smoothly as evidence accumulates (floor `65`).
* **Infinite Procedural Engine ([`proceduralEngine.ts`](./apps/api/src/services/proceduralEngine.ts)):** Synthesizes fresh, anti-spoiler, Elo-calibrated puzzles on demand (`preferProcedural: true` or automatic top-up when unseen curated questions run out):
  * **Logic (`ordering_slots`):** Scrambled 4-token constraint puzzles formally proven to have **exactly 1 valid solution (`1/24`)** via `solveOrderingConstraints`.
  * **Numeric (`function_machine`):** Parametric rules tuned by Elo (`affine`, `quadratic_inc`, `pow2_minus_1`) with exact `f(6)` verification and plausible distractors.
  * **Verbal (`analogy_bridge`):** 6 bilingual semantic relation families (5 pairs each) generating unambiguous analogies and 4-pair matching bridges.
  * **Spatial (`raven_3x3`):** Upgraded [`ravenGenerator.ts`](./apps/api/src/services/ravenGenerator.ts) with 3 transformation rules (`rotate_90_cw_and_inc_dots`, `distribution_of_3`, `rotate_90_ccw_and_dec_dots`), deterministic option shuffling, and dynamic TR/EN explanations.
* **Verified by Stress Test:** [`procedural.test.ts`](./apps/api/src/procedural.test.ts) validates **200 procedural puzzles** (50 seeds × 4 domains across Elo `1100–1580`) on every run.

---

## 🤖 LangGraph Blind Verifier & n8n Automation

### Multi-Node Self-Healing StateGraph ([`puzzleGraph.ts`](./apps/api/src/ai/puzzleGraph.ts))

```mermaid
flowchart LR
    S((START)) --> G["generatorNode\n(Zod Structured TR/EN Puzzle)"]
    G --> B["blindSolverNode\n(BlindPuzzlePayload Redaction)"]
    B --> J["judgeNode\n(Verdict & Critique)"]
    J -->|"isValid == true"| C["calibratorNode\n(Elo & Quality Score)"]
    J -->|"!isValid && retry < 3\n(with critique)"| G
    J -->|"!isValid && retry >= 3"| R["rejectNode\n(Log Telemetry)"]
    C --> N["n8nRouterNode\n(HMAC-SHA256 HITL Envelope)"]
    N --> E((END))
    R --> E
```

1. **`generatorNode`:** Produces a bilingual (`tr`/`en`) puzzle validated by Zod (`GeneratedPuzzleSchema`), accepting prior judge critique on retries.
2. **`blindSolverNode` (Blind):** Receives a compile-time/runtime redacted **`BlindPuzzlePayload`** (`[REDACTED: canonicalAnswerIndex]`, `[REDACTED: explanationTr]`, `[REDACTED: explanationEn]`) sealed with a **SHA-256 fingerprint**, solving independently with zero answer-key leakage.
3. **`judgeNode`:** Compares the blind solver's derivation against the canonical answer, emits structured critiques, and routes back to `generatorNode` (`!isValid && retryCount < 3`) or forward to `calibratorNode` / `rejectNode`.
4. **`calibratorNode` & `n8nRouterNode`:** Assigns calibrated Elo & quality score, then dispatches an **HMAC-SHA256 signed HITL envelope** to n8n. Bidirectional n8n editor callbacks use **atomic CAS (`409 Conflict`)** protection against concurrent review decisions.
5. **`TraceInspectorDrawer`:** Surfaces the full execution proof inside AI Studio across three tabs — **`Blind Contract`**, **`Repair Diff`**, and **`n8n & JSON`**.
6. **Provider & Cost Guardrails:** Supports `gemini-2.5-flash` or `gpt-4o-mini` with `15_000ms` timeout (`AbortSignal.timeout`), markdown JSON fence stripping, `recursionLimit: 10`, and zero-credit deterministic `AI_MODE=mock`.

### Socratic Hint Agent ([`socraticHint.ts`](./apps/api/src/ai/socraticHint.ts))
* **Level 1:** Strategy nudge identifying the cognitive invariant without referencing options.
* **Level 2:** Eliminates **one** incorrect distractor while keeping ≥3 options open.
* **Level 3+:** Hard-blocked with `409 Conflict` (server-persisted in `session_hints`).
* **Answer-Leak Guardrail (`enforceNoAnswerLeak`):** Deterministic EN/TR regex + normalized answer overlap check prevents accidental leakage of the canonical option letter or text (e.g., `"Option B"`, `"Cevap B"`, `"B şıkkı"`, `"B seçeneği"`).

### Exportable n8n Workflows ([`n8n-workflows/`](./n8n-workflows/))
* **[`hitl-question-publishing.json`](./n8n-workflows/hitl-question-publishing.json):** Webhook or Daily Cron → `POST /api/agent/generate-question` (`X-N8N-Secret`) → `qualityScore >= 75` gate → `Wait` node for editor HITL approval → `POST /api/agent/questions/:id/publish` (PostgreSQL + Firestore `public_stats`).
* **[`weekly-cognitive-digest.json`](./n8n-workflows/weekly-cognitive-digest.json):** Weekly Sunday 18:00 TRT Cron → Fetch standings → Build personalized 3-drill digest → `Split In Batches (20)`.

---

## 🗄️ Database Schema & Analytical SQL

Normalized **PostgreSQL 16** schema ([`001_init.sql`](./infra/postgres/001_init.sql)) with `DEFERRABLE` foreign keys, `CHECK (jsonb_array_length(...) = 4)`, partial indexes, and idempotent `schema_migrations` tracking:

`users` · `questions` · `question_versions` *(hidden `correct_option_index`)* · `sessions` · `session_answers` *(`UNIQUE(session_id, question_version_id)`)* · `elo_history` · `session_hints` · `agent_generation_logs` · `schema_migrations`

**Category Rank & Percentile Query** (powers the Analytics Cognitive Radar):
```sql
WITH latest_cat_elo AS (
  SELECT DISTINCT ON (user_id, category) user_id, category, elo_after
  FROM elo_history
  ORDER BY user_id, category, recorded_at DESC
)
SELECT
  user_id,
  category,
  elo_after,
  DENSE_RANK() OVER (PARTITION BY category ORDER BY elo_after DESC) AS category_rank,
  ROUND((PERCENT_RANK() OVER (PARTITION BY category ORDER BY elo_after ASC) * 100)::numeric, 1) AS percentile
FROM latest_cat_elo
WHERE user_id = $1;
```

---

## 📡 REST API Reference

| Method | Endpoint | Auth / Guard | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Stack telemetry (`dbMode`, `firebaseMode`, `aiMode`, question/user counts) |
| `GET` | `/api/public/leaderboard` | Public | SQL-aggregated Elo standings |
| `GET` | `/api/me` | JWT / Demo Role | Active user profile & current Elo |
| `GET` | `/api/admin/status` | `editor` / `admin` | RBAC verification probe |
| `POST` | `/api/sessions/start` | JWT / Demo Role | Unseen-first adaptive question selection *(anti-spoiler payload)* |
| `GET` | `/api/sessions/:id` | Owner + UUID | Mid-quiz browser refresh recovery with remaining server time |
| `POST` | `/api/sessions/:id/answer` | Owner + UUID | Server timer (`+2s` grace), replay `409`, anomaly `<400ms`, grading |
| `POST` | `/api/sessions/:id/finish` | Owner + UUID | Atomic TX Glicko-2 update, `elo_history`, cumulative Firestore projection |
| `GET` | `/api/analytics/me` | JWT / Demo Role | `DISTINCT ON` + `DENSE_RANK` + `PERCENT_RANK` & Elo timeline |
| `GET` | `/api/analytics/calibration` | `editor`/`admin` or `X-N8N-Secret` | Empirical IRT 3PL item calibration audit (`PERCENTILE_CONT(0.5)`, anomaly-filtered) + history |
| `POST` | `/api/analytics/calibration/run` | `editor`/`admin` or `X-N8N-Secret` | Applies Empirical Bayes IRT 3PL difficulty recalibration (`dryRun` supported, audit logged) |
| `GET` | `/api/analytics/raven-preview` | Public | Seeded procedural 3×3 Raven's Matrix generator |
| `POST` | `/api/agent/generate-question` | `editor`/`admin` or `X-N8N-Secret` | Invokes LangGraph Blind Verifier graph & queues `pending_review` |
| `POST` | `/api/agent/generate-question/stream` | `editor`/`admin` or `X-N8N-Secret` | Live SSE stream (`start`, per-node `step`, `done`) of LangGraph execution |
| `GET` | `/api/agent/runs` | `editor` / `admin` | Run history, validity rate & self-healed telemetry |
| `GET` | `/api/agent/threads/:threadId` | `editor` / `admin` | Live durable LangGraph checkpoint & `interrupt()` state inspection |
| `GET` | `/api/agent/review-queue` | `editor` / `admin` | Pending HITL drafts with verifier reasoning & trace spans |
| `PATCH` | `/api/agent/questions/:id` | `editor` / `admin` | Edits `pending_review`/`draft` TR/EN stems, options, canonical index & Elo |
| `POST` | `/api/agent/questions/:id/publish` | `editor`/`admin` or `X-N8N-Secret` | Publishes draft + syncs Firestore `public_stats/summary` |
| `POST` | `/api/agent/questions/:id/reject` | `editor` / `admin` | Archives draft & updates generation log status |
| `POST` | `/api/agent/questions/:id/retry-n8n` | `editor` / `admin` | Re-dispatches the HMAC-signed HITL envelope to n8n |
| `POST` | `/api/agent/questions/:id/n8n-decision` | `X-N8N-Secret` / HMAC / `editor` | Bidirectional n8n editor callback with atomic CAS `409` protection |
| `POST` | `/api/agent/sessions/:id/hint` | Owner + UUID | Progressive Socratic Hint (`L1`/`L2`, `409` on `L3+`, leak-guarded) |

---

## 📊 Measured Benchmarks & Verification

### 1. PostgreSQL 16 Composite-Index Benchmark (`npm run bench:sql`)
Measured on **20,000 synthetic `elo_history` rows** executing `DISTINCT ON + DENSE_RANK() + PERCENT_RANK()`:

| Configuration | Median Latency | Speedup |
| :--- | :---: | :---: |
| Baseline (no composite index) | `3.91 ms` | `1.00×` |
| **With `idx_elo_user_cat_time (user_id, category, recorded_at DESC)`** | **`1.04 ms`** | **`3.76×`** |

### 2. Frontend Production Bundle (`npm run build`, Vite 6.4)
Route-based `React.lazy` splitting + `LazyMotion (domMax, strict)` + lazy Firebase SDK + `manualChunks` isolate every vendor so route chunks stay tiny:

| Chunk | Raw | Gzip |
| :--- | :---: | :---: |
| `InteractiveOrderingBoard` *(`m` + `LayoutGroup`)* | `9.04 kB` | **`3.35 kB`** |
| `LeaderboardView` *(Firebase loaded on demand)* | `11.34 kB` | **`3.88 kB`** |
| `AnalyticsView` | `17.40 kB` | **`5.29 kB`** |
| `vendor-query` *(TanStack Query)* | `38.47 kB` | **`11.60 kB`** |
| `index.js` *(App shell)* | `47.77 kB` | **`15.39 kB`** |
| `ArenaView` | `49.54 kB` | **`14.21 kB`** |
| `StudioView` *(SSE + Atomic Design)* | `58.57 kB` | **`16.59 kB`** |
| `index.css` *(Tailwind v4 + tokens)* | `90.62 kB` | **`14.85 kB`** |
| `vendor-motion` *(`domMax`)* | `126.38 kB` | **`41.34 kB`** |
| `vendor-react` | `223.81 kB` | **`69.46 kB`** |
| `vendor-mui` | `276.70 kB` | **`85.85 kB`** |
| `vendor-recharts` | `463.83 kB` | **`121.51 kB`** |
| `vendor-firebase` *(only when configured)* | `509.74 kB` | **`126.29 kB`** |

### 3. Automated Quality Suites & CI
* **Vitest + Supertest (`npm run test:api`):** **40/40 passing** across 9 suites (`app.test.ts`, `phase2.test.ts`, `phase3.test.ts`, `procedural.test.ts`, `langgraph_n8n.test.ts`, `hardening.test.ts`, `streaming.test.ts`, `deep_systems.test.ts`, `calibration.test.ts`) — covers migrations/rollbacks, dynamic SQL migration discovery (`001`–`006`), RBAC `403`, JSON `404`, anti-spoiler checks, replay `409`, anomaly flagging `<400ms`, session refresh recovery, Glicko-2 updates, closed-loop IRT 3PL item calibration (`dryRun` + `n8n_cron` audit logs), SQL window functions, 200-seed procedural stress tests, 4-domain neuro-symbolic formal verifiers (`ordering_slots`, `function_machine`, `analogy_bridge`, `raven_3x3`), durable PostgreSQL/PGlite LangGraph `interrupt()`/`Command({ resume })` checkpointing, SSE node streaming, raw-body HMAC-SHA256 n8n callbacks with ±5m timestamp replay protection and atomic CAS `409`, fixed-window API rate limiting (`429` + `Retry-After`), HITL draft editing (`PATCH` `200`/`403`/`400`/`409`), EN/TR Socratic leak guardrails, and n8n JSON schema checks.
* **TypeScript (`npm run typecheck`):** **0 errors** across `@zekalab/shared`, `@zekalab/api`, and `@zekalab/web`.
* **Firestore Security Rules (`npm run test:rules`):** [`firebase/firestore.rules.test.ts`](./firebase/firestore.rules.test.ts) using `@firebase/rules-unit-testing`.
* **Playwright E2E (`npm run test:e2e`):** [`tests/e2e/zekalab.spec.ts`](./tests/e2e/zekalab.spec.ts) — **5/5 passing** (covering anti-spoiler `waitForResponse` verification, `TraceInspectorDrawer` `[REDACTED: canonicalAnswerIndex]` proof, HITL edit/publish, Command Palette, Infinite Procedural mode, Session Review curve, and Simulate n8n Approval callback).
* **k6 Load Test:** [`benchmarks/k6-session-load.js`](./benchmarks/k6-session-load.js) (`100 VUs`, `p(95) < 60ms` threshold).
* **GitHub Actions CI:** [`zekalab-ci.yml`](../.github/workflows/zekalab-ci.yml) runs `typecheck`, `build`, `test:api`, `bench:sql`, and headless Playwright `test:e2e` (with failure report artifacts) on changes under `zekalab/**`.

---

## 📁 Repository Structure

```text
zekalab/
├── apps/
│   ├── api/                  # Express + TS API, PGlite/Postgres client, Firebase Admin, Glicko-2, Raven, LangGraph
│   └── web/                  # React 19 + Vite + Tailwind v4 + TanStack Query + Recharts + Firebase Web SDK
├── packages/
│   └── shared/               # Zod schemas & shared TypeScript contracts (@zekalab/shared)
├── firebase/                 # firebase.json, firestore.rules, firestore.indexes.json, rules unit tests
├── infra/postgres/           # 001_init.sql (schema & constraints), 002_seed.sql (12 TR/EN puzzles & demos)
├── n8n-workflows/            # Exportable HITL publishing & weekly cognitive digest JSON workflows
├── benchmarks/               # k6 load test script
├── tests/e2e/                # Playwright end-to-end suite
├── docker-compose.yml        # PostgreSQL 16 + n8n local stack
└── playwright.config.ts
```

---

## 🚀 Quick Start

### Option 1 — Zero-Docker Local Mode (Runs in 10 Seconds)
When `DATABASE_URL` is empty, the API boots an embedded **PostgreSQL 16** engine (`PGlite`), applies migrations, seeds 12 bilingual puzzles + 6 demo accounts + sample LangGraph traces, and runs `AI_MODE=mock` with zero external keys.

```bash
cd zekalab
npm install
npm run build
npm run test:api
npm run bench:sql

# Terminal 1 — API (http://localhost:4000)
npm run dev:api

# Terminal 2 — Web UI (http://localhost:5173)
npm run dev:web
```

### Option 2 — Full Docker + Firebase Emulator Stack
```bash
cp .env.example .env
docker compose up -d          # Starts PostgreSQL 16 (:5432) + n8n (:5678)
npx firebase emulators:start  # Starts Auth (:9099) + Firestore (:8080)
```

### Key Environment Variables (`.env.example`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | *(empty)* | PostgreSQL connection string; leave empty for embedded PGlite |
| `ENABLE_DEMO_AUTH` | `true` *(non-prod)* | Enables `X-Demo-Role` header for 1-click demos; **disabled by default in production** |
| `FIREBASE_PROJECT_ID` | `zekalab-demo` | Switches between local projection mirror and live Firestore Admin SDK |
| `AI_MODE` | `mock` | `mock` (zero-credit deterministic graph) or `live` (real LLM calls) |
| `LLM_PROVIDER` | `gemini` | `gemini` (`gemini-2.5-flash`) or `openai` (`gpt-4o-mini`) |
| `N8N_WEBHOOK_SECRET` | *(dev secret)* | Verified via `crypto.timingSafeEqual` on webhook endpoints |

---

## 🔒 Security, Limitations & Roadmap

**Built-in Safeguards**
* Raw-body HMAC-SHA256 webhook authentication (`X-ZekaLab-Signature` + `X-ZekaLab-Timestamp` ±5m replay window, `crypto.timingSafeEqual`), zero-dependency fixed-window rate limiting (`429` + `Retry-After` on generate, hint, and session-start endpoints), dynamic SQL migration discovery from `infra/postgres/`, strict Zod UUID & body validation (`400` instead of `500`), Helmet security headers, `X-Request-ID` tracing, graceful `SIGINT`/`SIGTERM` shutdown, and production-gated demo auth (`401` when disabled).

**Honest Scope Boundaries**
* The repository includes runnable `firestore.rules.test.ts`, `zekalab.spec.ts`, and `k6-session-load.js` definitions; emulator, browser, and 100-VU load numbers should be captured against the target deployment environment before citing production SLAs.
* Seeded demo data uses 12 curated bilingual puzzles plus on-demand procedural Raven matrices and LangGraph-generated drafts.
* **Roadmap:** Head-to-head real-time duels, teacher/classroom cohorts, live Redis/WebSocket presence counters, and full automated `playwright` + `firebase emulators:exec` CI matrix.

---

> *Disclaimer: ZekaLab Elo and cognitive radar metrics are practice estimates built for personal development and software engineering demonstration, not clinical IQ assessments.*

## License & Contact

Released under the [MIT License](./LICENSE).

- **Author:** Abdullah Özder
- **GitHub:** [github.com/abdullahberkeozder](https://github.com/abdullahberkeozder)
- **LinkedIn:** [linkedin.com/in/abdullah-ozder](https://www.linkedin.com/in/abdullah-ozder/)
- **Email:** abdullahberkeozder@gmail.com
