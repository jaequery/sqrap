// Per-key daily quota and weekly usage counts for the agent API (app/api/v1)
// and the MCP server. Server only. Counters live in Redis (Upstash, from the
// Vercel Marketplace), reached over its REST API, so every instance shares
// them and no call writes to Postgres. Without Redis credentials (local dev)
// they fall back to this process's memory.
//
// Keys, all expiring on their own:
//   sqrap:quota:<keyId>:<YYYY-MM-DD>  calls by one key on one UTC day (chargeCall)
//   sqrap:usage:<week>:keys           set of key ids with a successful call that ISO week
//   sqrap:usage:<week>:calls          hash: endpoint or tool name → successful calls
// The cron route copies the usage of the running and the previous week into
// agent_usage_weekly (snapshotAgentUsage).
//   sqrap:anon:<ipHash>:<YYYY-MM-DD>  keyless MCP calls from one address on one UTC day (chargeAnon)
//   sqrap:anon:all:<YYYY-MM-DD>       keyless MCP calls from every address that day
import { createHash } from "node:crypto";
import { saveAgentUsage } from "./db.js";

const DAY_S = 86400;
const USAGE_TTL_S = 40 * DAY_S;
const DEFAULT_DAILY = 1000;

export function dailyQuota() {
  const n = Number.parseInt(process.env.SQRAP_API_DAILY_QUOTA ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DAILY;
}

// Keyless (anonymous) MCP calls: per caller address and across all of them, per
// UTC day. 0 turns the keyless tier off; an unset or invalid value is the default.
const envCount = (name, fallback) => {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
export const anonDailyQuota = () => envCount("SQRAP_ANON_DAILY_QUOTA", 50);
export const anonGlobalQuota = () => envCount("SQRAP_ANON_GLOBAL_DAILY_QUOTA", 5000);

// The quota identity of a caller address (from clientIp in lib/auth.js): an
// IPv4-mapped address counts as its IPv4 address and an IPv6 address as its /64,
// so one host cannot rotate through its own prefix. Hashed, so Redis never holds
// the address.
export function anonId(ip) {
  let a = String(ip || "unknown").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (mapped) a = mapped[1];
  else if (a.includes(":")) {
    const [head, tail = ""] = a.split("::");
    const h = head ? head.split(":") : [];
    const t = tail ? tail.split(":") : [];
    const groups = a.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
    a = `${groups.slice(0, 4).map((g) => (g || "0").replace(/^0+(?=.)/, "")).join(":")}::/64`;
  }
  return createHash("sha256").update(`sqrap-anon:${a}`).digest("hex").slice(0, 32);
}

// ISO 8601 week of a date, e.g. "2026-W43".
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const week = Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY_S / 1000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const quotaKey = (keyId, at) => `sqrap:quota:${keyId}:${at.toISOString().slice(0, 10)}`;
const usageKeys = (at) => [`sqrap:usage:${isoWeek(at)}:keys`, `sqrap:usage:${isoWeek(at)}:calls`];

/* ---------- Backends ---------- */

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

// Runs commands in one round trip; returns their results in order.
async function redis(commands) {
  const { url, token } = redisConfig();
  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(3000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis answered ${res.status}`);
  return (await res.json()).map((r) => {
    if (r.error) throw new Error(`Redis: ${r.error}`);
    return r.result;
  });
}


// The in-memory stand-in: Map of key → { value, expires }.
const memory = (globalThis.__sqrapAgentCounters ??= new Map());
let warned = false;
function mem(key, init) {
  const now = Date.now();
  let e = memory.get(key);
  if (!e || e.expires <= now) memory.set(key, (e = { value: init(), expires: now + USAGE_TTL_S * 1000 }));
  return e;
}

/* ---------- Public API ---------- */

// Seconds from `at` to the next UTC midnight, when daily quotas reset.
export const secondsToReset = (at = new Date()) =>
  Math.max(1, Math.ceil((Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + 1) - at) / 1000));

function warnMemory() {
  if (warned) return;
  warned = true;
  console.warn("agent quota: no UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN; counting in memory (per instance)");
}

// Counts `calls` calls (default 1; an uploaded-image search counts more) by
// API key `keyId` against its daily quota, before the call runs. Returns
// { ok, limit, remaining, retryAfter }; ok is false over the quota. A Redis
// failure lets the call through rather than taking the API down.
export async function chargeCall(keyId, { calls = 1, at = new Date() } = {}) {
  const limit = dailyQuota();
  const retryAfter = secondsToReset(at);
  const key = quotaKey(keyId, at);
  let n;
  if (redisConfig()) {
    try {
      [n] = await redis([["INCRBY", key, String(calls)], ["EXPIRE", key, String(2 * DAY_S)]]);
      // A refused multi-call request (an image search) gives its calls back,
      // so the cheaper calls left today stay usable.
      if (Number(n) > limit && calls > 1) await redis([["DECRBY", key, String(calls)]]);
    } catch (err) {
      console.error(`agent quota: ${err.message}; letting the call through`);
      return { ok: true, limit, remaining: limit, retryAfter };
    }
  } else {
    warnMemory();
    const e = mem(key, () => 0);
    n = e.value += calls;
    if (n > limit && calls > 1) e.value -= calls;
  }
  n = Number(n);
  return { ok: n <= limit, limit, remaining: Math.max(0, limit - n), retryAfter };
}

// Counts `calls` keyless MCP calls from caller address `ip` (clientIp) against
// the per-address and the global anonymous daily quotas. Unlike chargeCall it
// fails closed: a Redis error, or no Redis on Vercel (per-instance memory would
// multiply the quota), refuses the call. Returns { ok, limit, remaining,
// retryAfter, reason } with reason "quota" (this address), "busy" (all
// addresses) or "unavailable".
export async function chargeAnon(ip, { calls = 1, at = new Date() } = {}) {
  const limit = anonDailyQuota();
  const global = anonGlobalQuota();
  const retryAfter = secondsToReset(at);
  const refuse = (reason, remaining = 0) => ({ ok: false, limit, remaining, retryAfter, reason });
  if (!limit || !global) return refuse("unavailable");
  const day = at.toISOString().slice(0, 10);
  const own = `sqrap:anon:${anonId(ip)}:${day}`;
  const all = `sqrap:anon:all:${day}`;
  // The global counter is charged only after the address's own check passes,
  // so one address past its quota cannot use up everyone's keyless calls.
  let n;
  let total;
  if (redisConfig()) {
    try {
      [n] = await redis([["INCRBY", own, String(calls)], ["EXPIRE", own, String(2 * DAY_S)]]);
      if (!(Number(n) <= limit)) return refuse("quota");
      [total] = await redis([["INCRBY", all, String(calls)], ["EXPIRE", all, String(2 * DAY_S)]]);
    } catch (err) {
      console.error(`anonymous quota: ${err.message}; refusing the keyless call`);
      return refuse("unavailable");
    }
  } else if (process.env.VERCEL) {
    return refuse("unavailable");
  } else {
    warnMemory();
    n = mem(own, () => 0).value += calls;
    if (!(n <= limit)) return refuse("quota");
    total = mem(all, () => 0).value += calls;
  }
  n = Number(n);
  if (!(Number(total) <= global)) return refuse("busy", Math.max(0, limit - n));
  return { ok: true, limit, remaining: Math.max(0, limit - n), retryAfter, reason: null };
}

// Records a successful call by `keyId` to endpoint or tool `name` ("v1/screens",
// "mcp/search_screens") in the week's usage. A keyless call passes keyId null
// (and a name like "mcp-anon/find_designs"): it counts as a call but not as an
// active key. Never throws.
export async function recordUsage(keyId, name, at = new Date()) {
  const [keysKey, callsKey] = usageKeys(at);
  if (!redisConfig()) {
    warnMemory();
    if (keyId) mem(keysKey, () => new Set()).value.add(keyId);
    const calls = mem(callsKey, () => new Map()).value;
    calls.set(name, (calls.get(name) || 0) + 1);
    return;
  }
  try {
    await redis([
      ...(keyId ? [["SADD", keysKey, keyId], ["EXPIRE", keysKey, String(USAGE_TTL_S)]] : []),
      ["HINCRBY", callsKey, name, "1"], ["EXPIRE", callsKey, String(USAGE_TTL_S)],
    ]);
  } catch (err) {
    console.error(`agent usage: ${err.message}`);
  }
}

// { activeKeys, calls: { name: n } } of one ISO week.
export async function weekUsage(week) {
  const keysKey = `sqrap:usage:${week}:keys`;
  const callsKey = `sqrap:usage:${week}:calls`;
  if (redisConfig()) {
    const [activeKeys, flat] = await redis([["SCARD", keysKey], ["HGETALL", callsKey]]);
    const calls = {};
    for (let i = 0; i + 1 < (flat || []).length; i += 2) calls[flat[i]] = Number(flat[i + 1]);
    return { activeKeys: Number(activeKeys) || 0, calls };
  }
  const keys = memory.get(keysKey)?.value;
  const calls = memory.get(callsKey)?.value;
  return { activeKeys: keys ? keys.size : 0, calls: calls ? Object.fromEntries(calls) : {} };
}

// Copies the running and the previous ISO week's usage into agent_usage_weekly.
// Returns { [week]: { activeKeys, calls } }. On Vercel without Redis the counters
// are per instance, so it skips rather than overwrite the table with zeros.
export async function snapshotAgentUsage(at = new Date()) {
  if (!redisConfig() && process.env.VERCEL) return { skipped: "no Redis configured" };
  const weeks = [...new Set([isoWeek(new Date(at - 7 * DAY_S * 1000)), isoWeek(at)])];
  const out = {};
  for (const week of weeks) {
    const u = await weekUsage(week);
    await saveAgentUsage(week, [
      { metric: "active_keys", name: "", value: u.activeKeys },
      ...Object.entries(u.calls).map(([name, value]) => ({ metric: "calls", name, value })),
    ]);
    out[week] = u;
  }
  return out;
}
