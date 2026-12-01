CREATE TABLE IF NOT EXISTS advisory_cases (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  client_name    TEXT NOT NULL DEFAULT '',
  payload_json   TEXT NOT NULL DEFAULT '{}',
  has_ai_report  INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_advisory_cases_user ON advisory_cases(user_id, updated_at DESC);
