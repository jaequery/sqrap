import { NextResponse } from "next/server";
import { classifyAgent, mcpClientOf, recordBotHit, surfaceOf } from "./lib/bots.js";

// Bot and agent analytics (lib/bots.js): classifies each request by user agent
// and counts it per day, bot and surface in Redis after the response is on its
// way (waitUntil), so it adds no latency. Browsers on HTML pages are not
// counted: they are most of the traffic and not what this measures.
export function proxy(request, event) {
  if (request.method === "OPTIONS") return NextResponse.next();
  const surface = surfaceOf(request.nextUrl.pathname);
  if (!surface) return NextResponse.next();
  const bot = classifyAgent(request.headers.get("user-agent"));
  if (bot === "human" && surface === "html") return NextResponse.next();
  event.waitUntil(record(request, bot, surface).catch(() => {}));
  return NextResponse.next();
}

async function record(request, bot, surface) {
  let mcp = null;
  if (surface === "/mcp" && request.method === "POST") {
    mcp = { keyed: /^Bearer\s+\S/i.test(request.headers.get("authorization") || ""), client: null };
    // The client's name rides on initialize, a small JSON-RPC body; only that is kept, as a known label.
    const size = Number(request.headers.get("content-length"));
    if (size > 0 && size <= 16384) {
      const body = await request.clone().json().catch(() => null);
      const init = [].concat(body || []).find((m) => m?.method === "initialize");
      if (init) mcp.client = mcpClientOf(init.params?.clientInfo?.name);
    }
  }
  await recordBotHit({ bot, surface, mcp });
}

// Everything but Next's assets, the screenshots and the site's own API (the
// agent API under /api/v1 is matched separately).
export const config = {
  matcher: ["/((?!_next/|shots/|api/|favicon\\.ico).*)", "/api/v1/:path*"],
};
