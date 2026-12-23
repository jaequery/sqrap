---
type: code
title: Sqrap overview
description: What Sqrap is and how its browse UI, data layer, capture pipeline and agent surfaces fit together.
resource:
  - app/page.jsx
  - app/Sqrap.jsx
  - lib/sqrap.js
  - lib/db.js
  - pipeline/run.js
  - app/mcp/route.js
---
Sqrap is a free, open-source design-inspiration library of real websites,
captured page by page and section by section, judged, then browsed by people
and queried by agents. Next.js App Router, plain JS, deployed on Vercel.

- Browse UI: `app/page.jsx` is a static shell; `app/Sqrap.jsx` calls `mount`
  from `lib/sqrap.js`, which renders imperatively and keeps view state in the URL hash.
- Data: Neon Postgres through `lib/db.js` only (`query`, `all`, `get`, `tx`);
  captured images ("shots") in Vercel Blob. See [[pipeline]].
- Pipeline: `runPipeline` in `pipeline/run.js` discovers, captures, judges,
  tags and embeds sites; production runs it on the owner's machine (`npm run pipeline:local`, Claude Code judge); the Vercel crons are off.
- Agent surfaces: the MCP server (`app/mcp/route.js`) and REST API, both over
  the same reads; see [[agent-api]] and [[embeddings]].
