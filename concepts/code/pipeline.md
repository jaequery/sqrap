---
type: code
title: Capture pipeline and judge
description: How sites are discovered, captured, judged by Claude and embedded, on the owner's machine (pipeline:local, Claude Code judge) or Fredrin Cloud (agent:score, the agent is the judge, through the operator API); the Vercel crons are off.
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
  (`releaseExpiredLeases`); its `home_tagged` event leaves the site to the
  "finish" claim, which looks for `tagged`.
- `pipeline/embed.js` makes SigLIP image vectors; `pipeline/embed-sites.js`
  makes one local BGE small text vector per public site (`embedSitesNew`).
- Production: `npm run pipeline:local` (`scripts/pipeline-local.js`) from a
  Fredrin Automation on the owner's machine. On Fredrin Cloud,
  `npm run agent:score` scores what is captured with only `SQRAP_INGEST_TOKEN`;
  `npm run pipeline:cloud` is the whole pass (`runPass`) and needs the database
  and Blob keys. The Vercel cron routes answer 410 unless `SQRAP_CRON_PIPELINE=1`.
