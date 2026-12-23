---
type: code
title: Capture pipeline and judge
description: How sites are discovered, captured, judged by Claude and embedded, locally and from Vercel Cron.
resource:
  - pipeline/run.js
  - pipeline/capture.js
  - pipeline/judge/index.js
  - pipeline/embed.js
  - pipeline/embed-sites.js
  - app/api/cron/pipeline/route.js
---
- `runPipeline` (`pipeline/run.js`) drives a batch: discover, capture
  (`pipeline/capture.js`), judge, then embeddings.
- The judge (`pipeline/judge/index.js`) scores a site's home folds with
  `judgeModel` and tags/styles pages with the cheaper `helperModel`. It calls
  Anthropic directly when `ANTHROPIC_API_KEY` is set (`viaGateway` false),
  else AI Gateway with `gatewayToken` from `lib/gateway-auth.js`; a 401 to the
  key retries once on the OIDC token (`rejectGatewayKey`).
- `pipeline/embed.js` makes SigLIP image vectors; `pipeline/embed-sites.js`
  makes one Cohere text vector per public site, through the gateway.
- Production: `app/api/cron/pipeline/route.js`, small batches inside its
  `maxDuration`, stopped for the day at the Claude spend cap.
