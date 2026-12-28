import { NextResponse } from "next/server";
import { classifyAgent, mcpClientOf, recordBotHit, surfaceOf } from "./lib/bots.js";

// Two jobs, both before the route renders:
//
// Bot and agent analytics (lib/bots.js): classifies each request by user agent
// and counts it per day, bot and surface in Redis after the response is on its
// way (waitUntil), so it adds no latency. Browsers on HTML pages are not
// counted: they are most of the traffic and not what this measures.
//
// Content negotiation for agents: `/` and `/agents` answer in markdown when the
// request's Accept header prefers text/markdown over text/html (an explicit
// `text/markdown` with a q at least that of `text/html`; browsers list text/html
// and never text/markdown, so they keep the HTML page). Same facts, only in
// markdown: `/` gets the /llms.txt text (app/index.md), `/agents` its guide
// (app/agents.md). The markdown answers carry `Vary: Accept`; the choice is
// made here, per request, ahead of any cached page. (Next sets Vary itself on
// its HTML pages and drops one added here.)
const MARKDOWN = { "/": "/index.md", "/agents": "/agents.md" };

// q of the first Accept entry whose type is in `types`, 0 when none lists it.
function quality(accept, types) {
  for (const part of accept.split(",")) {
    const [type, ...params] = part.split(";").map((x) => x.trim().toLowerCase());
    if (!types.includes(type)) continue;
    const q = params.find((p) => p.startsWith("q="));
    const n = q ? Number(q.slice(2)) : 1;
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function prefersMarkdown(accept = "") {
  const md = quality(accept, ["text/markdown", "text/x-markdown"]);
  return md > 0 && md >= quality(accept, ["text/html"]);
}

function respond(request) {
  const target = MARKDOWN[request.nextUrl.pathname];
  if (target && (request.method === "GET" || request.method === "HEAD") && prefersMarkdown(request.headers.get("accept") || "")) {
    const res = NextResponse.rewrite(new URL(target, request.url));
    res.headers.set("Vary", "Accept");
    return res;
  }
  return NextResponse.next();
}

export function proxy(request, event) {
  if (request.method === "OPTIONS") return NextResponse.next();
  const surface = surfaceOf(request.nextUrl.pathname);
  if (!surface) return respond(request);
  const bot = classifyAgent(request.headers.get("user-agent"));
  if (bot === "human" && surface === "html") return respond(request);
  event.waitUntil(record(request, bot, surface).catch(() => {}));
  return respond(request);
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

// Everything but Next's assets, the site icons, the screenshots, the home page
// film and the site's own API (the agent API under /api/v1 is matched
// separately). Covers / and /agents.
export const config = {
  matcher: ["/((?!_next/|shots/|film/|api/|favicon\\.ico|icon\\.svg$|apple-icon\\.png$).*)", "/api/v1/:path*"],
};
