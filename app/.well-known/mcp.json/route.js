import { publicOrigin } from "../../../lib/auth";
import { ANON_BRIEF_MAX, ANON_TOOLS, INSTRUCTIONS, SERVER_INFO, registerTools } from "../../../lib/agent-mcp";
import serverJson from "../../../server.json" with { type: "json" };

export const dynamic = "force-dynamic";

// The tools and prompts registerTools() declares, read by registering them on a
// stand-in server: { tools: [{ name, title, description }], prompts: [...] }.
function declared() {
  const tools = [];
  const prompts = [];
  registerTools({
    registerTool: (name, { title, description, annotations }) => tools.push({ name, title, description, keyless: ANON_TOOLS.includes(name), annotations }),
    registerPrompt: (name, { title, description }) => prompts.push({ name, title, description, arguments: [{ name: "brief", required: true }] }),
  });
  return { tools, prompts };
}

// /.well-known/mcp.json: the MCP server card, for clients and crawlers that
// discover servers by domain. Name, description and version come from
// server.json (the MCP Registry entry), so the two never drift.
export function GET(request) {
  const o = publicOrigin(request);
  const { tools, prompts } = declared();
  const card = {
    name: serverJson.name,
    title: serverJson.title,
    description: serverJson.description,
    version: serverJson.version,
    serverInfo: SERVER_INFO,
    websiteUrl: `${o}/agents`,
    documentationUrl: `${o}/agents`,
    repository: serverJson.repository,
    endpoint: `${o}/mcp`,
    transport: { type: "streamable-http", url: `${o}/mcp` },
    remotes: [{ type: "streamable-http", url: `${o}/mcp` }],
    capabilities: { tools: {}, prompts: {} },
    authentication: {
      required: false,
      schemes: ["bearer"],
      description: `Optional. Without a key, ${ANON_TOOLS.join(", ")} work with a small daily limit per address (find_designs: brief at most ${ANON_BRIEF_MAX} characters, no image). A free API key from ${o}/#/keys, sent as "Authorization: Bearer <key>", raises the limit and unlocks every tool.`,
      keyUrl: `${o}/#/keys`,
    },
    instructions: INSTRUCTIONS,
    tools,
    prompts,
    terms: `${o}/terms`,
  };
  return Response.json(card, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600", "Access-Control-Allow-Origin": "*" },
  });
}
