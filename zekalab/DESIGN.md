# ZekaLab Design System (`DESIGN.md`)

> Synthesized from **`pbakaus/impeccable`** (`distill` / `quieter`), **`shadcn-ui/ui`** (restraint & monochrome spine), **`emilkowalski/skills`** (taste & purposeful motion), and **`nextlevelbuilder/ui-ux-pro-max-skill`** (clear visual hierarchy).

---

## The 6 Non-Negotiable UX/UI Laws

### 1. Maximum Card Nesting Depth = `1`
Never nest a bordered card inside another bordered card (`card > card > card` creates visual fatigue).
- Place editorial heroes, headers, and quest strips **directly on the canvas** using whitespace and a single `border-b` hairline.
- Compact interactive labs (`Raven`, `Ordering`, `Function`, `Analogy`) sit **borderless** inside their host preview container (`compact = true`).

### 2. 90% Neutral Surface / 10% Single Accent
Resist "color soup."
- Light canvas: `#FAF9F7` · Sidebar: `#F4F3F0` · Surface: `#FFFFFF` · Hairline: `rgba(17, 24, 39, 0.08)`
- Dark canvas: `#09090B` · Sidebar: `#0D0D10` · Surface: `#121215` · Hairline: `rgba(255, 255, 255, 0.08)`
- Primary action accent: Calm Emerald `#16A34A` (Arena CTA & success). Developer Studio accent: Muted Indigo `#5E6AD2`. Everything else stays monochrome zinc/slate.

### 3. Zero "AI Slop" Icon Boxes Next to Headings
Never place a colored rounded-square icon tile to the left of every `<h1>`/`<h2>`/`<h3>`. Typography, weight, and spacing establish hierarchy on their own.

### 4. Zero Developer Telemetry in User Chrome
Never leak `DB: pglite`, `AI: mock`, `v1.2`, or duplicate `Anti-Spoiler Active` / `Elo 1420` badges into the primary navigation rail or hero chrome. Technical telemetry belongs exclusively inside **AI Studio** or `/health`.

### 5. One Primary Action per Viewport
Every view has **one** unmistakable visual focal point:
- **Arena:** Start Adaptive Session (5 Questions)
- **Analytics:** Composite Zeka Index & 28-Day Activity trend
- **Leaderboard:** Top-3 standings & Elo comparison
- **AI Studio:** Generate Puzzle via LangGraph

### 6. Whitespace & Restraint Over Borders
Prefer **open space, `divide-x` unified metric strips, and subtle 1px shadows** over heavy 4px bevels, stacked gradient strips, and glowing rings. Keep motion subtle, interruptible, and GPU-composited (`prefers-reduced-motion` always respected).
