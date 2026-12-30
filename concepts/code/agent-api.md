---
type: code
title: Agent API and MCP server
description: The REST API, MCP server and markdown catalog behind one API key check, their quota charging and how tools answer errors.
resource:
  - app/mcp/route.js
  - lib/agent-mcp.js
  - lib/agent-api.js
  - lib/agent-quota.js
  - app/designs.md/route.js
  - app/llms-full.txt/route.js
---
- `app/mcp/route.js` serves Streamable HTTP through `createMcpHandler`
  (mcp-handler, a fresh stateless server per request, `maxDuration` 60).
  A missing or bad key is a 401 before any MCP handling (`requireKey`).
- `registerTools` in `lib/agent-mcp.js` registers the tools; each goes through
  `run`, which charges `chargeCall` and maps `EmbeddingsDisabled` to
  "unavailable right now".
- REST endpoints go through `agentResponse` in `lib/agent-api.js` (503 for
  `EmbeddingsDisabled`). `agentMatch` is find_designs; `agentSimilar` is find_similar.
- `/designs.md`, `/designs/<ref>.md` and `/llms-full.txt` go through `agentText`
  (same file): same key and quota, text errors, always `private, no-store`, so a
  shared cache never serves a keyed answer to a caller without a key.
- `chargeCall` lets calls through on a Redis error.
- Documented endpoints that take a key use `www.sqrap.com`: the bare domain
  redirects there, and clients drop `Authorization` on a cross-host redirect.
- Long-lived streams: see [[mcp-listen-streams]].
