---
type: code
title: Embeddings and similarity
description: Local SigLIP image vectors and local BGE small text vectors, model ids on every row, pgvector nearest-neighbour search and the interactive time budget.
resource:
  - lib/embeddings.js
  - lib/embed-model.js
  - lib/siglip.js
  - lib/text-embed.js
  - lib/agent-api.js
  - pipeline/embed-sites.js
---
- Two separate spaces, both in-process with no key: `embedImages` (SigLIP,
  `siglipEmbed`, 768 dims) and `embedTexts` (BGE small, `textEmbed`, 384
  dims; a `search_query` gets BGE's query prefix). Never compare across them.
- Both load lazily once per process through `transformers` in
  `lib/siglip.js`, which sets the shared hub cache (`SIGLIP_CACHE_DIR`,
  `/tmp/siglip` on Vercel). A text model that cannot load throws
  `EmbeddingsDisabled`; `pipeline/embed-sites.js` stops its run on it.
- Every stored row records its model (`EMBED_MODEL`, `TEXT_EMBED_MODEL`);
  readers filter by it. A new model id makes every row pending:
  `pendingWhere` re-embeds, `npm run embed:sites -- --yes` does all at once.
  `site_embeddings.embedding` is dimensionless (migration 023).
- `agentMatch` checks `hasSiteTextVectors` first: with none of the current
  model it skips embedding the brief and ranks by quality with a note.
- Interactive callers in `lib/agent-api.js` wrap embeddings in `embedWithin`
  (`QUERY_EMBED_MS`, 12 s): any failure becomes `EmbeddingsUnavailable`, a
  clear tool error instead of a function timeout.
- `nearest` runs the HNSW query; `nearestToId` reuses a stored vector, no
  embedding call. `similarSites` compares site text vectors exactly.
