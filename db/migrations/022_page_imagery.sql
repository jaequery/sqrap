-- A page's image treatment (IMAGERY in lib/taxonomy.js): one primary value,
-- up to two secondary ones, and a one-sentence description of what its hero
-- shows, from the Haiku tag call (tagSite) or, for pages tagged before this,
-- the imagery backfill (imageryNew in pipeline/judge, run by the cron).
--
-- NULL imagery means not labeled yet. imagery_at is when it was labeled;
-- imagery_attempts counts failed attempts so the backfill gives up on a page
-- after a few.
-- Expand-only: code from before this migration never reads or writes it.
ALTER TABLE pages ADD COLUMN IF NOT EXISTS imagery TEXT;
ALTER TABLE pages ADD COLUMN IF NOT EXISTS imagery_secondary TEXT[];
ALTER TABLE pages ADD COLUMN IF NOT EXISTS hero_image TEXT;
ALTER TABLE pages ADD COLUMN IF NOT EXISTS imagery_at TEXT;
ALTER TABLE pages ADD COLUMN IF NOT EXISTS imagery_attempts INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS pages_imagery ON pages (imagery);
