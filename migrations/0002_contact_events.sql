-- Audio Tools — platform event + contact contract (0002).
-- shipsite_contact_messages was created in 0001 with the starter's columns
-- (email, message); the platform contract stores id, path, payload and
-- created_at. Rebuild it, keeping any rows the starter schema already took.
ALTER TABLE shipsite_contact_messages RENAME TO shipsite_contact_messages_old;
CREATE TABLE shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO shipsite_contact_messages (id, path, payload, created_at)
  SELECT 'msg_' || lower(hex(randomblob(8))), '/', json_object('email', email, 'message', message), created_at
  FROM shipsite_contact_messages_old;
DROP TABLE shipsite_contact_messages_old;

-- shipsite_events: the site's own event record (visit, task_start,
-- task_complete, export), one row per event the pages report.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  sid TEXT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred ON shipsite_events (occurred_at);
