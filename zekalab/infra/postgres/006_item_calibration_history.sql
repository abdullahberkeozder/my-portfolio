-- Closed-loop IRT 3PL / Glicko-2 item difficulty calibration audit history
CREATE TABLE IF NOT EXISTS question_calibration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  question_version_id UUID REFERENCES question_versions(id) ON DELETE SET NULL,
  elo_before INT NOT NULL,
  elo_after INT NOT NULL,
  delta INT NOT NULL,
  attempts INT NOT NULL,
  solve_rate_pct NUMERIC(5,2) NOT NULL,
  mean_solver_elo INT NOT NULL,
  median_response_ms INT,
  trigger_source TEXT NOT NULL DEFAULT 'studio_ui'
    CHECK (trigger_source IN ('studio_ui', 'n8n_cron', 'api')),
  calibrated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_q_calibration_question_time
  ON question_calibration_logs (question_id, calibrated_at DESC);
