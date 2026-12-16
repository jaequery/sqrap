-- Layout outline of each section, measured from the live DOM at capture
-- (outlineSections in pipeline/sections.js): column count and what each column
-- holds (text, image, video, cards, form), alignment, height in CSS px, and the
-- main elements (headline, subcopy, CTA count, images, video, logo row, cards).
-- lib/outline.js renders it as one line for agents. NULL until the page is
-- captured again or `npm run outline:backfill -- --apply` measures it.
-- Expand-only: code from before this migration never reads or writes it.
ALTER TABLE sections ADD COLUMN IF NOT EXISTS outline JSONB;
