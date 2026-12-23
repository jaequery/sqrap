-- Site text vectors move from cohere/embed-v4.0 through AI Gateway (512 dims)
-- to BGE small run in-process (Xenova/bge-small-en-v1.5, 384 dims,
-- lib/text-embed.js). The column loses its fixed dimension so both kinds of row
-- fit while the sites are embedded again: every reader filters by `model`
-- (lib/embed-model.js TEXT_EMBED_MODEL) and only compares vectors of one model,
-- and the code before this migration keeps writing and reading its 512-dim
-- rows. There is no vector index on this table (find_designs compares each
-- site's row exactly), so an untyped vector costs nothing.
ALTER TABLE site_embeddings ALTER COLUMN embedding TYPE vector;
