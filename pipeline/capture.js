// The capture engine: loads a site's pages at desktop and mobile widths, stores
// full-page, thumbnail, per-section and agent-sized (pipeline/agent-images.js)
// WebP images as shots under <siteId>/ (lib/shots.js), measures each screen's
// design tokens (pipeline/tokens.js) and each section's layout outline
// (pipeline/sections.js), and records them as pages, screens, sections and
// agent_images rows. It stores everything through ./store.js: the database, or
// the operator API on a machine that has no database key.
//
// Exports captureHome, captureSubpages and closeBrowser so a caller can reuse
// one browser across many sites.
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { fromHex } from "../lib/color.js";
import { PLATFORMS } from "../lib/taxonomy.js";
import { agentRaw, writeAgentTiles } from "./agent-images.js";
import { closeBrowser, newContext, VIEWPORTS } from "./browser.js";
import { CAPTURE_LIMIT, dedupeSections, sectionHash, trimWrap } from "./dedupe.js";
import { MAX_HEIGHT, preparePage } from "./prepare.js";
import { findSections, guessSectionType, outlineSections } from "./sections.js";
import { extractTokens } from "./tokens.js";
import { collectLinks, pickSubpages, registrableDomain } from "./links.js";
import { assertAllowed, OptedOut } from "./robots.js";
import { failHome, finishSubpages, isOptedOut, loadSite, openImages, replacePage, saveHome, saveSubpage, startHome } from "./store.js";

export { closeBrowser };

// On Vercel every MB counts (3 GB for Chromium, Next and the images): no libvips
// operation cache and one libvips thread, so decoded images are freed at once.
if (process.env.VERCEL) {
  sharp.cache(false);
  sharp.concurrency(1);
}
const POLITE_MS = 1000;
// Hard ceiling for loading and shooting one page at one viewport. Some steps
// (page scripts, font loading) have no timeout of their own and can hang on a
// slow machine; closing the context makes every pending call fail instead.
const SHOOT_TIMEOUT_MS = 120000;
const WEBP_MAX = 16383; // WebP's hard limit on either side

// Output sizes per platform: thumbnails are top crops at a fixed aspect.
const SIZES = {
  desktop: { full: 1440, lg: [1200, 750], sm: [600, 375], section: 1200, sectionSm: 480 },
  mobile: { full: 585, lg: [600, 1300], sm: [300, 650], section: 585, sectionSm: 240 },
};

class CaptureError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/* ---------- Politeness: one page load per domain per second ---------- */

const lastLoad = new Map();

async function politeWait(domain) {
  const wait = (lastLoad.get(domain) ?? 0) + POLITE_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastLoad.set(domain, Date.now());
}

/* ---------- Colors ---------- */

const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

// Dominant color plus up to 5 distinct colors from the first fold.
async function paletteOf(image) {
  const { dominant } = await sharp(image).stats();
  const { data } = await sharp(image).resize(8, 8, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  for (let i = 0; i < data.length; i += 3) {
    // Quantize so near-identical pixels count together.
    const q = [data[i], data[i + 1], data[i + 2]].map((v) => Math.min(255, Math.round(v / 24) * 24));
    const key = hex(...q);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const palette = [];
  for (const [color] of [...counts].sort((a, b) => b[1] - a[1])) {
    if (palette.every((p) => distance(fromHex(p), fromHex(color)) > 48)) palette.push(color);
    if (palette.length === 5) break;
  }
  return { dominant: hex(dominant.r, dominant.g, dominant.b), palette };
}

/* ---------- Loading and screenshotting one page ---------- */

// Device px per screenshot call, under the CAPTURE_LIMIT at which Chromium wraps a capture back to the top of the page.
const TILE_DEVICE_PX = 8000;

// The top `height` css px of the page as one PNG at device px. Taller than
// one tile, it is shot in clipped tiles and stitched.
async function screenshotPage(page, width, height, dpr) {
  const opts = { type: "png", fullPage: true, animations: "disabled", caret: "hide", timeout: 60000 };
  const tile = Math.floor(TILE_DEVICE_PX / dpr);
  if (height <= tile) return page.screenshot({ ...opts, clip: { x: 0, y: 0, width, height } });
  const parts = [];
  for (let y = 0; y < height; y += tile) {
    const h = Math.min(tile, height - y);
    parts.push({ input: await page.screenshot({ ...opts, clip: { x: 0, y, width, height: h } }), top: y * dpr, left: 0 });
  }
  return sharp({ create: { width: width * dpr, height: height * dpr, channels: 3, background: "#ffffff" }, limitInputPixels: false })
    .composite(parts)
    .png({ compressionLevel: 1 })
    .toBuffer();
}

// Loads `url` at one viewport and returns the screenshot plus layout facts.
export async function shoot(site, url, platform, { wantLinks = false } = {}) {
  const context = await newContext(platform);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; context.close().catch(() => {}); }, SHOOT_TIMEOUT_MS);
  try {
    const page = await context.newPage();
    await politeWait(site.domain);
    const { finalUrl, title } = await preparePage(page, url);
    // Measured at the top of the prepared page, before the screenshot; null on failure.
    const tokens = await extractTokens(page);

    if (registrableDomain(new URL(finalUrl).hostname) !== registrableDomain(site.domain)) {
      throw Object.assign(new CaptureError("redirected_offsite", `redirected offsite to ${finalUrl}`), { finalUrl });
    }

    const docHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0));
    const { width, height: viewHeight } = VIEWPORTS[platform].viewport;
    // Pages that scroll inside a 100vh container report no extra height: Playwright
    // then shoots the viewport, which is the fallback we want.
    const height = Math.max(viewHeight, Math.min(docHeight, MAX_HEIGHT));
    const dpr = VIEWPORTS[platform].deviceScaleFactor;
    const shot = await screenshotPage(page, width, height, dpr);
    // Defence in depth: a capture that still repeats from the top at the
    // Chromium limit is cut there, and sections that start below it go.
    const { png, height: keptHeight, sections, trimmed } = await trimWrap(shot, {
      sections: await findSections(page, height), height, dpr, periods: [CAPTURE_LIMIT],
    });
    // Each kept section's layout outline, measured on the same page; null on failure.
    const outlines = await outlineSections(page, sections);
    const links = wantLinks ? await collectLinks(page) : [];
    return { png, height: keptHeight, title, finalUrl, sections: sections.map((s, i) => ({ ...s, outline: outlines[i] ?? null })), links, trimmed, tokens };
  } catch (err) {
    if (timedOut) throw new CaptureError("timeout", `${platform} capture took over ${SHOOT_TIMEOUT_MS / 1000}s`);
    throw err;
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => {});
  }
}

/* ---------- Writing images ---------- */

const slugOf = (p) => (p === "/" ? "home" : p.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "page");

// sectionHash of rows [top, top + height) of agent raw pixels (from agentRaw).
async function agentSectionHash({ data, info }, top, height) {
  const y = Math.min(Math.max(0, Math.round(top)), info.height - 1);
  const h = Math.max(1, Math.min(Math.round(height), info.height - y));
  const crop = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .extract({ left: 0, top: y, width: info.width, height: h })
    .raw()
    .toBuffer();
  return sectionHash(crop, { raw: { width: info.width, height: h, channels: info.channels } });
}

// Writes full, lg, sm, section and agent images for one screenshot into
// `images` ({ dir, put(path, data) }: openImages in ./store.js). Returns screen
// fields and section rows, with shot paths, plus the agent tiles of each, and
// the sections it skipped as duplicates.
export async function writeScreen({ dir, put }, slug, platform, shot) {
  const size = SIZES[platform];
  const dpr = VIEWPORTS[platform].deviceScaleFactor;
  const writeWebp = async (pipeline, path, quality) => {
    const { data, info } = await pipeline.webp({ quality, effort: 5 }).toBuffer({ resolveWithObject: true });
    await put(path, data);
    return info;
  };

  const meta = await sharp(shot.png).metadata();
  const base = `${dir}${slug}-${platform}`;

  // Full page, downscaled to keep a site's disk use small (thumbnails and section
  // crops carry the crisp detail), and always within WebP's size limit.
  const fullWidth = Math.min(size.full, Math.floor((meta.width * WEBP_MAX) / meta.height));
  const full = sharp(shot.png, { limitInputPixels: false }).resize({ width: fullWidth });
  const fullInfo = await writeWebp(full, `${base}-full.webp`, 80);

  // Thumbnails: crop the top of the page at the platform's aspect.
  const [lgW, lgH] = size.lg;
  const cropH = Math.min(meta.height, Math.round((meta.width * lgH) / lgW));
  const top = await sharp(shot.png, { limitInputPixels: false })
    .extract({ left: 0, top: 0, width: meta.width, height: cropH })
    .png()
    .toBuffer();
  const thumb = (w, h) => sharp(top).resize(w, h, { fit: "cover", position: "top" });
  await writeWebp(thumb(lgW, lgH), `${base}-lg.webp`, 82);
  await writeWebp(thumb(...size.sm), `${base}-sm.webp`, 80);

  // Agent images: the screen at the agent width, cut into tiles; each section is
  // cut from the same downscaled pixels, so the PNG is decoded once for all.
  const agent = await agentRaw(shot.png, platform);
  const agentScale = agent.info.width / meta.width;
  const agentTiles = await writeAgentTiles(agent, base, put);

  // Section boxes in device px, each with a hash of its pixels (from the
  // agent-sized copy) so near-identical sections on this screen are written once.
  const candidates = [];
  for (const [i, s] of shot.sections.entries()) {
    const y = Math.round(s.y * dpr);
    const h = Math.min(Math.round(s.height * dpr), meta.height - y);
    if (h < 40 * dpr) continue;
    if (Math.round((h * size.section) / meta.width) > WEBP_MAX) continue;
    candidates.push({ s, i, y, h, height: h, hash: await agentSectionHash(agent, y * agentScale, h * agentScale) });
  }
  const { keep, dropped } = dedupeSections(candidates);

  const sections = [];
  for (const { s, i, y, h } of keep) {
    const id = randomUUID();
    const crop = () => sharp(shot.png, { limitInputPixels: false }).extract({ left: 0, top: y, width: meta.width, height: h });
    const imgPath = `${dir}sections/${id}.webp`;
    const smPath = `${dir}sections/${id}-sm.webp`;
    await writeWebp(crop().resize({ width: size.section }), imgPath, 74);
    await writeWebp(crop().resize({ width: size.sectionSm }), smPath, 78);
    const sectionAgentTiles = await writeAgentTiles(agent, `${dir}sections/${id}`, put, { top: y * agentScale, height: h * agentScale });
    sections.push({
      id, type: guessSectionType(s, i, shot.sections.length), y: s.y, height: s.height, outline: s.outline ?? null, imgPath, smPath, agentTiles: sectionAgentTiles,
    });
  }

  const colors = await paletteOf(top);
  return {
    screen: {
      platform, width: fullInfo.width, height: fullInfo.height,
      fullPath: `${base}-full.webp`, lgPath: `${base}-lg.webp`, smPath: `${base}-sm.webp`,
      dominant: colors.dominant, palette: colors.palette,
      tokens: shot.tokens ?? null,
    },
    agentTiles,
    sections,
    // Sections skipped as near-identical to an earlier one: { y, height, of } in css px.
    deduped: dropped.map(({ item, of }) => ({ y: item.s.y, height: item.s.height, of: of.s.y })),
  };
}

/* ---------- One page, both platforms ---------- */

// Captures one page and stores it with `save` (saveHome or saveSubpage).
// Nothing is stored unless every image was written.
async function capturePage(site, { url, path, pattern }, save, { wantLinks = false } = {}) {
  await assertAllowed(url, site);

  const shots = {};
  for (const { id: platform } of PLATFORMS) {
    shots[platform] = await shoot(site, url, platform, { wantLinks: wantLinks && platform === "desktop" });
  }

  const images = await openImages(site);
  const slug = slugOf(path);
  const screens = {};
  for (const { id: platform } of PLATFORMS) {
    screens[platform] = { ...(await writeScreen(images, slug, platform, shots[platform])), trimmed: shots[platform].trimmed ?? null };
  }

  const { finalUrl, title, links } = shots.desktop;
  const stored = await save(site, { path, url: finalUrl, title: title || null, pattern, screens }, images);
  return { ...stored, links };
}

/* ---------- Sites ---------- */

function siteUrl(site) {
  return site.url || `https://${site.domain}/`;
}

// Captures one stored page again (a pages row: path, url, pattern), both
// platforms, replacing its screens, sections and agent images. The site's
// status is left alone, so an approved site stays in public view. Throws
// OptedOut or RobotsDisallowed (nothing written) or the capture's error.
// Used by scripts/dedupe-sections.js.
export function recapturePage(site, page) {
  const url = page.url || new URL(page.path, siteUrl(site)).href;
  return capturePage(site, { url, path: page.path, pattern: page.pattern }, replacePage);
}

// Captures a site's home page at both viewports and marks the site captured.
// Returns { pages, screens, sections, links } or throws after recording the failure.
export async function captureHome(siteOrId) {
  const site = await loadSite(siteOrId);
  try {
    if (await isOptedOut(site.domain, { site, url: siteUrl(site) })) throw new OptedOut(site.domain);
    await startHome(site);
    const { screens, sections, links } = await capturePage(site, { url: new URL(siteUrl(site)).href, path: "/", pattern: "Home" }, saveHome, { wantLinks: true });
    return { pages: 1, screens, sections, links };
  } catch (err) {
    await failHome(site, err);
    throw err;
  }
}

// Captures up to `max` internal pages linked from the home page. Pass `links`
// from captureHome to skip reloading the home page. A failing subpage is
// logged and skipped; the site's status is left alone.
export async function captureSubpages(siteOrId, { max = 8, links } = {}) {
  const site = await loadSite(siteOrId);
  const home = siteUrl(site);
  if (!links) {
    await assertAllowed(home, site);
    links = (await shoot(site, home, "desktop", { wantLinks: true })).links;
  }
  const targets = pickSubpages(links, home, max);
  const totals = { pages: 0, screens: 0, sections: 0, skipped: [] };
  const skipped = [];
  for (const target of targets) {
    try {
      const r = await capturePage(site, target, saveSubpage);
      totals.pages++;
      totals.screens += r.screens;
      totals.sections += r.sections;
    } catch (err) {
      if (err.abandon) throw err; // the store let go of the site (./store-api.js)
      totals.skipped.push({ path: target.path, reason: err.code || err.message });
      skipped.push({ path: target.path, code: err.code ?? null, message: String(err.message).slice(0, 500) });
      if (err instanceof OptedOut) break;
    }
  }
  await finishSubpages(site, targets.map((t) => t.path), skipped);
  return totals;
}
