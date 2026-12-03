// The models behind the stored embeddings. Their own module so lib/queries.js
// can read them without importing lib/embeddings.js, which imports
// lib/queries.js. Server only.
//
// Image vectors (`embeddings`, db/migrations/009 and 018): SigLIP base, run
// locally (lib/siglip.js), 768 dims. Site text vectors and briefs
// (`site_embeddings`, db/migrations/017): cohere/embed-v4.0 through AI Gateway,
// 512 dims. The two spaces are separate: a text vector is never compared with an
// image vector.
export const EMBED_MODEL = "Xenova/siglip-base-patch16-224";
export const TEXT_EMBED_MODEL = "cohere/embed-v4.0";
