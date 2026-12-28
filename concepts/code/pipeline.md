---
type: code
title: Capture pipeline and judge
description: How sites are discovered, captured, judged by Claude and embedded, on the owner's machine (pipeline:local, Claude Code judge) or Fredrin Cloud (pipeline:cloud and agent:score, the agent is the judge, all through the operator API); the Vercel crons are off.
resource:
  - pipeline/run.js
  - pipeline/capture.js
  - pipeline/judge/index.js
  - pipeline/judge/claude-code.js
  - pipeline/judge/agent.js
  - pipeline/pass.js
  - scripts/pipeline-local.js
  - scripts/pipeline-cloud.js
  - scripts/agent-judge.js
  - scripts/agent-score.js
  - lib/operator-work.js
  - lib/operator-capture.js
  - lib/capture-store.js
  - pipeline/store.js
  - pipeline/store-api.js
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
- `SQRAP_JUDGE_BACKEND=agent` routes `ask()` to `askAgent` in
  `pipeline/judge/agent.js`: a file mailbox the running agent answers with
  `scripts/agent-judge.js`, checked in the pipeline process (`schemaErrors`, then
  the validator), label `fredrin-agent`, cost 0. `AgentGone` stops the AI work;
  `touchClaim` keeps slow claims from going stale.
- Each step is a request half and an apply half (`judgeRequest` /
  `applyJudgement`, `styleRequest` / `applyStyle`, `tagBatches` + `tagRequest` /
  `applyPageTags`, `imageryRequest` / `applyImagery`), so the operator API
  (`claimWork`, `answerWork` in `lib/operator-work.js`) can run them in two
  requests. Leases in `operator_leases` say who holds a site
  (`releaseExpiredLeases`).
- `pipeline/capture.js` and `pipeline/discover/` store through `pipeline/store.js`:
  `store-db.js` by default, `apiStore` (`store-api.js`) after `useStore`. The
  server side is `lib/operator-capture.js` (`claimCapture`, `checkCapture`,
  `grantUploads`, `savePage`); both ends write rows with `storePage` in
  `lib/capture-store.js`. Images go to a new folder per page, so nothing live is
  overwritten; `sweepUploads` deletes what was never used.
- A site's events mark its way through the operator API: `home_tagged`,
  `subpages_captured`, `tagged` (`OPERATOR_CLAIMS` in `lib/db.js`). The direct
  "finish" claim takes any approved site without `tagged` and without a lease.
- `applyRetries` (`lib/infra-retries.js`, `npm run retry:infra`) re-queues sites
  that failed through our own breakdowns, once each.
- `pipeline/embed.js` makes SigLIP image vectors; `pipeline/embed-sites.js`
  makes one local BGE small text vector per public site (`embedSitesNew`).
- Production: `npm run pipeline:local` (`scripts/pipeline-local.js`) from a
  Fredrin Automation on the owner's machine (`runPass` in `pipeline/pass.js`).
  On Fredrin Cloud, `npm run pipeline:cloud` discovers, captures and embeds and
  `npm run agent:score` judges and tags, both with only `SQRAP_INGEST_TOKEN`. The
  Vercel cron routes answer 410 unless `SQRAP_CRON_PIPELINE=1`.
