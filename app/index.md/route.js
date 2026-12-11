import { publicOrigin } from "../../lib/auth";
import { llmsText } from "../../lib/llms";

export const dynamic = "force-dynamic";

// /index.md: the home page for agents, the /llms.txt text as markdown. proxy.js
// rewrites / here for Accept: text/markdown, hence Vary.
export function GET(request) {
  return new Response(llmsText(publicOrigin(request)), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=3600", Vary: "Accept" },
  });
}
