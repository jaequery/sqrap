import { publicOrigin } from "../../lib/auth";
import { llmsText } from "../../lib/llms";

export const dynamic = "force-dynamic";

// /llms.txt (https://llmstxt.org): what Sqrap is and how an agent reads it.
export function GET(request) {
  return new Response(llmsText(publicOrigin(request)), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
