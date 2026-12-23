import { createMcpHandler } from "mcp-handler";
import { requireKey } from "../../lib/agent-api";
import { clientIp, publicOrigin } from "../../lib/auth";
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

// The remote MCP server (Streamable HTTP, stateless). A request with no
// Authorization header is keyless: it may call the read-only tools in
// ANON_TOOLS (lib/agent-mcp.js) within a small daily quota per caller address
// (clientIp in lib/auth.js: the socket peer stamped by next.config.mjs, or the
// last X-Forwarded-For hop only when that peer is a local or private proxy). A request that sends Authorization needs a valid Sqrap API
// key (else 401, never a silent downgrade to keyless) and the tools charge that
// key's quota per call.
async function mcp(request) {
  const origin = publicOrigin(request);
  if (!request.headers.has("authorization")) {
    request.auth = { token: "anonymous", clientId: "anonymous", scopes: [], extra: { anonIp: clientIp(request.headers), origin } };
    return handler(request);
  }
  const { key, response } = await requireKey(request);
  if (!key) return response;
  request.auth = { token: key.id, clientId: key.id, scopes: [], extra: { keyId: key.id, origin } };
  return handler(request);
}

export { mcp as GET, mcp as POST, mcp as DELETE };
