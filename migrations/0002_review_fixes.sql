-- Review fixes: one pending re-link request per member, and a draw marker so
-- concurrent draws cannot both replace assignments.

CREATE UNIQUE INDEX IF NOT EXISTS idx_relink_requests_one_pending
  ON relink_requests(member_id) WHERE status = 'pending';

-- Random id of the committed draw; assignment writes are gated on it.
ALTER TABLE settings ADD COLUMN draw_id TEXT;

-- Number of people in the committed draw (counts only, never pairings).
ALTER TABLE settings ADD COLUMN draw_size INTEGER;
