import { agentText } from "../../lib/agent-api";
import { fullCatalogMarkdown } from "../../lib/agent-catalog";
import { llmsText } from "../../lib/llms";

export const dynamic = "force-dynamic";
// Walks every catalog page.
export const maxDuration = 60;

// /llms-full.txt: /llms.txt followed by the whole /designs.md catalog, so an
// agent with an API key can take everything in one fetch.
export function GET(request) {
  return agentText(request, "llms-full.txt", "text/plain; charset=utf-8", async (o) => `${llmsText(o)}\n---\n\n${await fullCatalogMarkdown(o)}`);
}
