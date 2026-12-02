// The model behind the stored image embeddings (db/migrations/009). Its own
// module so lib/queries.js can read it without importing lib/embeddings.js,
// which imports lib/queries.js. Server only.
export const EMBED_MODEL = "cohere/embed-v4.0";
