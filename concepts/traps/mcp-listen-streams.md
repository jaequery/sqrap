---
type: traps
title: MCP listChanged keeps listen streams open until the function dies
description: Advertising tools/prompts listChanged on the stateless /mcp server makes 2026-07-28 clients hold subscriptions/listen POSTs open past maxDuration.
---
`@modelcontextprotocol/server` (behind mcp-handler) serves `subscriptions/listen`
POSTs as SSE streams that stay open with keepalives for as long as the server
advertises a `listChanged` bit the client asked for. `McpServer` turns
`tools.listChanged` and `prompts.listChanged` on by default when tools or prompts
are registered. On Vercel each such POST ran to `maxDuration` and logged
"Task timed out after 60 seconds" (December 2026, 74 per hour).

`app/mcp/route.js` therefore passes `capabilities: { tools: { listChanged: false },
prompts: { listChanged: false } }`: the per-request server's lists never change,
so the SDK acknowledges a listen with nothing to watch and closes it in
milliseconds. Do not drop that option, and do not add resources with
`listChanged` (or `resources.subscribe`) without the same treatment.
