-- Design tokens of each screen, measured from the live DOM at capture
-- (pipeline/tokens.js): fonts and the h1/h2/h3/body type scale, spacing
-- rhythm, content max-width and grid columns, corner radii, the primary and
-- secondary button and the link style. NULL until the page is captured again
-- or `npm run tokens:backfill -- --apply` measures it.
-- Expand-only: code from before this migration never reads or writes it.
ALTER TABLE screens ADD COLUMN IF NOT EXISTS tokens JSONB;
