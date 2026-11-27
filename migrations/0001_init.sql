-- Secret Santa v1 initial schema
-- D1 SQLite database: secret-santa-db (binding: DB)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  budget_text TEXT NOT NULL DEFAULT '',
  exchange_date TEXT NOT NULL DEFAULT '',
  season_label TEXT NOT NULL DEFAULT 'Secret Santa 2026',
  draw_run_at TEXT,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (id, budget_text, exchange_date, season_label, draw_run_at, updated_at)
VALUES (1, '', '', 'Secret Santa 2026', NULL, '2026-11-21T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exclusions (
  member_a TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_b TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_a, member_b),
  CHECK (member_a < member_b)
);

CREATE TABLE IF NOT EXISTS magic_links (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('invite', 'relink')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  invalidated_at TEXT,
  claim_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_magic_links_member_id ON magic_links(member_id);
CREATE INDEX IF NOT EXISTS idx_magic_links_claim_id ON magic_links(claim_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  device_hint TEXT NOT NULL DEFAULT 'Browser'
);

CREATE INDEX IF NOT EXISTS idx_sessions_member_id ON sessions(member_id);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS relink_requests (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fulfilled', 'dismissed')),
  fulfilled_link_hash TEXT
);

CREATE INDEX IF NOT EXISTS idx_relink_requests_member_status ON relink_requests(member_id, status, created_at);

CREATE TABLE IF NOT EXISTS interests (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  wishlist_text TEXT NOT NULL DEFAULT '',
  notes_text TEXT NOT NULL DEFAULT '',
  interview_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS claim_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  claimed_at TEXT NOT NULL,
  device_hint TEXT NOT NULL DEFAULT 'Browser',
  acked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_claim_events_claimed_at ON claim_events(claimed_at);

-- Encrypted recipient assignments only. Never store plaintext recipient IDs or names.
CREATE TABLE IF NOT EXISTS assignments (
  giver_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  recipient_ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  season TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1
);
