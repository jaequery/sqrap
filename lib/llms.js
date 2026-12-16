// The llms.txt text (https://llmstxt.org): what Sqrap is and how an agent reads
// it. Served at /llms.txt, at the top of /llms-full.txt, and as the markdown
// answer for / (proxy.js, Accept: text/markdown).
import { AGENT_CLAIM, FREE_CLAIM, FREE_DETAIL, REPO_URL } from "./claim.js";

export const llmsText = (o) => `# Sqrap

> ${FREE_CLAIM} ${FREE_DETAIL} It is a design-inspiration library of real, well-designed websites, captured page by page (home, pricing, sign up, …) and section by section (hero, pricing table, FAQ, footer, …), with palettes, light/dark themes, visual styles (minimal, editorial, brutalist, …) and screenshots. Every item names and links the site it came from.

${AGENT_CLAIM} Browse it at ${o}/. The code is MIT licensed: ${REPO_URL}. Agents read the whole catalog as markdown with no API key, and the MCP server's search tools work without a key too (a small daily limit per address); a free key (create one at ${o}/#/keys) raises the limit and unlocks the REST API and the rest of the tools.

## Pick a design for a project (no key)

- [Design catalog](${o}/designs.md): every design labeled with industry, style, theme, palette, captured pages and a design score, plus a guide to matching a project brief to a design. Filter with query parameters, e.g. ${o}/designs.md?industry=SaaS&style=minimal&theme=dark&pattern=Pricing
- [Everything in one fetch](${o}/llms-full.txt): this file followed by every design in the catalog
- One design: ${o}/designs/<domain>.md (e.g. ${o}/designs/stripe.com.md): each captured page's theme, palette, design tokens and layout (one line per section, top to bottom, with its image), the design judge's scores and thumbnails
- [All sites as HTML](${o}/sites): one page per site (${o}/sites/<domain>), per industry (${o}/industries/<slug>, e.g. ${o}/industries/saas) and per page or section pattern (${o}/patterns/<slug>, e.g. ${o}/patterns/pricing-page, ${o}/patterns/hero-section)

## MCP server and API

For community-app briefs, use industry=Community%20%26%20Social and pattern=Feed (member posts/links), Post (a member thread, not an editorial Article), Profile, Submit or Leaderboard. Section types include Feed list (with vote/rank controls) and Comments. Start at ${o}/designs.md?industry=Community%20%26%20Social&pattern=Feed; zero counts mean no captured references yet.

Start with one call: send your project's context (what it is, who it is for, its brand and feel, and what you are building now) as a free-text brief to the MCP tool find_designs or POST ${o}/api/v1/match ({"brief": "…"}). It returns the best-matching real pages, sections or sites, ranked by meaning, with the filters the brief implies.

- [Use Sqrap with your agent](${o}/agents): setup for Claude Code, Cursor and VS Code, and a Claude Code skill
- [MCP server](${o}/mcp): Streamable HTTP; keyless for find_designs, search_screens, search_sections, get_site and list_filters, or with \`Authorization: Bearer <key>\` for more calls plus design_brief and find_similar; prompt pick_design
- [MCP server card](${o}/.well-known/mcp.json): name, endpoint, transport, optional auth, tools
- [OpenAPI spec](${o}/api/v1/openapi.json): the REST API at ${o}/api/v1
- [Terms for agents and API use](${o}/terms): credit the source site, do not train on the images, keys can be revoked
`;
