---
type: code
title: Capture pipeline and judge
description: How sites are discovered, captured, judged by Claude and embedded, on the owner's machine (pipeline:local, Claude Code judge); the Vercel crons are off.
resource:
  - pipeline/run.js
  - pipeline/capture.js
  - pipeline/judge/index.js
  - pipeline/judge/claude-code.js
  - scripts/pipeline-local.js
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
- `SQRAP_JUDGE_BACKEND=claude-code` (`judgeBackend`, `--judge claude-code`)
  routes every `ask()` through `askClaudeCode` in `pipeline/judge/claude-code.js`:
  headless `claude -p` with the same schema, images as temp files, model
  recorded as `claude-code`, `costOf` 0. `stopsAiWork` (401/402/403, no
  credentials, no `claude`, `usage_limit`) ends the run's AI work; sites stay queued.
- `pipeline/embed.js` makes SigLIP image vectors; `pipeline/embed-sites.js`
  makes one local BGE small text vector per public site (`embedSitesNew`).
- Production: `npm run pipeline:local` (`scripts/pipeline-local.js`) from a
  Fredrin Automation on the owner's machine, with the Claude Code judge and
  SigLIP and site text embeddings. The Vercel cron routes (`app/api/cron/pipeline`,
  `app/api/cron/embed`) are unscheduled and answer 410 unless
  `SQRAP_CRON_PIPELINE=1`.
