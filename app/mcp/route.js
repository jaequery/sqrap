import { createMcpHandler } from "mcp-handler";
import { requireKey } from "../../lib/agent-api";
import { publicOrigin } from "../../lib/auth";
import { INSTRUCTIONS, SERVER_INFO, registerTools } from "../../lib/agent-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The tool and prompt lists never change (one stateless server per request), so
// they are not advertised as listChanged. Otherwise a 2026-07-28 client's
// `subscriptions/listen` POST is held open as an SSE stream until the function
// hits maxDuration (the 60 s "Task timed out" on POST /mcp); without the bits
// the SDK acknowledges it with nothing to listen to and closes it at once.
const handler = createMcpHandler(registerTools, {
  serverInfo: SERVER_INFO,
  instructions: INSTRUCTIONS,
  capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
});

// The remote MCP server (Streamable HTTP, stateless). Every request needs a valid
// Sqrap API key (else 401, before any MCP handling), and the tools charge that
// key's quota per call.
async function mcp(request) {
  const { key, response } = await requireKey(request);
  if (!key) return response;
  request.auth = { token: key.id, clientId: key.id, scopes: [], extra: { keyId: key.id, origin: publicOrigin(request) } };
  return handler(request);
}

export { mcp as GET, mcp as POST, mcp as DELETE };
