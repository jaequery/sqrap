// The /agents setup guide's snippets and its markdown version. The HTML page
// (app/agents/page.jsx) and the markdown (/agents.md, and /agents for
// Accept: text/markdown through proxy.js) carry the same facts.
import { AGENT_CLAIM, CLAIM } from "./claim.js";

// The www host, not the bare domain: that one redirects here, and a client that
// follows a redirect to another host drops the Authorization header.
export const SITE = (process.env.SQRAP_PUBLIC_URL || "https://www.sqrap.com").replace(/\/$/, "");
export const MCP = `${SITE}/mcp`;

// For a project's AGENTS.md or CLAUDE.md.
export const SNIPPET = `## Design references
For UI and frontend design work, find a real reference first:
call find_designs on the sqrap MCP server (${MCP})
with a short brief of the project, and credit the source site.`;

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

export const ASK = `Use Sqrap to pick the design that best fits my project:
a meditation app for busy parents, calm and friendly, light theme.
Explain why, and link the site it comes from.`;

export const CURL = `curl -H "Authorization: Bearer YOUR_SQRAP_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"brief": "Pricing page for a dev-tools startup, dark and dense"}' \\
  "${SITE}/api/v1/match"

curl -H "Authorization: Bearer YOUR_SQRAP_KEY" \\
  "${SITE}/api/v1/sections?type=Pricing%20table&limit=5"

curl -H "Authorization: Bearer YOUR_SQRAP_KEY" \\
  "${SITE}/designs.md?industry=SaaS&theme=dark"`;

const code = (lang, text) => `\`\`\`${lang}\n${text}\n\`\`\``;

// The guide as markdown, with absolute links from origin `o`.
export const agentsMarkdown = (o) => `# Use Sqrap with your agent

> ${CLAIM} ${AGENT_CLAIM}

Every design is labeled with its industry, visual style, theme, palette, pages, sections and a design score, so your agent can compare it with your project and pick the best fit on its own.

Give Claude Code, Cursor or VS Code real websites to look at before they build a landing, pricing or signup page. Sqrap's MCP server finds whole pages and single sections (hero, pricing table, footer…) with their palettes, themes and screenshots, and always names the site they came from.

## Connect your agent

Reading Sqrap's designs takes an account and its API key. People browse ${o} without one.

1. Open ${o}/#/connect and sign up with your email or Google.
2. Press **Copy prompt**. It makes a key and puts it in the prompt.
3. Paste the prompt into Claude Code, Cursor or any agent. It sets itself up.

Then ask for a design in your own words:

${code("text", ASK)}

## Set it up by hand

The MCP server lives at \`${MCP}\` (Streamable HTTP) and takes your key as \`Authorization: Bearer <key>\`. Create and revoke keys at ${o}/#/keys. Keep a key private; each has a daily call limit. Replace \`YOUR_SQRAP_KEY\` below with yours. The server card is at ${o}/.well-known/mcp.json.

### Claude Code

${code("sh", CLAUDE)}

### Cursor

In \`~/.cursor/mcp.json\`, or \`.cursor/mcp.json\` in a project:

${code("json", CURSOR)}

### VS Code

In \`.vscode/mcp.json\`. VS Code asks for the key the first time and stores it for you:

${code("json", VSCODE)}

## Add it to your agent's instructions

Paste this into your project's \`AGENTS.md\` or \`CLAUDE.md\` so your agent reaches for a real reference before it designs anything:

${code("markdown", SNIPPET)}

## Ask for references

The server has seven tools and a **pick_design** prompt. Start with **find_designs**: your agent describes the project in its own words (what it is, who it is for, its brand and feel, and what it is building now) and gets real pages, sections or sites ranked by how well they match, with a match score and the filters the brief implies. Then **design_brief** (five to eight references for the page you are building, with their palettes, section order and the judge's scores), **search_screens** (whole pages, filtered by page pattern, industry, color, theme, style such as minimal or editorial, and more), **search_sections** (single sections by type), **get_site** (one site's pages, each with its sections in order), **find_similar** (more designs that look like a result, or like a screenshot you send) and **list_filters** (every filter value). Results carry image URLs; set \`include_images\` to get up to four small images inline. Every result also links its full-page and large images, and each **find_designs** result has one line (site name, page URL, full-page image URL) your agent can pass on word for word. Try "Use Sqrap to find the best designs for this project, then build our pricing page in that spirit".

For Claude Code there is also a [Sqrap skill](https://github.com/jaequery/sqrap/blob/main/skills/sqrap/SKILL.md) that tells the agent when to reach for Sqrap. Install it for all your projects with:

${code("sh", SKILL)}

If your client reports that the server needs authentication or that OAuth failed, the key in the \`Authorization\` header is missing, wrong or revoked: Sqrap uses API keys, not OAuth. Get a new prompt at ${o}/#/connect.

## Prefer plain HTTP?

The same data is in the REST API, described by its [OpenAPI spec](${o}/api/v1/openapi.json), and as markdown: ${o}/designs.md is the catalog, with filters by industry, style, theme, page and color, ${o}/designs/<domain>.md is one design, and ${o}/llms-full.txt is everything in one fetch. All of them take the same key.

${code("sh", CURL)}

## Credit the source

Every screenshot comes from a real website that owns its design, name and logo. When your agent shows or describes one, it should name the site and link to it, and the images may not be used to train models. Read the [terms for agents and API use](${o}/terms).
`;
