-- ZekaLab PostgreSQL 16 Schema (System of Record)
-- Hybrid CQRS-Lite Architecture: Authoritative ACID tables + Analytical SQL Indexes
-- Note: gen_random_uuid() is built into PostgreSQL 13+ core (works in Postgres 16 & PGlite).

-- 1. Users (linked to Firebase Auth UID + Glicko-2/Elo parameters)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'editor', 'admin')),
  current_elo INT NOT NULL DEFAULT 1200,
  rating_deviation NUMERIC(6,2) NOT NULL DEFAULT 200.00,
  streak_best INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_elo_desc ON users (current_elo DESC);

-- 2. Questions (logical question entity)
CREATE TABLE IF NOT EXISTS questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('logic', 'numeric', 'verbal', 'spatial')),
  difficulty_rating INT NOT NULL DEFAULT 1200,
  active_version_id UUID,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'archived')),
  source TEXT NOT NULL DEFAULT 'curated' CHECK (source IN ('curated', 'langgraph_ai', 'procedural_raven')),
  cognitive_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_pub_cat_diff
  ON questions (category, difficulty_rating)
  WHERE status = 'published';

-- 3. Immutable Question Versions (contains hidden correct_option_index — NEVER sent before submission)
CREATE TABLE IF NOT EXISTS question_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  version_num INT NOT NULL DEFAULT 1,
  prompt_tr TEXT NOT NULL,
  prompt_en TEXT NOT NULL,
  options_tr JSONB NOT NULL CHECK (jsonb_typeof(options_tr) = 'array' AND jsonb_array_length(options_tr) = 4),
  options_en JSONB NOT NULL CHECK (jsonb_typeof(options_en) = 'array' AND jsonb_array_length(options_en) = 4),
  correct_option_index INT NOT NULL CHECK (correct_option_index BETWEEN 0 AND 3),
  explanation_tr TEXT NOT NULL,
  explanation_en TEXT NOT NULL,
  visual_spec JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (question_id, version_num)
);

-- 4. Timed Quiz / Tournament Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'adaptive' CHECK (mode IN ('adaptive', 'tournament', 'category_drill')),
  category_filter TEXT CHECK (category_filter IS NULL OR category_filter IN ('logic', 'numeric', 'verbal', 'spatial')),
  question_version_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'expired')),
  total_score INT NOT NULL DEFAULT 0,
  max_streak INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON sessions (user_id, started_at DESC);

-- 5. Session Answers (Replay-proof via UNIQUE constraint)
CREATE TABLE IF NOT EXISTS session_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  question_version_id UUID NOT NULL REFERENCES question_versions(id) ON DELETE RESTRICT,
  submitted_option_index INT CHECK (submitted_option_index IS NULL OR submitted_option_index BETWEEN 0 AND 3),
  is_correct BOOLEAN NOT NULL,
  response_ms INT NOT NULL CHECK (response_ms >= 0),
  hints_used INT NOT NULL DEFAULT 0,
  awarded_points INT NOT NULL DEFAULT 0,
  flagged_anomaly BOOLEAN NOT NULL DEFAULT FALSE,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_version_id)
);

CREATE INDEX IF NOT EXISTS idx_answers_qv_correct ON session_answers (question_version_id, is_correct);

-- 6. Elo / Glicko-2 Rating History Ledger (powers Window Function analytics)
CREATE TABLE IF NOT EXISTS elo_history (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('logic', 'numeric', 'verbal', 'spatial')),
  elo_before INT NOT NULL,
  elo_after INT NOT NULL,
  delta INT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_elo_user_cat_time ON elo_history (user_id, category, recorded_at DESC);

-- 7. Socratic Hint Audit Log (enforces max 2 hints per question per session)
CREATE TABLE IF NOT EXISTS session_hints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  question_version_id UUID NOT NULL REFERENCES question_versions(id) ON DELETE CASCADE,
  hint_level INT NOT NULL CHECK (hint_level IN (1, 2)),
  hint_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_version_id, hint_level)
);

-- 8. LangGraph Agentic Generation & Verification Telemetry
CREATE TABLE IF NOT EXISTS agent_generation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID REFERENCES questions(id) ON DELETE SET NULL,
  workflow_run_id TEXT NOT NULL,
  category TEXT NOT NULL,
  target_difficulty INT NOT NULL,
  model_name TEXT NOT NULL,
  retry_count INT NOT NULL DEFAULT 0,
  is_valid BOOLEAN NOT NULL DEFAULT FALSE,
  quality_score INT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  verifier_reasoning TEXT,
  trace_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'rejected', 'published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_logs_status_time ON agent_generation_logs (status, created_at DESC);

-- 9. Deferrable FK for questions.active_version_id (prevents orphan version pointers)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_questions_active_version'
  ) THEN
    ALTER TABLE questions
      ADD CONSTRAINT fk_questions_active_version
      FOREIGN KEY (active_version_id)
      REFERENCES question_versions(id)
      ON DELETE SET NULL
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

-- 10. Migration tracking table
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
