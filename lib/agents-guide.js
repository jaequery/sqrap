// The /agents setup guide's snippets and its markdown version. The HTML page
// (app/agents/page.jsx) and the markdown (/agents.md, and /agents for
// Accept: text/markdown through proxy.js) carry the same facts.
import { AGENT_CLAIM, FREE_CLAIM } from "./claim.js";

export const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");
export const MCP = `${SITE}/mcp`;

// One-click installs of the keyless server: Cursor takes the server config as
// base64, VS Code as URL-encoded JSON with its name.
export const CURSOR_INSTALL = `cursor://anysphere.cursor-deeplink/mcp/install?name=sqrap&config=${Buffer.from(JSON.stringify({ url: MCP })).toString("base64")}`;
export const VSCODE_INSTALL = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "sqrap", type: "http", url: MCP }))}`;

export const CLAUDE_FREE = `claude mcp add --transport http sqrap ${MCP}`;

// For a project's AGENTS.md or CLAUDE.md.
export const SNIPPET = `## Design references
For UI and frontend design work, find a real reference first:
read ${SITE}/designs.md (free, no key) or use the sqrap MCP
server (${MCP}, works without a key), and credit the source site.`;

export const CLAUDE = `claude mcp add --transport http sqrap ${MCP} \\
  --header "Authorization: Bearer YOUR_SQRAP_KEY"`;

export const CURSOR = JSON.stringify({
  mcpServers: { sqrap: { url: MCP, headers: { Authorization: "Bearer YOUR_SQRAP_KEY" } } },
}, null, 2);

export const VSCODE = JSON.stringify({
  inputs: [{ type: "promptString", id: "sqrap-key", description: "Sqrap API key", password: true }],
  servers: { sqrap: { type: "http", url: MCP, headers: { Authorization: "Bearer ${input:sqrap-key}" } } },
}, null, 2);

export const SKILL = `mkdir -p ~/.claude/skills/sqrap && \\
curl -fsSL -o ~/.claude/skills/sqrap/SKILL.md \\
  https://raw.githubusercontent.com/jaequery/sqrap/main/skills/sqrap/SKILL.md`;

export const ASK = `Read ${SITE}/designs.md and pick the design that best fits my project:
a meditation app for busy parents, calm and friendly, light theme.
Explain why, and link the site it comes from.`;

export const CURL = `curl -H "Authorization: Bearer YOUR_SQRAP_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"brief": "Pricing page for a dev-tools startup, dark and dense"}' \\
  "${SITE}/api/v1/match"

curl -H "Authorization: Bearer YOUR_SQRAP_KEY" \\
  "${SITE}/api/v1/sections?type=Pricing%20table&limit=5"`;

const code = (lang, text) => `\`\`\`${lang}\n${text}\n\`\`\``;

// The guide as markdown, with absolute links from origin `o`.
export const agentsMarkdown = (o) => `# Use Sqrap with your agent

> ${FREE_CLAIM} ${AGENT_CLAIM}

Every design is labeled with its industry, visual style, theme, palette, pages, sections and a design score, so your agent can compare it with your project and pick the best fit on its own.

Give Claude Code, Cursor or VS Code real websites to look at before they build a landing, pricing or signup page. Sqrap's MCP server finds whole pages and single sections (hero, pricing table, footer…) with their palettes, themes and screenshots, and always names the site they came from.

## No setup: point your agent at Sqrap

Any agent that can fetch a URL can read Sqrap, with no key and no JavaScript. [${o}/designs.md](${o}/designs.md) is the whole catalog as markdown, with filters by industry, style, theme, page and color, and a short guide to matching a brief to a design. Each design has its own page, such as ${o}/designs/linear.app.md, with every captured page's palette and sections top to bottom. [${o}/llms.txt](${o}/llms.txt) points to all of it, and [${o}/llms-full.txt](${o}/llms-full.txt) has everything in one fetch. Ask your agent:

${code("text", ASK)}

## Add it to your agent's instructions

Paste this into your project's \`AGENTS.md\` or \`CLAUDE.md\` so your agent reaches for a real reference before it designs anything:

${code("markdown", SNIPPET)}

## Connect the MCP server, no key needed

The server lives at \`${MCP}\` (Streamable HTTP). Without a key your agent can already call **find_designs**, **search_screens**, **search_sections**, **get_site** and **list_filters**, with a small daily limit per address. Install it in one click: [Add to Cursor](${CURSOR_INSTALL}) · [Add to VS Code](${VSCODE_INSTALL}). The server card is at ${o}/.well-known/mcp.json.

### Claude Code

${code("sh", CLAUDE_FREE)}

## For more, add a free API key

A free key raises the daily limit and unlocks **design_brief**, **find_similar** (including "more like this" for a screenshot you send), longer briefs and the REST API. Sign in and open API keys (${o}/#/keys) to create one. The MCP server and the API both take it as \`Authorization: Bearer <key>\`. Keep it private; each key has a daily call limit. Replace \`YOUR_SQRAP_KEY\` below with your key.

### Claude Code

${code("sh", CLAUDE)}

### Cursor

In \`~/.cursor/mcp.json\`, or \`.cursor/mcp.json\` in a project:

${code("json", CURSOR)}

### VS Code

In \`.vscode/mcp.json\`. VS Code asks for the key the first time and stores it for you:

${code("json", VSCODE)}

## Ask for references

The server has seven tools and a **pick_design** prompt. Start with **find_designs**: your agent describes the project in its own words (what it is, who it is for, its brand and feel, and what it is building now) and gets real pages, sections or sites ranked by how well they match, with a match score and the filters the brief implies. Then **design_brief** (five to eight references for the page you are building, with their palettes, section order and the judge's scores), **search_screens** (whole pages, filtered by page pattern, industry, color, theme, style such as minimal or editorial, and more), **search_sections** (single sections by type), **get_site** (one site's pages, each with its sections in order), **find_similar** (more designs that look like a result, or like a screenshot you send) and **list_filters** (every filter value). Results carry image URLs; set \`include_images\` to get up to four small images inline. With a key, every result also links its full-page and large images, and each **find_designs** result has one line (site name, page URL, full-page image URL) your agent can pass on word for word. Try "Use Sqrap to find the best designs for this project, then build our pricing page in that spirit".

For Claude Code there is also a [Sqrap skill](https://github.com/jaequery/sqrap/blob/main/skills/sqrap/SKILL.md) that tells the agent when to reach for Sqrap. Install it for all your projects with:

${code("sh", SKILL)}

If your client reports that the server needs authentication or that OAuth failed, the key in the \`Authorization\` header is wrong or revoked: Sqrap uses API keys, not OAuth. Remove the header to use the server without a key.

## Prefer plain HTTP?

The same data is in the REST API, described by its [OpenAPI spec](${o}/api/v1/openapi.json).

${code("sh", CURL)}

## Credit the source

Every screenshot comes from a real website that owns its design, name and logo. When your agent shows or describes one, it should name the site and link to it, and the images may not be used to train models. Read the [terms for agents and API use](${o}/terms).
`;
