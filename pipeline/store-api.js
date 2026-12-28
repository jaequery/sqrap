// The store behind ./store.js for a machine without a database or image store
// key: everything goes through the operator API (./operator-client.js). Never
// imports lib/db.js. Sites come from claimCapture() and carry their lease; the
// server decides what a result does to them (lib/operator-capture.js).
import { put } from "@vercel/blob/client";
import { randomUUID } from "node:crypto";
import { ask, call, OperatorError, request } from "./operator-client.js";

const UPLOADS_AT_ONCE = 8;
const KNOWN_AT_ONCE = 2000;

export function apiStore(run) {
  const api = (route, body) => ask(run, "POST", route, body);
  const onSite = (site, action, body = {}) => api(`capture/${site.lease}/${action}`, body);

  /* ---------- Discovery ---------- */

  const known = (field) => async (values) => {
    const found = new Set();
    for (let i = 0; i < values.length; i += KNOWN_AT_ONCE) {
      const answer = await api("discovery/known", { [field]: values.slice(i, i + KNOWN_AT_ONCE) });
      for (const v of answer[field]) found.add(v);
    }
    return found;
  };

  /* ---------- Capture ---------- */

  async function upload({ name, upload: grant }, data) {
    if (grant.route) {
      const res = await request("PUT", `/api/operator/${grant.route}`, { run, body: data, type: "image/webp" });
      // 409: a first try did arrive, though its answer got lost.
      if (res.status !== 200 && res.status !== 409) throw new OperatorError(`could not upload ${name} (${res.status})`, { status: res.status });
      return;
    }
    try {
      await put(grant.pathname, data, { access: "private", token: grant.token, contentType: "image/webp" });
    } catch (err) {
      // As above; the server compares sizes before it uses an image.
      if (!/already exists/i.test(err.message)) throw new OperatorError(`could not upload ${name}: ${err.message}`);
    }
  }

  async function save(site, page, { files }) {
    const names = [...files.keys()];
    const grants = await onSite(site, "uploads", { files: names.map((name) => ({ name, size: files.get(name).length })) });
    const queue = [...grants.files];
    await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, async () => {
      for (let g = queue.shift(); g; g = queue.shift()) await upload(g, files.get(g.name));
    }));
    const { screens, sections } = await onSite(site, "pages", { dir: grants.dir, page });
    return { screens, sections };
  }

  return {
    knownDomains: known("domains"),
    knownSourceRefs: known("refs"),
    galleryCursor: async (name) => (await api("discovery/cursor", { name })).page,
    setGalleryCursor: (name, page) => api("discovery/cursor", { name, page }),
    addCandidate: async (candidate, source) => (await api("sites", { sites: [{ ...candidate, source }] })).results[0].result,

    // Asked before every page load; the server closes the lease when it is true.
    async isOptedOut(domain, { site, url }) {
      try {
        await onSite(site, "check", { url });
        return false;
      } catch (err) {
        if (err.code === "optout") return true;
        throw err;
      }
    },
    loadSite: (site) => site,
    // The images stay in memory until the page is complete.
    openImages() {
      const files = new Map();
      return { dir: "", files, put: (path, data) => { files.set(path, data); } };
    },
    startHome: () => {},
    saveHome: save,
    saveSubpage: save,
    failHome: (site, err) => reportFailure(site, err),
    finishSubpages: (site, paths, skipped) => onSite(site, "done", { paths, skipped }),

    /* ---------- For scripts/pipeline-cloud.js ---------- */

    // The next site of one of `kinds` ("finish", "capture"), or null.
    async claimCapture(kinds) {
      const { job } = await api("capture", { key: randomUUID(), kinds });
      return job && { kind: job.kind, maxPages: job.maxPages, site: { ...job.site, lease: job.id } };
    },
    renew: (site) => onSite(site, "check"),
    release: (site) => call(run, "POST", `capture/${site.lease}/release`, {}),
    reportFailure,
  };

  // Tells the server why a site could not be captured. When the API or an
  // upload broke down, the site is given back untouched instead; an opted-out
  // one is settled already.
  async function reportFailure(site, err) {
    if (err.code === "optout") return;
    if (err.abandon) {
      await call(run, "POST", `capture/${site.lease}/release`, {}).catch(() => {});
      return;
    }
    await onSite(site, "failed", { code: err.code ?? "error", message: String(err.message), finalUrl: err.finalUrl });
  }
}
