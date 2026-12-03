-- Image embeddings move from cohere/embed-v4.0 (512 dims, through AI Gateway)
-- to SigLIP base run locally (Xenova/siglip-base-patch16-224, 768 dims,
-- lib/siglip.js). The Cohere rows are dropped: the images were sent as data-URI
-- strings to an endpoint that embedded them as text, so those vectors carried
-- no visual meaning. pipeline/embed.js and `npm run embed:backfill` make the new
-- ones.
--
-- Code from before this migration filters on model = 'cohere/embed-v4.0', so
-- while it still serves it finds no vectors ("not embedded yet") and its cron
-- cannot store new 512-dim ones; nothing errors on reads.
DROP INDEX IF EXISTS embeddings_vector;
DELETE FROM embeddings;
ALTER TABLE embeddings ALTER COLUMN embedding TYPE vector(768);
CREATE INDEX embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops);
