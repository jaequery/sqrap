import { NextResponse } from "next/server";

// Content negotiation for agents: `/` and `/agents` answer in markdown when the
// request's Accept header prefers text/markdown over text/html (an explicit
// `text/markdown` with a q at least that of `text/html`; browsers list text/html
// and never text/markdown, so they keep the HTML page). Same facts, only in
// markdown: `/` gets the /llms.txt text (app/index.md), `/agents` its guide
// (app/agents.md). The markdown answers carry `Vary: Accept`; the choice
// is made here, per request, ahead of any cached page.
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

export function proxy(request) {
  const target = MARKDOWN[request.nextUrl.pathname];
  if (target && prefersMarkdown(request.headers.get("accept") || "")) {
    const res = NextResponse.rewrite(new URL(target, request.url));
    res.headers.set("Vary", "Accept");
    return res;
  }
  // Next sets Vary itself on its HTML pages and drops one added here.
  return NextResponse.next();
}

export const config = { matcher: ["/", "/agents"] };
