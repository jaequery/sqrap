// The AI judge, tagger and styler. judgeSite looks at a captured site's two
// home-page folds and moves it to approved, rejected or failed (bad_capture);
// tagSite gives every page of an approved site a page pattern and every section
// crop a section type; styleSite gives the site 1 or 2 visual styles from the
// same two folds and writes nothing else; labelPageImagery gives one page its
// image treatment and hero description, for pages tagged before the tag call
// returned them. All write through lib/db.js and log
// token usage as events.
//
// Each is made of a half that builds the request (judgeRequest, styleRequest,
// tagBatches + tagRequest, imageryRequest) and a half that stores the answer
// (applyJudgement, applyStyle, applyPageTags, applyImagery, and the fail…
// ones), with the model's answer awaited in between. The operator API
// (lib/operator-work.js) runs the same halves in two separate requests.
import Anthropic from "@anthropic-ai/sdk";
import { gatewayToken, rejectGatewayKey } from "../../lib/gateway-auth.js";
import { addPendingPurge, afterCommit, all, get, getSite, getSiteByDomain, inTx, recordEvent, run, tx, upsertSite } from "../../lib/db.js";
import { publicSites } from "../../lib/queries.js";
import { reindexSite } from "../../lib/search.js";
import { purgeSiteShots } from "../../lib/shots.js";
import { isCuratedSource } from "../discover/curated-sources.js";
import { AGENT_MODEL, askAgent } from "./agent.js";
import { askClaudeCode, CLAUDE_CODE_MODEL, ClaudeCodeMissing } from "./claude-code.js";
import { loadContent } from "./images.js";
import { IMAGERY_SYSTEM, JUDGE_SYSTEM, STYLE_SYSTEM, TAG_SYSTEM, judgeUserText } from "./prompt.js";
import {
  IMAGERY_SCHEMA, JUDGE_SCHEMA, SchemaError, STYLE_SCHEMA, TAG_SCHEMA, validateImagery, validateJudgement, validateStyle, validateTags,
} from "./schema.js";

// Calls go to Anthropic directly when ANTHROPIC_API_KEY is set; otherwise
// through Vercel AI Gateway (the Anthropic SDK pointed at it), authenticated by
// AI_GATEWAY_API_KEY or the Vercel OIDC token: automatic on Vercel, and pulled
// into .env.local by `vercel env pull` locally (valid 12 hours). A key the
// gateway refuses (401) falls back to the OIDC token (lib/gateway-auth.js).
const GATEWAY_URL = "https://ai-gateway.vercel.sh";
//
// SQRAP_JUDGE_BACKEND=claude-code (`--judge claude-code` on `npm run pipeline`
// and `npm run judge`, always on in `npm run pipeline:local`) sends the same
// calls through the local `claude` CLI instead (./claude-code.js): the
// owner's subscription, recorded as model "claude-code" at cost 0.
//
// SQRAP_JUDGE_BACKEND=agent (always on in `npm run pipeline:cloud`) hands them
// to the agent that started the run, through a file mailbox (./agent.js):
// recorded as model "fredrin-agent" at cost 0.
export const JUDGE_BACKENDS = ["api", "claude-code", "agent"];
export const judgeBackend = () => (JUDGE_BACKENDS.includes(process.env.SQRAP_JUDGE_BACKEND) ? process.env.SQRAP_JUDGE_BACKEND : "api");
export const viaClaudeCode = () => judgeBackend() === "claude-code";
export const viaAgent = () => judgeBackend() === "agent";
export const viaGateway = () => judgeBackend() === "api" && !process.env.ANTHROPIC_API_KEY;
export const judgeEnabled = () => judgeBackend() !== "api" ||
  !!(process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
// The model name events and quality notes record for a call to `model`.
export const modelLabel = (model) => (viaAgent() ? AGENT_MODEL : viaClaudeCode() ? CLAUDE_CODE_MODEL : model);
// An error after which every later AI call of the run would fail the same way:
// refused credentials or credits (401/402/403), no credentials, no `claude`,
// the Claude Code subscription's usage limit, or an agent that stopped
// answering. The run stops its AI work and
// leaves the remaining sites queued.
export const stopsAiWork = (err) =>
  [401, 402, 403].includes(err?.status) || err instanceof JudgeDisabled || err instanceof ClaudeCodeMissing || answererGone(err);
// The one answering ran out or went away, which is never the site's fault: it
// must not spend one of the site's tries.
export const answererGone = (err) => err?.code === "usage_limit" || err?.code === "agent_gone";
// Gateway ids look like "anthropic/claude-sonnet-5.5"; Anthropic ids like "claude-sonnet-5-5".
const toGatewayId = (m) => (m.includes("/") ? m : `anthropic/${m.replace(/-(\d+)-(\d+)$/, "-$1.$2")}`);
const toAnthropicId = (m) => m.replace(/^anthropic\//, "").replace(/-(\d+)\.(\d+)$/, "-$1-$2");
export const judgeModel = () => {
  const m = (process.env.SQRAP_JUDGE_MODEL ?? process.env.JETHRO_JUDGE_MODEL) || "claude-sonnet-5-5";
  return viaGateway() ? toGatewayId(m) : toAnthropicId(m);
};
// The cheaper model for the high-volume helper calls (page and section tags,
// styles): Claude Haiku 5.5 unless SQRAP_HELPER_MODEL names another. The judge
// itself, whose score decides what is public, stays on judgeModel().
export const helperModel = () => {
  const m = process.env.SQRAP_HELPER_MODEL || "claude-haiku-5-5";
  return viaGateway() ? toGatewayId(m) : toAnthropicId(m);
};
export const minQuality = () => {
  const n = Number(process.env.SQRAP_MIN_QUALITY ?? process.env.JETHRO_MIN_QUALITY);
  return Number.isFinite(n) && n > 0 ? n : 7;
};
// The bar for sites from a hand-curated design gallery (CURATED_SOURCES): a
// human already picked each one for its design. Never stricter than minQuality().
export const minQualityCurated = () => {
  const n = Number(process.env.SQRAP_MIN_QUALITY_CURATED);
  return Math.min(Number.isFinite(n) && n > 0 ? n : 6, minQuality());
};
export const minQualityFor = (site) => (isCuratedSource(site?.source) ? minQualityCurated() : minQuality());

const MAX_IMAGES = 12; // per tagging call, the page image included
// Models that take the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1"]);
// $ per million tokens: input, output. Cache writes cost 1.25x input, reads 0.1x.
const PRICES = {
  "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10], "claude-opus-5-5": [4, 20],
  "claude-opus-5": [5, 25], "claude-haiku-5-5": [0.1, 0.5], "claude-haiku-4-5": [1, 5], "claude-fable-5-1": [10, 50],
};

export class JudgeDisabled extends Error {
  constructor() {
    super("No AI credentials (ANTHROPIC_API_KEY, AI_GATEWAY_API_KEY or a Vercel OIDC token); the judge is disabled");
    this.code = "judge_disabled";
  }
}

let direct;
// The SDK retries 408/409/429/5xx and connection errors with backoff. A gateway
// client is made per call so a refreshed OIDC token is always used.
async function getClient() {
  if (!judgeEnabled()) throw new JudgeDisabled();
  if (!viaGateway()) return (direct ??= new Anthropic({ maxRetries: 4 }));
  const token = await gatewayToken();
  return new Anthropic({ baseURL: GATEWAY_URL, apiKey: null, authToken: token, maxRetries: 4 });
}

/* ---------- Usage and cost ---------- */

export function costOf(usage, model = judgeModel()) {
  if (judgeBackend() !== "api") return 0; // a subscription, not per-token
  const [inp, out] = PRICES[toAnthropicId(model)] ?? PRICES["claude-sonnet-5-5"];
  return ((usage.input_tokens ?? 0) * inp + (usage.cache_creation_input_tokens ?? 0) * inp * 1.25 +
    (usage.cache_read_input_tokens ?? 0) * inp * 0.1 + (usage.output_tokens ?? 0) * out) / 1e6;
}

function addUsage(total, u) {
  for (const k of ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]) {
    total[k] = (total[k] ?? 0) + (u?.[k] ?? 0);
  }
  return total;
}

/* ---------- One structured call ---------- */

// Sends one request ({ kind, system, content, schema, validate, effort }, its
// shots not loaded yet) whose answer must be JSON matching `schema`, validates
// it with `validate`, and retries once on an invalid answer. Throws SchemaError
// after the second invalid answer; API errors propagate after the SDK's retries.
async function ask(request, { usage, model = judgeModel() }) {
  const { kind, system, schema, validate, effort } = request;
  const content = await loadContent(request.content);
  if (viaAgent()) return askAgent({ kind, system, content, schema, validate });
  if (viaClaudeCode()) return askViaClaudeCode({ system, content, schema, validate, usage, model });
  // The server-side fallback beta is Anthropic-only; the gateway routes on its own.
  const fallback = !viaGateway() && FALLBACK_MODELS.has(model);
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    // No temperature: current models reject non-default sampling parameters.
    const create = async () => (await getClient()).beta.messages.create({
      model,
      max_tokens: 16000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort, format: { type: "json_schema", schema } },
      ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
    });
    let res;
    try {
      res = await create();
    } catch (err) {
      // A stale AI_GATEWAY_API_KEY: once, again with the OIDC token (lib/gateway-auth.js).
      if (!(viaGateway() && err?.status === 401 && rejectGatewayKey("judge"))) throw err;
      res = await create();
    }
    addUsage(usage, res.usage);
    try {
      if (res.stop_reason === "refusal") throw new SchemaError(`refused (${res.stop_details?.category ?? "no category"})`);
      if (res.stop_reason === "max_tokens") throw new SchemaError("answer cut off at max_tokens");
      const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new SchemaError("answer is not JSON");
      }
      return validate(parsed);
    } catch (err) {
      if (!(err instanceof SchemaError)) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

// ask() through the local `claude` CLI: the CLI validates against the schema
// itself; our validator checks again and one invalid answer is retried.
async function askViaClaudeCode({ system, content, schema, validate, usage, model }) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return validate(await askClaudeCode({ system, content, schema, model, usage }));
    } catch (err) {
      if (!(err instanceof SchemaError)) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

/* ---------- Loading a site's images ---------- */

async function resolveSite(siteOrId) {
  if (typeof siteOrId !== "string") return (await getSite(siteOrId.id)) ?? siteOrId;
  const site = (await getSite(siteOrId)) ?? (await getSiteByDomain(siteOrId));
  if (!site) throw new Error(`no site with id or domain ${siteOrId}`);
  return site;
}

async function homeScreens(siteId) {
  const page = await get("SELECT * FROM pages WHERE site_id = @siteId AND path = '/'", { siteId });
  if (!page) return { page: null, screens: {} };
  const rows = await all("SELECT * FROM screens WHERE page_id = @pageId AND lg_path IS NOT NULL", { pageId: page.id });
  return { page, screens: Object.fromEntries(rows.map((r) => [r.platform, r])) };
}

// A site's home folds, desktop first, each after a label.
function foldBlocks(screens) {
  const content = [];
  for (const platform of ["desktop", "mobile"]) {
    if (!screens[platform]) continue;
    content.push({ type: "text", text: `${platform === "desktop" ? "Desktop" : "Mobile"} fold:` }, { type: "shot", path: screens[platform].lg_path });
  }
  return content;
}

// Who answered, for events and quality notes: { model, usage, cost }.
const answeredBy = (model, usage) => ({ model: modelLabel(model), usage, cost: costOf(usage, model) });

// Drops a site that left public view from the CDN. Inside a transaction it
// waits for the commit, with a pending purge stored in case the process dies
// in between.
async function purgeSite(siteId) {
  if (inTx()) await addPendingPurge(siteId, "waiting for the commit");
  await afterCommit(() => purgeSiteShots(siteId));
}

/* ---------- Judging ---------- */

// The judge's request for a site, or null when it has no home capture.
export async function judgeRequest(site) {
  const { page, screens } = await homeScreens(site.id);
  if (!screens.desktop && !screens.mobile) return null;
  const content = foldBlocks(screens);
  content.push({ type: "text", text: judgeUserText({ domain: site.domain, title: page.title, hasDesktop: !!screens.desktop, hasMobile: !!screens.mobile }) });
  return { kind: "judge", system: JUDGE_SYSTEM, content, schema: JUDGE_SCHEMA, validate: validateJudgement, effort: "medium" };
}

// A site with no home capture to judge fails.
export async function failNoCapture(site) {
  await upsertSite({ domain: site.domain, status: "failed", lastError: "no_capture" });
  if (site.approved_at) await purgeSite(site.id);
  await recordEvent(site.id, "judge_failed", { code: "no_capture" });
}

// A site whose judge never gave a valid answer (`err` is the SchemaError) fails.
export async function failJudgement(site, err, by) {
  await upsertSite({ domain: site.domain, status: "failed", lastError: `judge_schema: ${err.message}`.slice(0, 500), judgedAt: new Date().toISOString() });
  if (site.approved_at) await purgeSite(site.id);
  await recordEvent(site.id, "judge_failed", { code: "schema", message: err.message, ...by });
}

// A judgement that did not happen (an API or local error): the site goes to
// `status`, where a later run retries it, with the reason on the site (a later
// successful judge clears it).
export async function deferJudgement(site, status, err, by) {
  // The SDK's message already starts with the HTTP status ("402 {...}").
  const message = String(err.message).replace(new RegExp(`^${err.status ?? "-"}\\s+`), "");
  await upsertSite({ domain: site.domain, status, lastError: `judge_error: ${err.status ?? "-"} ${message.slice(0, 200)}` });
  await recordEvent(site.id, "judge_error", { message: String(err.message).slice(0, 500), status: err.status ?? null, ...by });
}

const verdictOf = (site, judgement) => {
  const bar = minQualityFor(site);
  return { bar, status: !judgement.capture_ok ? "failed" : judgement.quality >= bar ? "approved" : "rejected" };
};

// Stores a validated judgement of `site` (its row from before the judgement):
// approved, rejected or failed (bad_capture). Returns the new status.
export async function applyJudgement(site, judgement, by) {
  const { bar, status } = verdictOf(site, judgement);
  const now = new Date().toISOString();
  const notes = { scores: judgement.scores, reasons: judgement.verdict_reasons, model: by.model, min_quality: bar };
  if (!judgement.capture_ok) {
    // A bad capture counts as a capture attempt, so `--retry-failed` gives up
    // on a site whose captures keep coming out wrong instead of retrying forever.
    await upsertSite({
      domain: site.domain, status, lastError: "bad_capture", judgedAt: now, attempts: (site.attempts ?? 0) + 1,
      qualityNotes: JSON.stringify({ ...notes, capture_problem: judgement.capture_problem }),
    });
  } else {
    await upsertSite({
      domain: site.domain, status, lastError: null, judgedAt: now,
      approvedAt: status === "approved" ? now : null,
      quality: judgement.quality, qualityNotes: JSON.stringify(notes),
      name: judgement.name, tagline: judgement.tagline, description: judgement.description,
      industry: judgement.industry, country: judgement.country, language: judgement.language,
    });
  }
  await reindexSite(site.id);
  // A site that was approved before (a re-judge, or a recapture of an old one)
  // and is not now leaves public view: drop its images from the CDN cache.
  if (status !== "approved" && site.approved_at) await purgeSite(site.id);
  await recordEvent(site.id, "judged", {
    status, quality: judgement.quality, capture_ok: judgement.capture_ok,
    ...(judgement.capture_ok ? {} : { capture_problem: judgement.capture_problem }),
    ...by,
  });
  return status;
}

// Judges a captured site from its desktop and mobile home folds. With
// `dryRun` nothing is written. Returns { site, status, judgement, usage, cost }.
export async function judgeSite(siteOrId, { dryRun = false } = {}) {
  const site = await resolveSite(siteOrId);
  const request = await judgeRequest(site);
  const usage = {};

  if (!request) {
    if (!dryRun) await failNoCapture(site);
    return { site, status: "failed", error: "no_capture", usage, cost: 0 };
  }

  if (!judgeEnabled()) throw new JudgeDisabled(); // fail fast, before touching the site's status
  // A site the pipeline already moved to judging goes back to captured on an API error.
  const previousStatus = site.status === "judging" ? "captured" : site.status;
  if (!dryRun) await upsertSite({ domain: site.domain, status: "judging" });

  let judgement;
  try {
    judgement = await ask(request, { usage });
  } catch (err) {
    if (dryRun) throw err;
    const by = answeredBy(judgeModel(), usage);
    if (err instanceof SchemaError) {
      await failJudgement(site, err, by);
      return { site: await getSite(site.id), status: "failed", error: err.message, usage, cost: by.cost };
    }
    await deferJudgement(site, previousStatus, err, by);
    throw err;
  }

  const by = answeredBy(judgeModel(), usage);
  if (dryRun) {
    const { bar, status } = verdictOf(site, judgement);
    return { site, status, minQuality: bar, judgement, usage, cost: by.cost };
  }
  const status = await applyJudgement(site, judgement, by);
  return { site: await getSite(site.id), status, judgement, usage, cost: by.cost };
}

/* ---------- Tagging ---------- */

// A page's tagging calls: one per batch of at most 12 images, the page's
// desktop fold plus up to 11 section thumbnails. Returns [{ image, sections }]
// (the page's shot, and { id, platform, path } per section), none when the page
// has no shot.
export async function tagBatches(page) {
  const pageId = page.id;
  const desktop = await get("SELECT * FROM screens WHERE page_id = @pageId AND platform = 'desktop'", { pageId });
  const image = desktop?.lg_path ?? (await get("SELECT lg_path FROM screens WHERE page_id = @pageId AND lg_path IS NOT NULL", { pageId }))?.lg_path;
  if (!image) return [];
  const sections = (await all(`
    SELECT se.*, sc.platform FROM sections se JOIN screens sc ON sc.id = se.screen_id
    WHERE sc.page_id = @pageId ORDER BY sc.platform, se.y, se.id
  `, { pageId })).map((s) => ({ id: s.id, platform: s.platform, path: s.sm_path || s.img_path })).filter((s) => s.path);
  const batches = [];
  for (let i = 0; i < Math.max(sections.length, 1); i += MAX_IMAGES - 1) batches.push({ image, sections: sections.slice(i, i + MAX_IMAGES - 1) });
  return batches;
}

// The tagger's request for one batch of a page.
export function tagRequest(page, { image, sections }) {
  // Short ids keep the model from mangling UUIDs.
  const ids = sections.map((_, i) => `s${i + 1}`);
  const content = [{ type: "text", text: `Page path: ${page.path}\nPage title: ${page.title || "(none)"}\n\nTop of the page at desktop width:` }, { type: "shot", path: image }];
  for (const [i, s] of sections.entries()) {
    content.push({ type: "text", text: `Section ${ids[i]} (${s.platform})` }, { type: "shot", path: s.path });
  }
  content.push({ type: "text", text: sections.length ? "Tag this page and each section." : "Tag this page. There are no section crops, so return an empty sections list." });
  return { kind: "tags", system: TAG_SYSTEM, content, schema: TAG_SCHEMA, validate: (t) => validateTags(t, ids), effort: "low" };
}

// A batch's validated answer with the sections' real ids: { pattern, imagery,
// types: { <section id>: type } }.
export const batchTags = ({ sections }, tags) => ({
  pattern: tags.pattern, imagery: tags.imagery,
  types: Object.fromEntries(tags.sections.map(({ type }, i) => [sections[i].id, type])),
});

// One page's tags from its batches' (batchTags). The first batch saw the page
// with its top sections; it decides the pattern and the imagery (left for the
// imagery backfill when that answer is outside IMAGERY).
const mergeTags = (batches) => ({ pattern: batches[0].pattern, imagery: batches[0].imagery, types: Object.assign({}, ...batches.map((b) => b.types)) });

// Stores a page's tags. Returns { path, pattern, imagery, sections }.
export async function applyPageTags(page, batches, { dryRun = false } = {}) {
  const { pattern, imagery, types } = mergeTags(batches);
  if (!dryRun) {
    await tx(async () => {
      await run("UPDATE pages SET pattern = @pattern WHERE id = @pageId", { pattern, pageId: page.id });
      if (imagery) await setPageImagery(page.id, imagery);
      for (const [id, type] of Object.entries(types)) await run("UPDATE sections SET type = @type WHERE id = @id", { type, id });
    });
  }
  return { path: page.path, pattern, imagery, sections: types };
}

// Closes the tagging of a site: search index and the event. `kind` is
// "home_tagged" when only the home page was tagged (the operator API), which
// leaves the site to the pipeline's "finish" step for its subpages.
export async function finishTags(site, pages, by, { kind = "tagged" } = {}) {
  await reindexSite(site.id);
  await recordEvent(site.id, kind, { pages: pages.length, sections: pages.reduce((n, p) => n + Object.keys(p.sections).length, 0), ...by });
}

// Tags every page of a site with a page pattern and every section crop (desktop
// and mobile) with a section type.
// Returns { pages: [{ path, pattern, imagery, sections }], usage, cost }.
export async function tagSite(siteOrId, { dryRun = false } = {}) {
  const site = await resolveSite(siteOrId);
  if (!judgeEnabled()) throw new JudgeDisabled();
  const usage = {};
  const result = [];
  const pages = await all("SELECT * FROM pages WHERE site_id = @siteId ORDER BY path", { siteId: site.id });

  for (const page of pages) {
    const answers = [];
    for (const batch of await tagBatches(page)) {
      answers.push(batchTags(batch, await ask(tagRequest(page, batch), { usage, model: helperModel() })));
    }
    if (answers.length) result.push(await applyPageTags(page, answers, { dryRun }));
  }

  const by = answeredBy(helperModel(), usage);
  if (!dryRun) await finishTags(site, result, by);
  return { pages: result, usage, cost: by.cost };
}

/* ---------- Styling ---------- */

// On the `s` (sites) alias: no agent holds the site through the operator API.
const NOT_LEASED = "NOT EXISTS (SELECT 1 FROM operator_leases l WHERE l.site_id = s.id AND l.closed_at IS NULL)";

// Failed style attempts after which the batch (styleNew) leaves a site alone.
export const STYLE_MAX_ATTEMPTS = 3;

// The styler's request for a site, or null when it has no home capture.
export async function styleRequest(site) {
  const { page, screens } = await homeScreens(site.id);
  if (!screens.desktop && !screens.mobile) return null;
  const content = foldBlocks(screens);
  const task = "Tag this site's style.";
  content.push({ type: "text", text: judgeUserText({ domain: site.domain, title: page.title, hasDesktop: !!screens.desktop, hasMobile: !!screens.mobile, task }) });
  return { kind: "style", system: STYLE_SYSTEM, content, schema: STYLE_SCHEMA, validate: validateStyle, effort: "low" };
}

// Stores a validated style answer.
export async function applyStyle(site, { styles }, by) {
  await run("UPDATE sites SET style = @styles, styled_at = @now, style_attempts = 0 WHERE id = @id", { styles, now: new Date().toISOString(), id: site.id });
  await recordEvent(site.id, "styled", { styles, ...by });
}

const countStyleAttempt = (site) => run("UPDATE sites SET style_attempts = style_attempts + 1 WHERE id = @id", { id: site.id });

// A style attempt that failed: no home capture (no `err`), or no valid answer.
export async function failStyle(site, err, by) {
  await countStyleAttempt(site);
  const { model, ...spent } = by;
  await recordEvent(site.id, "style_failed", { ...(err ? { code: "schema", message: err.message, model } : { code: "no_capture" }), ...spent });
}

// Gives a site 1 or 2 styles (STYLES in lib/taxonomy.js) from its desktop and
// mobile home folds, in a call of its own. Writes only style, styled_at and
// style_attempts: never status, quality, name, tagline or description, so it is
// safe on approved sites. With `dryRun` nothing is written. Returns
// { site, styles, usage, cost } or, for a site with no home capture or two
// answers outside STYLES, { site, styles: null, error, usage, cost }. API
// errors are thrown after the SDK's retries, with nothing but an event written.
export async function styleSite(siteOrId, { dryRun = false } = {}) {
  const site = await resolveSite(siteOrId);
  const usage = {};
  const failed = async (error, err) => {
    const by = answeredBy(helperModel(), usage);
    if (!dryRun) await failStyle(site, err, by);
    return { site, styles: null, error, usage, cost: by.cost };
  };
  const request = await styleRequest(site);
  if (!request) return failed("no_capture");
  if (!judgeEnabled()) throw new JudgeDisabled();

  let answer;
  try {
    answer = await ask(request, { usage, model: helperModel() });
  } catch (err) {
    if (err instanceof SchemaError) return failed(err.message, err);
    // A request the API refuses for this site (a 400 or 413 for its images) is
    // a failed attempt too, so the batch gives up on it; credentials, rate
    // limits and outages are not the site's fault.
    if (!dryRun && err.status >= 400 && err.status < 500 && ![401, 402, 403, 408, 429].includes(err.status)) await countStyleAttempt(site);
    if (!dryRun) await recordEvent(site.id, "style_error", { message: String(err.message).slice(0, 500), status: err.status ?? null, ...answeredBy(helperModel(), usage) });
    throw err;
  }
  const by = answeredBy(helperModel(), usage);
  if (!dryRun) await applyStyle(site, answer, by);
  return { site, styles: answer.styles, usage, cost: by.cost };
}

// Public sites with no style yet and fewer than STYLE_MAX_ATTEMPTS failed
// attempts, newest approval first, leaving out the ids in `skip` and sites the
// operator API's agent holds: [{ id, domain }].
export function unstyledSites(limit, skip = []) {
  const params = { limit, skip: [...skip], maxAttempts: STYLE_MAX_ATTEMPTS };
  return all(`SELECT s.id, s.domain FROM sites s
    WHERE s.style IS NULL AND s.style_attempts < @maxAttempts AND NOT (s.id = ANY(@skip)) AND ${NOT_LEASED} AND ${publicSites(params)}
    ORDER BY s.approved_at DESC NULLS LAST, s.id LIMIT @limit`, params);
}

// The cron step and `npm run judge -- --style-only`: styles up to `limit`
// unstyled public sites one at a time, stopping at `signal`. Credentials or
// quota errors (stopsAiWork) end the batch; another API error skips the site,
// which the next batch tries again (a refused request counts as an attempt).
// Returns the totals.
export async function styleNew({ limit = 10, signal, log = () => {} } = {}) {
  const totals = { styled: 0, failed: 0, errors: 0, cost: 0 };
  const seen = [];
  while (seen.length < limit && !signal?.aborted) {
    const [site] = await unstyledSites(1, seen);
    if (!site) break;
    seen.push(site.id);
    try {
      const r = await styleSite(site.id);
      totals.cost += r.cost;
      if (r.styles) totals.styled++;
      else totals.failed++;
      log(`${r.styles ? "styled  " : "failed  "} ${site.domain}  ${r.styles ? r.styles.join(", ") : r.error}`);
    } catch (err) {
      totals.errors++;
      log(`error    ${site.domain}: ${err.message}`);
      if (stopsAiWork(err)) break;
    }
  }
  return totals;
}

/* ---------- Imagery ---------- */

// Failed imagery attempts after which the backfill (imageryNew) leaves a page alone.
export const IMAGERY_MAX_ATTEMPTS = 3;

const setPageImagery = (pageId, im) => run(`UPDATE pages SET imagery = @primary, imagery_secondary = @secondary,
  hero_image = @hero, imagery_at = @now, imagery_attempts = 0 WHERE id = @pageId`,
{ primary: im.primary, secondary: im.secondary, hero: im.heroImage, now: new Date().toISOString(), pageId });

// The page's existing large first-screen shot: desktop, else mobile. Null when it has none.
const pageImagePath = async (pageId) => (await get(`SELECT lg_path FROM screens WHERE page_id = @pageId AND lg_path IS NOT NULL
  ORDER BY (platform = 'desktop') DESC LIMIT 1`, { pageId }))?.lg_path ?? null;

// The imagery request for a page, or null when it has no large shot.
export async function imageryRequest(page) {
  const shot = await pageImagePath(page.id);
  if (!shot) return null;
  const content = [
    { type: "text", text: `Page path: ${page.path}\nPage title: ${page.title || "(none)"}\n\nTop of the page:` },
    { type: "shot", path: shot },
    { type: "text", text: "Label this page's imagery." },
  ];
  return { kind: "imagery", system: IMAGERY_SYSTEM, content, schema: IMAGERY_SCHEMA, validate: (t) => ({ imagery: validateImagery(t?.imagery) }), effort: "low" };
}

// Stores a validated imagery answer.
export async function applyImagery(page, { imagery }, by) {
  await setPageImagery(page.id, imagery);
  await recordEvent(page.site_id, "imagery", { page: page.path, imagery: imagery.primary, ...by });
}

const countImageryAttempt = (page) => run("UPDATE pages SET imagery_attempts = imagery_attempts + 1 WHERE id = @id", { id: page.id });

// An imagery attempt that failed: no large shot (no `err`), or no valid answer.
export async function failImagery(page, err, by) {
  await countImageryAttempt(page);
  const { model, ...spent } = by;
  await recordEvent(page.site_id, "imagery_failed", { page: page.path, ...(err ? { code: "schema", message: err.message, model } : { code: "no_capture" }), ...spent });
}

// Gives one page its imagery (IMAGERY in lib/taxonomy.js: a primary value, up
// to two secondary ones) and a one-sentence hero description from its existing
// large shot, in one helper-model call. Writes only the page's imagery
// columns. With `dryRun` nothing is written. Returns { page, imagery, usage,
// cost } or, for a page with no shot or two answers outside IMAGERY,
// { page, imagery: null, error, usage, cost }. API errors are thrown after the
// SDK's retries, with nothing but an event written.
export async function labelPageImagery(pageOrId, { dryRun = false } = {}) {
  const page = typeof pageOrId === "string" ? await get("SELECT * FROM pages WHERE id = @id", { id: pageOrId }) : pageOrId;
  if (!page) throw new Error(`no page with id ${pageOrId}`);
  const usage = {};
  const failed = async (error, err) => {
    const by = answeredBy(helperModel(), usage);
    if (!dryRun) await failImagery(page, err, by);
    return { page, imagery: null, error, usage, cost: by.cost };
  };
  const request = await imageryRequest(page);
  if (!request) return failed("no_capture");
  if (!judgeEnabled()) throw new JudgeDisabled();

  let answer;
  try {
    answer = await ask(request, { usage, model: helperModel() });
  } catch (err) {
    if (err instanceof SchemaError) return failed(err.message, err);
    // As in styleSite: a request the API refuses for this page counts as an attempt.
    if (!dryRun && err.status >= 400 && err.status < 500 && ![401, 402, 403, 408, 429].includes(err.status)) await countImageryAttempt(page);
    if (!dryRun) await recordEvent(page.site_id, "imagery_error", { page: page.path, message: String(err.message).slice(0, 500), status: err.status ?? null, ...answeredBy(helperModel(), usage) });
    throw err;
  }
  const by = answeredBy(helperModel(), usage);
  if (!dryRun) await applyImagery(page, answer, by);
  return { page, imagery: answer.imagery, usage, cost: by.cost };
}

// Pages of public sites with a large shot, no imagery yet and fewer than
// IMAGERY_MAX_ATTEMPTS failed attempts, home pages and the newest approvals
// first, leaving out the ids in `skip` and sites the operator API's agent
// holds: [{ id, site_id, path, title, domain }].
export function unlabeledPages(limit, skip = []) {
  const params = { limit, skip: [...skip], maxAttempts: IMAGERY_MAX_ATTEMPTS };
  return all(`SELECT p.id, p.site_id, p.path, p.title, s.domain FROM pages p JOIN sites s ON s.id = p.site_id
    WHERE p.imagery IS NULL AND p.imagery_attempts < @maxAttempts AND NOT (p.id = ANY(@skip)) AND ${NOT_LEASED} AND ${publicSites(params)}
      AND EXISTS (SELECT 1 FROM screens sc WHERE sc.page_id = p.id AND sc.lg_path IS NOT NULL)
    ORDER BY (p.path = '/') DESC, s.approved_at DESC NULLS LAST, p.id LIMIT @limit`, params);
}

// The cron step and `npm run judge -- --imagery-only`: labels up to `limit`
// unlabeled pages of public sites one at a time, stopping at `signal`.
// Credentials or quota errors (stopsAiWork) end the batch; another API error
// skips the page, which the next batch tries again. Returns the totals.
export async function imageryNew({ limit = 10, signal, log = () => {} } = {}) {
  const totals = { labeled: 0, failed: 0, errors: 0, cost: 0 };
  const seen = [];
  while (seen.length < limit && !signal?.aborted) {
    const [page] = await unlabeledPages(1, seen);
    if (!page) break;
    seen.push(page.id);
    const where = `${page.domain}${page.path}`;
    try {
      const r = await labelPageImagery(page);
      totals.cost += r.cost;
      if (r.imagery) totals.labeled++;
      else totals.failed++;
      log(`${r.imagery ? "imagery " : "failed  "} ${where}  ${r.imagery ? [r.imagery.primary, ...r.imagery.secondary].join(", ") : r.error}`);
    } catch (err) {
      totals.errors++;
      log(`error    ${where}: ${err.message}`);
      if (stopsAiWork(err)) break;
    }
  }
  return totals;
}
