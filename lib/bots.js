// Bot and agent analytics: which AI crawlers, AI assistants and coding agents
// reach Sqrap, and on which surface. Server only. proxy.js classifies each
// request (classifyAgent, surfaceOf) and records it (recordBotHit) after the
// response is under way; the admin Bots view (#/bots, app/api/admin/bots)
// reads the last 30 days (botStats).
//
// Counters live in Redis like lib/agent-quota.js's (no per-request Postgres
// writes), one hash per UTC day that expires on its own:
//   sqrap:bots:<YYYY-MM-DD>  hit|<bot>|<surface> → requests
//                            mcp|keyed, mcp|anon → POST /mcp with/without a bearer key
//                            client|<mcp client> → MCP initialize calls by clientInfo.name
// Every field is a label from the lists below, never a raw user agent, client
// name or IP, so nothing identifying is stored and the hash stays small.
import { redis, redisConfig } from "./redis.js";

const DAY_S = 86400;
const TTL_S = 40 * DAY_S;
export const BOT_DAYS = 30;

// Known bots and agents: [id, label, kind, user-agent pattern]. First match
// wins, so the specific tokens come before the generic ones. kind: "crawler"
// (indexes or trains), "assistant" (fetches on a user's behalf) or "agent"
// (an HTTP library or CLI, usually a coding agent or script).
export const BOTS = [
  ["gptbot", "GPTBot (OpenAI)", "crawler", /GPTBot/i],
  ["oai-searchbot", "OAI-SearchBot (OpenAI)", "crawler", /OAI-SearchBot/i],
  ["chatgpt-user", "ChatGPT-User (OpenAI)", "assistant", /ChatGPT-User/i],
  ["claude-user", "Claude-User (Anthropic)", "assistant", /Claude-User/i],
  ["claude-searchbot", "Claude-SearchBot (Anthropic)", "crawler", /Claude-SearchBot/i],
  ["claudebot", "ClaudeBot (Anthropic)", "crawler", /ClaudeBot|Claude-Web|anthropic-ai/i],
  ["perplexity-user", "Perplexity-User", "assistant", /Perplexity-User/i],
  ["perplexitybot", "PerplexityBot", "crawler", /PerplexityBot/i],
  ["google-extended", "Google-Extended", "crawler", /Google-Extended/i],
  ["googlebot", "Googlebot / GoogleOther", "crawler", /Googlebot|GoogleOther|Google-InspectionTool/i],
  ["bingbot", "Bingbot", "crawler", /bingbot/i],
  ["applebot", "Applebot", "crawler", /Applebot/i],
  ["ccbot", "CCBot (Common Crawl)", "crawler", /CCBot/i],
  ["bytespider", "Bytespider (ByteDance)", "crawler", /Bytespider/i],
  ["meta-externalagent", "meta-externalagent (Meta)", "crawler", /meta-external(agent|fetcher)/i],
  ["amazonbot", "Amazonbot", "crawler", /Amazonbot/i],
  ["duckassistbot", "DuckAssistBot", "assistant", /DuckAssistBot/i],
  ["mistralai-user", "MistralAI-User", "assistant", /MistralAI-User/i],
  ["curl", "curl", "agent", /^curl\//i],
  ["wget", "Wget", "agent", /^Wget\//i],
  ["python", "Python (requests, httpx, aiohttp, urllib)", "agent", /python-requests|python-httpx|aiohttp|Python-urllib|^python\//i],
  ["node", "Node (fetch, undici, axios, node-fetch)", "agent", /^node(-fetch)?(\/|$)|undici|axios\//i],
  ["go", "Go (net/http)", "agent", /Go-http-client/i],
];

// Unknown user agents: a browser is "human", anything else (empty, a bot we do
// not list, another library) is "other".
export const OTHER_BOTS = [["human", "Human (browser)", "human"], ["other", "Other / unknown", "other"]];
const GENERIC_BOT = /bot\b|crawl|spider|scrape|fetch|http|client|library|^$/i;

export function classifyAgent(ua) {
  const s = String(ua || "").slice(0, 512);
  for (const [id, , , re] of BOTS) if (re.test(s)) return id;
  return /^Mozilla\/5\.0 /.test(s) && !GENERIC_BOT.test(s) ? "human" : "other";
}

// MCP clients by the clientInfo.name they send on initialize: [id, pattern].
// Anything else counts as "other".
export const MCP_CLIENTS = [
  ["claude-code", /claude[\s_-]*code/i],
  ["claude-ai", /claude/i],
  ["chatgpt", /openai|chatgpt/i],
  ["codex", /codex/i],
  ["cursor", /cursor/i],
  ["vscode", /visual studio code|vscode|copilot/i],
  ["windsurf", /windsurf|codeium/i],
  ["cline", /cline/i],
  ["continue", /continue/i],
  ["zed", /zed/i],
  ["goose", /goose/i],
  ["gemini-cli", /gemini/i],
  ["mcp-inspector", /inspector/i],
];

export function mcpClientOf(name) {
  const s = String(name || "").slice(0, 200);
  return MCP_CLIENTS.find(([, re]) => re.test(s))?.[0] || "other";
}

// The surfaces we count, in display order. Anything else on the site that is
// not a file, an API call or the admin is an "HTML page".
export const SURFACES = [
  "/llms.txt", "/llms-full.txt", "/designs.md", "/designs/*.md", "/sitemap.xml", "/robots.txt",
  "/mcp", "/api/v1/*", "/.well-known/mcp.json", "/.well-known/*", "html",
];

export function surfaceOf(pathname) {
  const p = String(pathname || "/");
  if (["/llms.txt", "/llms-full.txt", "/designs.md", "/robots.txt", "/.well-known/mcp.json"].includes(p)) return p;
  if (p === "/mcp" || p.startsWith("/mcp/")) return "/mcp";
  if (/^\/sitemap[\w-]*\.xml$/.test(p)) return "/sitemap.xml";
  if (p.startsWith("/designs/")) return "/designs/*.md";
  if (p.startsWith("/api/v1/") || p === "/api/v1") return "/api/v1/*";
  if (p.startsWith("/.well-known/")) return "/.well-known/*";
  if (p.startsWith("/api/") || p.startsWith("/_next/") || p.startsWith("/shots/") || p === "/admin" || p.startsWith("/admin/")) return null;
  // Site pages end in their domain (/sites/stripe.com), not a file extension.
  if (p.startsWith("/sites/")) return "html";
  if (/\.[a-z0-9]{2,5}$/i.test(p)) return null; // a static file
  return "html";
}

const dayOf = (at) => at.toISOString().slice(0, 10);
const dayKey = (day) => `sqrap:bots:${day}`;

// In-memory stand-in without Redis: Map of day → Map of field → count.
const memory = (globalThis.__sqrapBotCounters ??= new Map());
let warned = false;

// Counts one request. `mcp` (POST /mcp only): { keyed, client } where client
// is an MCP_CLIENTS id on initialize. Never throws.
export async function recordBotHit({ bot, surface, mcp = null, at = new Date() }) {
  const fields = [`hit|${bot}|${surface}`];
  if (mcp) {
    fields.push(mcp.keyed ? "mcp|keyed" : "mcp|anon");
    if (mcp.client) fields.push(`client|${mcp.client}`);
  }
  const day = dayOf(at);
  if (!redisConfig()) {
    if (!warned) {
      warned = true;
      console.warn("bot analytics: no UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN; counting in memory (per instance)");
    }
    let m = memory.get(day);
    if (!m) memory.set(day, (m = new Map()));
    for (const f of fields) m.set(f, (m.get(f) || 0) + 1);
    for (const d of memory.keys()) if (d < dayOf(new Date(at - TTL_S * 1000))) memory.delete(d);
    return;
  }
  const key = dayKey(day);
  try {
    await redis([...fields.map((f) => ["HINCRBY", key, f, "1"]), ["EXPIRE", key, String(TTL_S)]]);
  } catch (err) {
    console.error(`bot analytics: ${err.message}`);
  }
}

// The last `days` UTC days (oldest first), aggregated for the admin:
// { days: [{ day, bots, humans, other }], byBot: [{ id, label, kind, total, surfaces: { surface: n } }],
//   surfaces: [surface with any hit], mcp: { keyed, anon }, clients: [{ id, calls }] }.
// byBot excludes nothing; days[].bots counts listed bots and agents only.
export async function botStats({ days = BOT_DAYS, at = new Date() } = {}) {
  const dayList = Array.from({ length: days }, (_, i) => dayOf(new Date(at - (days - 1 - i) * DAY_S * 1000)));
  let hashes;
  if (redisConfig()) {
    const flat = await redis(dayList.map((d) => ["HGETALL", dayKey(d)]));
    hashes = flat.map((f) => {
      const h = {};
      for (let i = 0; i + 1 < (f || []).length; i += 2) h[f[i]] = Number(f[i + 1]) || 0;
      return h;
    });
  } else {
    hashes = dayList.map((d) => Object.fromEntries(memory.get(d) || []));
  }

  const labels = new Map([...BOTS, ...OTHER_BOTS].map(([id, label, kind]) => [id, { label, kind }]));
  const bots = new Map();
  const seenSurfaces = new Set();
  const mcp = { keyed: 0, anon: 0 };
  const clients = new Map();
  const perDay = hashes.map((h, i) => {
    const row = { day: dayList[i], bots: 0, humans: 0, other: 0 };
    for (const [field, n] of Object.entries(h)) {
      const [type, a, b] = field.split("|");
      if (type === "hit" && labels.has(a) && SURFACES.includes(b)) {
        let bot = bots.get(a);
        if (!bot) bots.set(a, (bot = { id: a, ...labels.get(a), total: 0, surfaces: {} }));
        bot.total += n;
        bot.surfaces[b] = (bot.surfaces[b] || 0) + n;
        seenSurfaces.add(b);
        if (a === "human") row.humans += n;
        else if (a === "other") row.other += n;
        else row.bots += n;
      } else if (type === "mcp" && (a === "keyed" || a === "anon")) {
        mcp[a] += n;
      } else if (type === "client") {
        clients.set(a, (clients.get(a) || 0) + n);
      }
    }
    return row;
  });
  return {
    days: perDay,
    byBot: [...bots.values()].sort((x, y) => y.total - x.total),
    surfaces: SURFACES.filter((s) => seenSurfaces.has(s)),
    mcp,
    clients: [...clients].map(([id, calls]) => ({ id, calls })).sort((x, y) => y.calls - x.calls),
    backend: redisConfig() ? "redis" : "memory",
  };
}
