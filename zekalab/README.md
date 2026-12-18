<div align="center">

# ZekaLab

**AI-Powered Adaptive Cognitive Quiz, Live Mini-Tournament & Agentic Puzzle Studio**

![React](https://img.shields.io/badge/React.js-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Firestore%20%26%20Auth-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-Express%20TS-339933?style=for-the-badge&logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-Blind%20Verifier-1D4ED8?style=for-the-badge)
![n8n](https://img.shields.io/badge/n8n-HITL%20Workflows-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)

*Part of [Abdullah Özder's Software Engineering Portfolio](../README.md) · Built for high-integrity cognitive assessment: Glicko-2 adaptive sessions, procedural 3×3 Raven's Matrices, real-time Firestore leaderboards, PostgreSQL window-function analytics, a self-healing LangGraph Blind Verifier pipeline, and n8n Human-in-the-Loop automation.*

</div>

---

## Hybrid Architecture (CQRS-Lite: PostgreSQL + Firebase)

Why both **PostgreSQL** and **Firebase**?
- **PostgreSQL 16 (System of Record):** Enforces ACID transactions, hidden answer keys (`question_versions.correct_option_index`), replay protection (`UNIQUE(session_id, question_version_id)`), and analytical SQL (`PERCENT_RANK`, `DENSE_RANK`, `PERCENTILE_CONT`).
- **Firebase (Edge Auth & Real-Time Read Layer):** Provides JWT authentication and sub-second `onSnapshot` live leaderboard & session projections. Clients **never** write scores (`allow write: if false;` in `firebase/firestore.rules`); only the Node.js Admin SDK projects verified results post-commit.

```mermaid
flowchart LR
    UI["React.js + TypeScript\n(Vite, Tailwind v4, Recharts)"]
    FS["Cloud Firestore\n(Read-Only onSnapshot\nLeaderboards & Live Sessions)"]
    API["Node.js + Express API\n(Anti-Cheat, Glicko-2, RBAC)"]
    PG["PostgreSQL 16\n(ACID Record & Window SQL)"]
    LG["LangGraph StateGraph\n(Generator -> Blind Verifier\n-> Calibrator & Socratic Hint)"]
    N8N["n8n Workflows\n(HITL Publish & Weekly Digest)"]

    UI -->|Live Subscribe| FS
    UI -->|REST + JWT / Demo Role| API
    API -->|ACID TX & SQL Analytics| PG
    API -->|Admin SDK Projection| FS
    API -->|Invoke Graph| LG
    N8N -->|Signed Webhook / Cron| API
```

---

## LangGraph Blind Verifier & Self-Healing Pipeline

Single-prompt LLM quiz generation frequently produces ambiguous or unsolvable puzzles. ZekaLab runs a stateful `@langchain/langgraph` graph where **`verifierNode` is blind**—it receives *only* the puzzle stem and 4 options, solves from scratch, and routes back to `generatorNode` with critique if any ambiguity or mismatch is detected.

```mermaid
flowchart LR
    S((START)) --> G["generatorNode\n(Zod Structured TR/EN Puzzle)"]
    G --> V["verifierNode\n(Blind Independent Solver)"]
    V -->|"isValid == true"| C["calibratorNode\n(Elo & Quality Score)"]
    V -->|"!isValid && retry < 3"| G
    V -->|"!isValid && retry >= 3"| R["rejectNode\n(Log Telemetry)"]
    C --> E((END))
    R --> E
```

- **Socratic Hint Agent:** Progressive Level 1 (strategy nudge) and Level 2 (eliminates 1 wrong distractor), capped at 2 hints (`409` on Level 3), guarded by a deterministic EN/TR answer-leak filter (`enforceNoAnswerLeak`).
- **n8n Workflows (`/n8n-workflows/`):**
  - [`hitl-question-publishing.json`](./n8n-workflows/hitl-question-publishing.json): Webhook/Cron → LangGraph generation → `qualityScore >= 75` gate → Editor HITL approval → Publish to PostgreSQL & Firestore.
  - [`weekly-cognitive-digest.json`](./n8n-workflows/weekly-cognitive-digest.json): Weekly Cron → Fetch standings → Personalized 3-drill digest in batches of 20.

---

## Measured Benchmarks & Quality Verification

### 1. PostgreSQL 16 Window-Function Analytics (`npm run bench:sql`)
Measured on **20,000 synthetic `elo_history` rows** executing `DISTINCT ON + DENSE_RANK() + PERCENT_RANK()`:

| Query Configuration | Median Latency | Speedup |
| :--- | :---: | :---: |
| Baseline (without composite index) | `3.91 ms` | `1.00x` |
| **With `idx_elo_user_cat_time (user_id, category, recorded_at DESC)`** | **`1.04 ms`** | **`3.76x`** |

### 2. Frontend Bundle Splitting (`vite build`)
Route-based `React.lazy` splitting isolates Recharts & Firebase so the initial Arena & Studio chunks remain lightweight:
- `ArenaView`: **5.20 kB gzip** · `StudioView`: **2.77 kB gzip** · CSS: **6.38 kB gzip**

### 3. Automated Test Suites
- **Vitest + Supertest (`npm run test:api`):** **15/15 passing** — covers PostgreSQL 16 migrations/transactions, RBAC `403`, anti-spoiler assertions, replay `409`, anomaly flagging `<400ms`, session refresh recovery, Glicko-2 Elo updates, `PERCENT_RANK`/`DENSE_RANK` SQL, LangGraph Blind Verifier retry loop, Socratic Hint leak guardrails, and n8n JSON validation.
- **Firestore Security Rules:** [`firebase/firestore.rules.test.ts`](./firebase/firestore.rules.test.ts) (`@firebase/rules-unit-testing`).
- **Playwright E2E:** [`tests/e2e/zekalab.spec.ts`](./tests/e2e/zekalab.spec.ts) (keyboard-first quiz `1–4 / H / Enter`, anti-spoiler network intercept, Analytics Radar, AI Studio HITL).
- **k6 Load Test:** [`benchmarks/k6-session-load.js`](./benchmarks/k6-session-load.js) (`p(95) < 60ms` threshold across 100 VUs).

---

## Quick Start (Zero-Docker Local Mode — Runs in 10 Seconds)

When `DATABASE_URL` is empty, the API automatically boots a real embedded **PostgreSQL 16** engine (`PGlite`), runs migrations + 12 bilingual TR/EN cognitive puzzles, and enables `AI_MODE=mock` so you can test the entire Player → Editor → Admin loop with zero API keys or Docker setup.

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

### Full Docker + Firebase Emulator Mode (Optional)
```bash
cp .env.example .env
docker compose up -d          # Starts PostgreSQL 16 (:5432) + n8n (:5678)
npx firebase emulators:start  # Starts Auth (:9099) + Firestore (:8080)
```

---

> *Disclaimer: ZekaLab Elo and cognitive radar metrics are practice estimates designed for personal growth and engineering demonstration, not clinical IQ measurements.*
