import { publicOrigin } from "../../lib/auth";

// /robots.txt: everything public is open to every crawler, AI ones included.
// The AI crawlers get their own group so they read an explicit welcome (a bot
// that matches a named group ignores `*`, so each group repeats the disallows).
// A route rather than app/robots.js so the file can carry comment lines.
export const dynamic = "force-dynamic";

// AI training, search and user-fetch agents (OpenAI, Anthropic, Perplexity,
// Google, Apple, Common Crawl, ByteDance, Meta).
const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User",
  "ClaudeBot", "Claude-User", "Claude-SearchBot",
  "PerplexityBot", "Perplexity-User",
  "Google-Extended", "Applebot-Extended", "CCBot", "Bytespider", "meta-externalagent",
];

// Signed-in, admin and write-only surfaces, and /api/related (it embeds each
// query on the server CPU). The rest of the public browse API, /api/v1
// (keyed, with its OpenAPI spec), /mcp and the markdown catalog stay open.
const PRIVATE = [
  "/admin", "/api/admin", "/api/auth", "/api/account", "/api/likes", "/api/boards",
  "/api/operator", "/api/cron", "/api/clicks", "/api/removal", "/api/related",
];

export function GET(request) {
  const o = publicOrigin(request);
  const group = (agents) => [...agents.map((a) => `User-agent: ${a}`), "Allow: /", ...PRIVATE.map((p) => `Disallow: ${p}`)].join("\n");
  const text = `# Sqrap: a free, open-source design-inspiration library of real websites.
# Agents and LLMs: start at ${o}/llms.txt (everything in one fetch: ${o}/llms-full.txt).
# The design catalog is markdown at ${o}/designs.md, no API key needed.

${group(["*"])}

# AI crawlers and agents are welcome.
${group(AI_BOTS)}

Sitemap: ${o}/sitemap.xml
`;
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=3600" },
  });
}
