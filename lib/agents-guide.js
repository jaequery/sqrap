// The /agents setup guide's snippets and its markdown version. The HTML page
// (app/agents/page.jsx) and the markdown (/agents.md, and /agents for
// Accept: text/markdown through proxy.js) carry the same facts.
import { AGENT_CLAIM, FREE_CLAIM } from "./claim.js";

export const SITE = (process.env.SQRAP_PUBLIC_URL || "https://sqrap.com").replace(/\/$/, "");
export const MCP = `${SITE}/mcp`;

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

## For more, connect the MCP server

With a free API key your agent can send its project's context in one call and get the best-matching real pages back, plus full-page image tiles, sections by type, "more like this" by look and a one-call design brief.

## 1. Create an API key

Sign in and open API keys (${o}/#/keys) to create one. The MCP server and the API both take it as \`Authorization: Bearer <key>\`. Keep it private; each key has a daily call limit.

## 2. Add the MCP server

The server lives at \`${MCP}\` (Streamable HTTP). Replace \`YOUR_SQRAP_KEY\` with your key.

### Claude Code

${code("sh", CLAUDE)}

### Cursor

In \`~/.cursor/mcp.json\`, or \`.cursor/mcp.json\` in a project:

${code("json", CURSOR)}

### VS Code

In \`.vscode/mcp.json\`. VS Code asks for the key the first time and stores it for you:

${code("json", VSCODE)}

## 3. Ask for references

The server has seven tools. Start with **find_designs**: your agent describes the project in its own words (what it is, who it is for, its brand and feel, and what it is building now) and gets real pages, sections or sites ranked by how well they match, with a match score and the filters the brief implies. Then **design_brief** (five to eight references for the page you are building, with their palettes, section order and the judge's scores), **search_screens** (whole pages, filtered by page pattern, industry, color, theme, style such as minimal or editorial, and more), **search_sections** (single sections by type), **get_site** (one site's pages, each with its sections in order), **find_similar** (more designs that look like a result, or like a screenshot you send) and **list_filters** (every filter value). Results carry image URLs; set \`include_images\` to get up to four small images inline. Try "Use Sqrap to find the best designs for this project, then build our pricing page in that spirit".

For Claude Code there is also a [Sqrap skill](https://github.com/jaequery/sqrap/blob/main/skills/sqrap/SKILL.md) that tells the agent when to reach for Sqrap. Install it for all your projects with:

${code("sh", SKILL)}

If your client reports that the server needs authentication or that OAuth failed, the \`Authorization\` header is missing or the key is wrong or revoked: Sqrap uses API keys, not OAuth.

## Prefer plain HTTP?

The same data is in the REST API, described by its [OpenAPI spec](${o}/api/v1/openapi.json).

${code("sh", CURL)}

## Credit the source

Every screenshot comes from a real website that owns its design, name and logo. When your agent shows or describes one, it should name the site and link to it, and the images may not be used to train models. Read the [terms for agents and API use](${o}/terms).
`;
