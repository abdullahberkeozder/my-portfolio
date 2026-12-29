-- Phase G: LangGraph blind verification proof artifacts, attempt repair diffs, and bidirectional n8n HITL routing
ALTER TABLE agent_generation_logs
  ADD COLUMN IF NOT EXISTS draft_attempts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS blind_payload_hash TEXT,
  ADD COLUMN IF NOT EXISTS n8n_status TEXT NOT NULL DEFAULT 'local_only'
    CHECK (n8n_status IN (
      'local_only', 'queued', 'delivered', 'webhook_failed',
      'approved_n8n', 'rejected_n8n', 'approved_studio', 'rejected_studio'
    )),
  ADD COLUMN IF NOT EXISTS n8n_execution_id TEXT,
  ADD COLUMN IF NOT EXISTS n8n_resume_url TEXT,
  ADD COLUMN IF NOT EXISTS n8n_dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS n8n_last_error TEXT,
  ADD COLUMN IF NOT EXISTS decision_source TEXT
    CHECK (decision_source IS NULL OR decision_source IN ('studio_ui', 'n8n_callback'));

CREATE INDEX IF NOT EXISTS idx_agent_logs_n8n_status ON agent_generation_logs (n8n_status, created_at DESC);
