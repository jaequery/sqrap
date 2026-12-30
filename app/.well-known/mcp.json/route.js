import { publicOrigin } from "../../../lib/auth";
import { INSTRUCTIONS, SERVER_INFO, registerTools } from "../../../lib/agent-mcp";
import serverJson from "../../../server.json" with { type: "json" };

export const dynamic = "force-dynamic";

// The tools and prompts registerTools() declares, read by registering them on a
// stand-in server: { tools: [{ name, title, description }], prompts: [...] }.
function declared() {
  const tools = [];
  const prompts = [];
  registerTools({
    registerTool: (name, { title, description, annotations }) => tools.push({ name, title, description, annotations }),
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
      required: true,
      schemes: ["bearer"],
      description: `An account's API key, sent as "Authorization: Bearer <key>". Create an account at ${o}/#/connect and copy the prompt.`,
      keyUrl: `${o}/#/connect`,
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
