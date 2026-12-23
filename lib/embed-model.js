// The models behind the stored embeddings. Their own module so lib/queries.js
// can read them without importing lib/embeddings.js, which imports
// lib/queries.js. Server only.
//
// Image vectors (`embeddings`, db/migrations/009 and 018): SigLIP base, run
// locally (lib/siglip.js), 768 dims. Site text vectors and briefs
// (`site_embeddings`, db/migrations/017, 023): BGE small, run locally
// (lib/text-embed.js), 384 dims. The two spaces are separate: a text vector is
// never compared with an image vector.
//
// Every stored vector records its model, and readers only use rows of the
// current one: a row of another model (cohere/embed-v4.0, 512 dims, through AI
// Gateway until December 2026) is stale, and pipeline/embed-sites.js embeds
// that site again (`npm run embed:sites -- --yes` does them all at once).
export const EMBED_MODEL = "Xenova/siglip-base-patch16-224";
export const TEXT_EMBED_MODEL = "Xenova/bge-small-en-v1.5";
