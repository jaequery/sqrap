// The database half of a capture: stores what the capture engine
// (pipeline/capture.js) measured on a page, and what became of a site it could
// not capture. Server only. Shared by the pipeline with a direct connection
// (pipeline/store-db.js) and the operator API (lib/operator-capture.js), so a
// site ends up the same whichever way it came in.
//
// A `page` is { path, url, title, pattern, screens: { <platform>: { screen,
// agentTiles, sections, trimmed, deduped } } } with image paths relative to the
// shots root (lib/shots.js). Its images are written before it is stored. Every
// function may run inside a caller's transaction: files are removed and the CDN
// purged once it commits.
import { afterCommit, deletePage, deleteScreensForPage, insertPage, insertScreen, insertSection, listPages, recordEvent, setAgentImages, tx, upsertSite } from "./db.js";
import { colorTags, tonesOf } from "./color.js";
import { reindexSite } from "./search.js";
import { purgeSiteWhenCommitted, removeShots } from "./shots.js";
import { PLATFORMS } from "./taxonomy.js";

const MAX_ATTEMPTS = 3;
// Problems another try would not solve: the site fails at once.
const PERMANENT = ["redirected_offsite", "blocked", "robots_disallowed"];

const imagesOf = ({ screen, agentTiles, sections }) => [
  screen.fullPath, screen.lgPath, screen.smPath, ...agentTiles.map((t) => t.path),
  ...sections.flatMap((s) => [s.imgPath, s.smPath, ...s.agentTiles.map((t) => t.path)]),
];

// Drops images nothing points at any more. A file left behind does no harm, so
// a storage error must not undo or fail what was stored.
const dropImages = (paths) => afterCommit(() => removeShots(paths).catch((err) => console.error(`could not remove ${paths.length} old shots: ${err.message}`)));

// Stores a captured page in place of the site's earlier capture of the same
// path, in one transaction. Returns { screens, sections } (counts).
export function storePage(site, page) {
  const platforms = PLATFORMS.map(({ id }) => id).filter((id) => page.screens[id]);
  return tx(async () => {
    const capturedAt = new Date().toISOString();
    const row = await insertPage({ siteId: site.id, url: page.url, path: page.path, pattern: page.pattern, title: page.title || null, capturedAt });
    const stale = await deleteScreensForPage(row.id);
    let sections = 0;
    for (const platform of platforms) {
      const { screen, agentTiles, sections: list } = page.screens[platform];
      const { id: screenId } = await insertScreen({ ...screen, ...colorTags(screen.dominant, screen.palette), platform, siteId: site.id, pageId: row.id, capturedAt });
      await setAgentImages({ siteId: site.id, screenId, status: "full", tiles: agentTiles });
      for (const s of list) {
        await insertSection({ ...s, screenId, siteId: site.id });
        await setAgentImages({ siteId: site.id, sectionId: s.id, status: "full", tiles: s.agentTiles });
      }
      sections += list.length;
    }
    await reindexSite(site.id);
    // The duplicate guards, for the admin's event log.
    for (const platform of platforms) {
      const { trimmed, deduped } = page.screens[platform];
      if (trimmed) await recordEvent(site.id, "capture_trimmed", { path: page.path, platform, ...trimmed });
      if (deduped?.length) await recordEvent(site.id, "section_deduped", { path: page.path, platform, sections: deduped });
    }
    const fresh = new Set(platforms.flatMap((id) => imagesOf(page.screens[id])));
    await dropImages(stale.filter((p) => !fresh.has(p)));
    return { screens: platforms.length, sections };
  });
}

const logCaptured = (site, page, { sections }) => recordEvent(site.id, "captured", { path: page.path, sections });

// Stores a subpage of a site.
export function storeSubpage(site, page) {
  return tx(async () => {
    const stored = await storePage(site, page);
    await logCaptured(site, page, stored);
    return stored;
  });
}

// Stores a site's home page and marks the site captured.
export function storeHome(site, page) {
  return tx(async () => {
    const stored = await storePage(site, page);
    const { dominant, palette } = page.screens.desktop.screen;
    const [toneA, toneB] = tonesOf(dominant, palette);
    await upsertSite({ domain: site.domain, url: page.url, status: "captured", capturedAt: new Date().toISOString(), toneA, toneB, palette, lastError: null });
    await logCaptured(site, page, stored);
    return stored;
  });
}

// Records a failed home capture; `err` is { code, message, finalUrl }. Permanent
// problems fail the site at once, others after MAX_ATTEMPTS tries; until then it
// goes to `status`. An opted-out site leaves the queue. A site that was approved
// before and now fails leaves public view.
export async function storeFailure(site, err, status) {
  const code = err.code || "error";
  const message = String(err.message).slice(0, 500);
  if (code === "optout") {
    await upsertSite({ domain: site.domain, status: "optout" });
    if (site.approved_at) await purgeSiteWhenCommitted(site.id);
    return recordEvent(site.id, "capture_skipped", { reason: code, message });
  }
  if (code === "robots_disallowed") {
    await upsertSite({ domain: site.domain, status: "failed", lastError: code });
    if (site.approved_at) await purgeSiteWhenCommitted(site.id);
    return recordEvent(site.id, "capture_skipped", { reason: code, message });
  }
  const attempts = (site.attempts ?? 0) + 1;
  const failed = PERMANENT.includes(code) || attempts >= MAX_ATTEMPTS;
  await upsertSite({
    domain: site.domain, attempts, lastError: code === "error" ? message : code, status: failed ? "failed" : status,
    ...(err.finalUrl ? { url: err.finalUrl } : {}),
  });
  if (failed && site.approved_at) await purgeSiteWhenCommitted(site.id);
  return recordEvent(site.id, "capture_failed", { code, message, attempts, url: site.url || `https://${site.domain}/` });
}

// Ends a subpage capture: logs the subpages that could not be captured
// ({ path, code, message }) and drops the pages an earlier run picked that are
// not among `paths`, so the site's pages match the current selection.
export function storeSubpagesDone(site, paths, skipped) {
  return tx(async () => {
    for (const { path, code, message } of skipped) {
      const kind = code === "optout" || code === "robots_disallowed" ? "capture_skipped" : "capture_failed";
      await recordEvent(site.id, kind, { path, code: code ?? null, message: String(message).slice(0, 500) });
    }
    const keep = new Set(["/", ...paths]);
    for (const page of await listPages(site.id)) {
      if (!keep.has(page.path)) await dropImages(await deletePage(page.id));
    }
    await reindexSite(site.id);
  });
}
