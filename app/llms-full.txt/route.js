import { fullCatalogMarkdown } from "../../lib/agent-catalog";
import { publicOrigin } from "../../lib/auth";
import { llmsText } from "../../lib/llms";

export const dynamic = "force-dynamic";
// Walks every catalog page; an hour on the CDN keeps that off most requests.
export const maxDuration = 60;

const HEADERS = { "Content-Type": "text/plain; charset=utf-8" };

// /llms-full.txt: /llms.txt followed by the whole /designs.md catalog, so an
// agent can take everything in one fetch.
export async function GET(request) {
  const o = publicOrigin(request);
  try {
    const text = `${llmsText(o)}\n---\n\n${await fullCatalogMarkdown(o)}`;
    return new Response(text, { headers: { ...HEADERS, "Cache-Control": "public, max-age=300, s-maxage=3600" } });
  } catch (err) {
    console.error(err);
    return new Response(`${llmsText(o)}\n---\n\nThe catalog could not be read. Try ${o}/designs.md later.\n`, {
      status: 500, headers: { ...HEADERS, "Cache-Control": "no-store" },
    });
  }
}
