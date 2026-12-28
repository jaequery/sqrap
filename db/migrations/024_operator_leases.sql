-- Work the operator API (app/api/operator/work) handed to an agent: one row per
-- item. While closed_at is NULL the agent holds the site; only the run that
-- claimed it (run_id) can answer, and only until expires_at. A closed row keeps
-- the last answer's hash and verdict, so a retry after a lost response gets the
-- same verdict instead of storing the answer twice.
-- Expand-only: a new table that code from before this migration never touches.
CREATE TABLE IF NOT EXISTS operator_leases (
  id            TEXT PRIMARY KEY,           -- random, unguessable
  run_id        TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('judge', 'style', 'tags', 'imagery')),
  site_id       TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  page_id       TEXT REFERENCES pages(id) ON DELETE CASCADE,
  held          TEXT CHECK (held IN ('judging', 'capturing')), -- the status the site is held in; NULL for backlog work, which leaves it public
  state         JSONB NOT NULL DEFAULT '{}',
  attempts_left INTEGER NOT NULL,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  closed_at     TEXT,
  outcome       TEXT,                       -- done, failed, released, expired, optout, superseded, error
  answer_hash   TEXT,
  verdict       JSONB
);

-- One holder per site, whatever the kind of work.
CREATE UNIQUE INDEX IF NOT EXISTS operator_leases_open ON operator_leases(site_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS operator_leases_run ON operator_leases(run_id);
