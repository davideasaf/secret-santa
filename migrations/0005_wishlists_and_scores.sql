-- Structured wishlist items, one-time legacy migration marker, and private owner-only quality scores.

CREATE TABLE IF NOT EXISTS wishlist_items (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  claimed_by_member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  claimed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (claimed_by_member_id IS NULL OR claimed_by_member_id <> member_id)
);

CREATE INDEX IF NOT EXISTS idx_wishlist_items_member_sort
  ON wishlist_items(member_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS wishlist_item_migrations (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  migrated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wishlist_scores (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  overall_score INTEGER NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('great', 'good', 'needs_work', 'poor')),
  summary TEXT NOT NULL,
  specificity_note TEXT NOT NULL DEFAULT '',
  budget_note TEXT NOT NULL DEFAULT '',
  tips_json TEXT NOT NULL DEFAULT '[]',
  model TEXT NOT NULL DEFAULT '',
  scored_at TEXT NOT NULL
);
