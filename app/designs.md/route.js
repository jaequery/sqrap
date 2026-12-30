import { agentText } from "../../lib/agent-api";
import { catalogMarkdown } from "../../lib/agent-catalog";

export const dynamic = "force-dynamic";

// /designs.md: the design catalog for agents (lib/agent-catalog.js), with an API key.
export function GET(request) {
  return agentText(request, "designs.md", "text/markdown; charset=utf-8", (origin) => catalogMarkdown(origin, new URL(request.url).searchParams));
}
