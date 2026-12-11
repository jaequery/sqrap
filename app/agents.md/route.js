import { agentsMarkdown } from "../../lib/agents-guide";
import { publicOrigin } from "../../lib/auth";

export const dynamic = "force-dynamic";

// /agents.md: the /agents setup guide as markdown. proxy.js also rewrites
// /agents here for Accept: text/markdown, hence Vary.
export function GET(request) {
  return new Response(agentsMarkdown(publicOrigin(request)), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=3600", Vary: "Accept" },
  });
}
