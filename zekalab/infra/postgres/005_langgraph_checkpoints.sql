-- Durable LangGraph checkpointer tables (PostgreSQL 16 + PGlite compatible)
CREATE TABLE IF NOT EXISTS langgraph_checkpoints (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  checkpoint_id TEXT NOT NULL,
  parent_checkpoint_id TEXT,
  checkpoint_type TEXT NOT NULL,
  checkpoint_data TEXT NOT NULL,
  metadata_type TEXT NOT NULL,
  metadata_data TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE INDEX IF NOT EXISTS idx_lg_checkpoints_lookup
  ON langgraph_checkpoints (thread_id, checkpoint_ns, created_at DESC, checkpoint_id DESC);

CREATE TABLE IF NOT EXISTS langgraph_checkpoint_writes (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  checkpoint_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  idx INT NOT NULL,
  channel TEXT NOT NULL,
  value_type TEXT NOT NULL,
  value_data TEXT NOT NULL,
  PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

ALTER TABLE agent_generation_logs
  ADD COLUMN IF NOT EXISTS checkpoint_thread_id TEXT,
  ADD COLUMN IF NOT EXISTS checkpoint_status TEXT NOT NULL DEFAULT 'none'
    CHECK (checkpoint_status IN ('none', 'interrupted', 'resumed', 'completed'));
