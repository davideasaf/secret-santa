-- Optional server-side pinned assignments (never shown in member UI or human /admin UI).
CREATE TABLE IF NOT EXISTS pinned_assignments (
  giver_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  CHECK (giver_id <> recipient_id)
);
