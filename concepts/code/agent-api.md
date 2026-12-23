---
type: code
title: Agent API and MCP server
description: The keyed REST API and the keyed/keyless MCP server, their quota charging and how tools answer errors.
resource:
  - app/mcp/route.js
  - lib/agent-mcp.js
  - lib/agent-api.js
  - lib/agent-quota.js
---
- `app/mcp/route.js` serves Streamable HTTP through `createMcpHandler`
  (mcp-handler, a fresh stateless server per request, `maxDuration` 60).
  No Authorization header means keyless; a bad key is a 401, never a downgrade.
- `registerTools` in `lib/agent-mcp.js` registers the tools; each goes through
  `run`, which charges `chargeCall` (keyed) or `chargeAnon` (keyless, only
  `ANON_TOOLS`) and maps `EmbeddingsDisabled` to "unavailable right now".
- REST endpoints go through `agentResponse` in `lib/agent-api.js` (503 for
  `EmbeddingsDisabled`). `agentMatch` is find_designs; `agentSimilar` is find_similar.
- `chargeAnon` fails closed: no Redis on Vercel refuses keyless calls at once
  (protects gateway spend); `chargeCall` lets calls through on a Redis error.
- Long-lived streams: see [[mcp-listen-streams]].
