CREATE TABLE IF NOT EXISTS risk_profiles (
  id                TEXT PRIMARY KEY,
  client_user_id    TEXT,
  respondent_name   TEXT NOT NULL DEFAULT '',
  contact           TEXT NOT NULL DEFAULT '',
  email             TEXT NOT NULL DEFAULT '',
  note              TEXT NOT NULL DEFAULT '',
  effective_level   INTEGER NOT NULL DEFAULT 1,
  capacity_level    INTEGER NOT NULL DEFAULT 1,
  capacity_score    INTEGER NOT NULL DEFAULT 0,
  tolerance_level   INTEGER NOT NULL DEFAULT 1,
  tolerance_score   INTEGER NOT NULL DEFAULT 0,
  required_level    INTEGER NOT NULL DEFAULT 1,
  horizon_cap_pct   INTEGER NOT NULL DEFAULT 20,
  archetype         TEXT NOT NULL DEFAULT '',
  ips_type          TEXT NOT NULL DEFAULT '',
  warnings_json     TEXT NOT NULL DEFAULT '[]',
  payload_json      TEXT NOT NULL DEFAULT '{}',
  source            TEXT NOT NULL DEFAULT 'wonder-hub',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_risk_profiles_created ON risk_profiles(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_risk_profiles_client ON risk_profiles(client_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_risk_profiles_email ON risk_profiles(email);
