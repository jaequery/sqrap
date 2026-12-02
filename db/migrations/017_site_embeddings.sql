-- Text embeddings of sites for find_designs (match an agent's free-text brief,
-- lib/agent-api.js agentMatch): one 512-dim vector per public site, from its
-- name, tagline, description, industry, styles and the page patterns and
-- section types captured on it, made by cohere/embed-v4.0 (the model of the
-- image vectors in `embeddings`, db/migrations/009, so a brief can be compared
-- with both) through Vercel AI Gateway. Made by pipeline/embed-sites.js.
--
-- `text_hash` is the md5 of the text that was embedded: when the site's text
-- changes (a new page, styles, a judge rerun) the row is embedded again. A
-- failed attempt keeps a row with a NULL embedding, its error and how often it
-- failed. Rows go with their site, and are deleted when the site leaves public
-- view (purgeSiteShots in lib/shots.js). Expand-only: code from before this
-- migration never reads the table.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS site_embeddings (
  site_id    TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  model      TEXT NOT NULL,
  text_hash  TEXT NOT NULL,
  embedding  vector(512),
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS site_embeddings_vector ON site_embeddings USING hnsw (embedding vector_cosine_ops);
