-- Capturing and embedding through the operator API (lib/operator-capture.js,
-- lib/operator-embed.js), so a machine that opens strangers' websites needs no
-- database or image store key.
--
-- Expand-only. Code from before this migration never creates the new lease
-- kinds. They keep `held` NULL on purpose: that code (an older checkout running
-- pipeline:local) puts an expired lease's site into 'approved' unless it was
-- 'judging', which must never happen to a site nobody has judged.
ALTER TABLE operator_leases DROP CONSTRAINT IF EXISTS operator_leases_kind_check;
ALTER TABLE operator_leases ADD CONSTRAINT operator_leases_kind_check
  CHECK (kind IN ('judge', 'style', 'tags', 'imagery', 'capture', 'finish'));

-- One row per image a capture was allowed to upload, until a page that shows it
-- is stored. Rows whose lease has closed are uploads nothing uses: their files
-- are deleted. No foreign keys: a deleted site's late uploads must still be found.
CREATE TABLE IF NOT EXISTS operator_uploads (
  path       TEXT PRIMARY KEY,  -- relative to the shots root, chosen by the server
  lease_id   TEXT NOT NULL,
  dir        TEXT NOT NULL,     -- one page's images: <site id>/<random>/
  size       INTEGER NOT NULL,
  expires_at TEXT NOT NULL      -- of the permission to upload
);
CREATE INDEX IF NOT EXISTS operator_uploads_lease ON operator_uploads(lease_id);

-- Embedding work handed out: only the run that claimed a row can store its
-- vector, until it expires. `id` is a section, screen or site id.
CREATE TABLE IF NOT EXISTS operator_embeds (
  kind       TEXT NOT NULL CHECK (kind IN ('sections', 'screens', 'sites')),
  id         TEXT NOT NULL,
  site_id    TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  run_id     TEXT NOT NULL,
  text_hash  TEXT,              -- of the site text that was handed out
  expires_at TEXT NOT NULL,
  done_at    TEXT,
  PRIMARY KEY (kind, id)
);
