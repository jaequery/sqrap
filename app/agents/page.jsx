import { AGENT_CLAIM, CLAIM } from "../../lib/claim";
import { ASK, CLAUDE, CURL, CURSOR, MCP, SKILL, SNIPPET, VSCODE } from "../../lib/agents-guide";
import CodeBlock from "./CodeBlock";
import Mark from "../Mark";

export const metadata = {
  title: "Use Sqrap with your agent — Sqrap",
  description: `${CLAIM} ${AGENT_CLAIM} Create an account, copy one prompt, and connect Claude Code, Cursor or VS Code to Sqrap's MCP server.`,
  // This guide as markdown (proxy.js also answers /agents with it for
  // Accept: text/markdown), and llms.txt as in app/layout.jsx.
  alternates: { types: { "text/markdown": "/agents.md", "text/plain": "/llms.txt" } },
};

// How to point an AI coding agent at Sqrap: the MCP server, the skill, the
// REST API and the terms. Linked from About and the API keys dialog.
export default function Agents() {
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/#/apps" aria-label="Sqrap home">
          <Mark />
          <span className="wordmark" aria-hidden="true">Sqrap</span>
        </a>
      </header>

      <main className="main">
        <a className="back" href="/#/apps">← All sites</a>
        <article className="doc">
          <h1>Use Sqrap with your agent</h1>
          <p className="doc-lede">{AGENT_CLAIM} Every design is labeled with its industry, visual style, theme, palette, pages, sections and a design score, so your agent can compare it with your project and pick the best fit on its own.</p>
          <p>Give Claude Code, Cursor or VS Code real websites to look at before they build a landing, pricing or signup page. Sqrap's MCP server finds whole pages and single sections (hero, pricing table, footer…) with their palettes, themes and screenshots, and always names the site they came from.</p>

          <h2>Connect your agent</h2>
          <p>Reading Sqrap's designs takes an account and its API key. Sign up with your email or Google, copy one prompt, and paste it into Claude Code, Cursor or any agent. It sets itself up.</p>
          <p className="connect-cta"><a className="connect-btn" href="/#/connect">Connect your agent</a></p>
          <p>Then ask for a design in your own words:</p>
          <CodeBlock label="Prompt">{ASK}</CodeBlock>

          <h2>Set it up by hand</h2>
          <p>The MCP server lives at <code>{MCP}</code> (Streamable HTTP) and takes your key as <code>Authorization: Bearer &lt;key&gt;</code>. Create and revoke keys under <a href="/#/keys">API keys</a>. Keep a key private; each has a daily call limit. Replace <code>YOUR_SQRAP_KEY</code> below with yours.</p>
          <h3>Claude Code</h3>
          <CodeBlock label="Terminal">{CLAUDE}</CodeBlock>
          <h3>Cursor</h3>
          <p>In <code>~/.cursor/mcp.json</code>, or <code>.cursor/mcp.json</code> in a project:</p>
          <CodeBlock label="mcp.json">{CURSOR}</CodeBlock>
          <h3>VS Code</h3>
          <p>In <code>.vscode/mcp.json</code>. VS Code asks for the key the first time and stores it for you:</p>
          <CodeBlock label=".vscode/mcp.json">{VSCODE}</CodeBlock>

          <h2>Add it to your agent's instructions</h2>
          <p>Paste this into your project's <code>AGENTS.md</code> or <code>CLAUDE.md</code> so your agent reaches for a real reference before it designs anything:</p>
          <CodeBlock label="AGENTS.md / CLAUDE.md">{SNIPPET}</CodeBlock>

          <h2>Ask for references</h2>
          <p>The server has seven tools and a <b>pick_design</b> prompt. Start with <b>find_designs</b>: your agent describes the project in its own words (what it is, who it is for, its brand and feel, and what it is building now) and gets real pages, sections or sites ranked by how well they match, with a match score and the filters the brief implies. Then <b>design_brief</b> (five to eight references for the page you are building, with their palettes, section order and the judge's scores), <b>search_screens</b> (whole pages, filtered by page pattern, industry, color, theme, style such as minimal or editorial, and more), <b>search_sections</b> (single sections by type), <b>get_site</b> (one site's pages, each with its sections in order), <b>find_similar</b> (more designs that look like a result, or like a screenshot you send) and <b>list_filters</b> (every filter value). Results carry image URLs; set <code>include_images</code> to get up to four small images inline. Every result also links its full-page and large images, and each <b>find_designs</b> result has one line (site name, page URL, full-page image URL) your agent can pass on word for word. Try “Use Sqrap to find the best designs for this project, then build our pricing page in that spirit”.</p>
          <p>For Claude Code there is also a <a href="https://github.com/jaequery/sqrap/blob/main/skills/sqrap/SKILL.md">Sqrap skill</a> that tells the agent when to reach for Sqrap. Install it for all your projects with:</p>
          <CodeBlock label="Terminal">{SKILL}</CodeBlock>

          <p>If your client reports that the server needs authentication or that OAuth failed, the key in the <code>Authorization</code> header is missing, wrong or revoked: Sqrap uses API keys, not OAuth. Get a new prompt with <a href="/#/connect">Connect your agent</a>. Clients that discover servers by domain read <a href="/.well-known/mcp.json">/.well-known/mcp.json</a>.</p>

          <h2>Prefer plain HTTP?</h2>
          <p>The same data is in the REST API, described by its <a href="/api/v1/openapi.json">OpenAPI spec</a>, and as markdown: <code>/designs.md</code> is the catalog, with filters by industry, style, theme, page and color, <code>/designs/&lt;domain&gt;.md</code> is one design, and <code>/llms-full.txt</code> is everything in one fetch. All of them take the same key.</p>
          <CodeBlock label="Terminal">{CURL}</CodeBlock>

          <h2>Credit the source</h2>
          <p>Every screenshot comes from a real website that owns its design, name and logo. When your agent shows or describes one, it should name the site and link to it, and the images may not be used to train models. Read the <a href="/terms">terms for agents and API use</a>.</p>
        </article>
      </main>
    </>
  );
}
