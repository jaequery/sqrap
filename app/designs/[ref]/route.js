import { agentText } from "../../../lib/agent-api";
import { designMarkdown } from "../../../lib/agent-catalog";

export const dynamic = "force-dynamic";

// /designs/<site id or domain>.md: one design for agents (lib/agent-catalog.js), with an API key.
export async function GET(request, { params }) {
  const { ref } = await params;
  return agentText(request, "designs/*.md", "text/markdown; charset=utf-8", (origin) => designMarkdown(origin, ref.replace(/\.md$/i, "")), {
    notFound: (origin) => `No public design matches. The catalog is at ${origin}/designs.md`,
  });
}
