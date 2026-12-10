-- Audio Tools — site's own tables (D1, bound as DB on preview and production),
-- exactly the backend contract's migration 0001.
-- shipsite_contact_messages is the platform-managed contact table; the rest
-- back Google sign-in, the paid tier, the saved chart library and the
-- transient cloud-analysis window.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS plans_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'stripe',
  user_id TEXT,
  customer_email TEXT,
  stripe_customer TEXT,
  tier TEXT NOT NULL,
  billing TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL,
  amount_usd REAL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_plans_orders_user ON plans_orders (user_id);

CREATE TABLE IF NOT EXISTS usage_counters (
  user_id TEXT NOT NULL,
  period TEXT NOT NULL,
  analyses INTEGER NOT NULL DEFAULT 0,
  exports INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, period)
);

CREATE TABLE IF NOT EXISTS analyses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  state TEXT NOT NULL,
  r2_key TEXT,
  replicate_id TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_analyses_user ON analyses (user_id, created_at);

CREATE TABLE IF NOT EXISTS saved_charts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  song TEXT NOT NULL,
  key TEXT,
  chords_json TEXT NOT NULL,
  saved_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_saved_charts_user ON saved_charts (user_id);

CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
