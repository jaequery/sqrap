---
type: code
title: Embeddings and similarity
description: Local SigLIP image vectors, Cohere text vectors through AI Gateway, pgvector nearest-neighbour search and the interactive time budget.
resource:
  - lib/embeddings.js
  - lib/gateway-auth.js
  - lib/siglip.js
  - lib/agent-api.js
---
- Two separate spaces: `embedImages` (SigLIP, local, 768 dims) and
  `embedTexts` (cohere/embed-v4.0 via AI Gateway `/embeddings`, 512 dims).
  Never compare across them.
- `embedInputs` retries 429/5xx twice; `signal` bounds the whole call,
  waits included. A 401 to `AI_GATEWAY_API_KEY` switches the process to the
  OIDC token once (`rejectGatewayKey`); `gatewayToken` bounds the OIDC fetch.
- Interactive callers in `lib/agent-api.js` wrap embeddings in `embedWithin`
  (`QUERY_EMBED_MS`, 12 s): any failure becomes `EmbeddingsUnavailable`, a
  clear tool error instead of a function timeout.
- `nearest` runs the HNSW query; `nearestToId` reuses a stored vector, no
  embedding call. `AI_GATEWAY_BASE_URL` points text embeddings at a local stub.
