import { PLATFORMS, PAGE_PATTERNS, SECTION_TYPES, INDUSTRIES, COLOR_BUCKETS, THEMES, STYLES, ACCELERATORS } from "./taxonomy";
import { PLATFORM_EMOJI, PATTERN_EMOJI, SECTION_EMOJI, INDUSTRY_EMOJI, THEME_EMOJI, STYLE_EMOJI, flagEmoji } from "./taxonomy-emoji";
import { countryName, isCountryCode, regionOf } from "./regions";

// Window scroll offset per history entry key (see "Scroll restoration" in mount).
// Module-level so it survives the StrictMode remount.
const SCROLL = new Map();

// The token from a #/reset?token=… or #/verify?token=… link, taken out of the
// URL as soon as it is read. Module-level so it survives the StrictMode remount.
let linkToken = null; // { mode, token }

// Where signing in may lead besides the current view (also checked by lib/auth.js).
const RETURN_TARGETS = ["connect", "keys"];

// The largest canvas every browser draws (Safari: 16384 px a side, 16,777,216
// px in all). Returns the size to copy a w×h image at and whether it shrank.
function fitCanvas(w, h) {
  const k = Math.min(1, 16384 / w, 16384 / h, Math.sqrt(16777216 / (w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)), scaled: k < 1 };
}

// Wires the imperative renderer to the shell markup in app/page.jsx. Browser
// only; returns a cleanup that removes the listeners, observers and fetches it
// started. Data comes from the route handlers in app/api/**.
export function mount() {
  const ac = new AbortController();
  const { signal } = ac;
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Icons (inline line icons) ----------
  const ICON = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    desktop: '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M2 19h20"/>',
    mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    layers: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
    sections: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="11" width="16" height="9" rx="1.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    pattern: '<path d="M4 6h16M4 12h10M4 18h7"/>',
    industry: '<path d="M4 20V9l5 3V9l5 3V5h6v15H4Z"/>',
    external: '<path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5"/>',
    color: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.6-1.1-2.7 0-.9.7-1.6 1.7-1.6h2.1a4 4 0 0 0 4-4C20.5 6.6 16.7 3.5 12 3.5Z"/><circle cx="7.8" cy="11" r=".9"/><circle cx="10.5" cy="7.5" r=".9"/><circle cx="15" cy="7.8" r=".9"/>',
    theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z"/>',
    filters: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    board: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 8.5v7M8.5 12h7"/>',
    similar: '<path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9L12 3.5Z"/><path d="M18.5 16v4M16.5 18h4"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5Z"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  };
  const icon = (name, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

  // Color-bucket swatches are data; only accept plain hex.
  const hex = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || "") ? c : "");
  const platformLabel = (id) => PLATFORMS.find((p) => p.id === id)?.label || id;
  const outLink = (href, label, cls = "", attrs = "") => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener nofollow"${attrs}>${label}</a>`;

  // ---------- Fetch client ----------
  async function api(path, params, sig) {
    const qs = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v)).toString();
    const res = await fetch(`/api/${path}${qs ? "?" + qs : ""}`, { signal: sig });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      const err = new Error(body?.error?.message || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return body.data;
  }

  // ---------- State <-> hash ----------
  const EMPTY = { q: "", platform: "", pattern: "", section: "", industry: "", color: "", theme: "", style: "", country: "", accel: "" };
  const ALLOWED = {
    platform: PLATFORMS.map((p) => p.id), pattern: PAGE_PATTERNS, section: SECTION_TYPES, industry: INDUSTRIES,
    color: COLOR_BUCKETS.map((c) => c.id), theme: THEMES.map((t) => t.id), style: STYLES.map((s) => s.id),
    accel: ACCELERATORS.map((a) => a.id),
  };
  let state = { view: "apps", appId: null, similarId: null, boardId: null, ...EMPTY };

  function readHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const [path, query = ""] = raw.split("?");
    const params = new URLSearchParams(query);
    const parts = path.split("/").filter(Boolean);
    const next = { view: "apps", appId: null, similarId: null, boardId: null, ...EMPTY };
    if (parts[0] === "screens" || parts[0] === "sections" || parts[0] === "liked" || parts[0] === "boards") next.view = parts[0];
    else if (parts[0] === "app" && /^[\w-]{1,64}$/.test(parts[1] || "")) { next.view = "app"; next.appId = parts[1]; }
    else if (parts[0] === "similar" && /^[\w-]{1,100}$/.test(parts[1] || "")) { next.view = "similar"; next.similarId = parts[1]; }
    // #/board/<id>: one of my boards; #/b/<share id>: a public board, for anyone.
    else if (parts[0] === "board" && /^[\w-]{1,64}$/.test(parts[1] || "")) { next.view = "board"; next.boardId = parts[1]; }
    else if (parts[0] === "b" && /^[\w-]{12,64}$/.test(parts[1] || "")) { next.view = "shared"; next.boardId = parts[1]; }
    for (const k of Object.keys(EMPTY)) next[k] = params.get(k) || "";
    // `yc=1`, the older YC-only filter, is `accel=yc`.
    if (!next.accel && params.get("yc") === "1") next.accel = "yc";
    // Ignore unknown filter values rather than showing an impossible empty state.
    for (const [k, list] of Object.entries(ALLOWED)) if (!list.includes(next[k])) next[k] = "";
    if (!isCountryCode(next.country)) next.country = "";
    // A site's page only filters by platform tab and page pattern.
    if (next.view === "app") Object.assign(next, { q: "", section: "", industry: "", color: "", theme: "", style: "", country: "", accel: "" });
    // The Liked, More like this and board views take no filters.
    if (next.view === "liked" || next.view === "similar" || isBoardView(next.view)) Object.assign(next, EMPTY);
    return next;
  }

  function toHash(s) {
    const params = new URLSearchParams();
    for (const k of Object.keys(EMPTY)) if (s[k]) params.set(k, s[k]);
    const qs = params.toString();
    const path = s.view === "app" ? `app/${s.appId}` : s.view === "similar" ? `similar/${s.similarId}`
      : s.view === "board" ? `board/${s.boardId}` : s.view === "shared" ? `b/${s.boardId}` : s.view;
    return `#/${path}${qs ? "?" + qs : ""}`;
  }

  function go(patch, { replace = false } = {}) {
    const next = { ...state, ...patch };
    const hash = toHash(next);
    if (hash === location.hash) { state = next; render(); return; }
    if (replace) { history.replaceState(history.state, "", hash); state = next; render(); }
    else location.hash = hash; // hashchange renders
  }

  // The browse views draw the sentence filter; the site page and Liked do not.
  const isBrowse = (v) => v === "apps" || v === "screens" || v === "sections";
  const isBoardView = (v) => v === "boards" || v === "board" || v === "shared";
  const filtersOf = (s) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s[k]]));
  const hasFilters = (s) => Boolean(s.q.trim() || s.platform || s.pattern || s.section || s.industry || s.color || s.theme || s.style || s.country || s.accel);

  // ---------- Library meta (filter counts) ----------
  let meta = null;
  api("library/meta", null, signal).then((m) => { meta = m; renderToolbar(); }, () => {});

  // ---------- Top bar search ----------
  // At 900px and below the field hides behind #search-toggle; .search-open on the top
  // bar shows it. It stays open while a query is set.
  const topbar = $("#topbar");
  function openSearch() {
    topbar.classList.add("search-open");
    $("#search-toggle").setAttribute("aria-expanded", "true");
    $("#q").focus();
  }
  function closeSearch() {
    if ($("#q").value) return;
    topbar.classList.remove("search-open");
    $("#search-toggle").setAttribute("aria-expanded", "false");
  }

  // ---------- Toolbar ----------
  // On the browse views the headline is the filter: "Show me [Pricing ▾] pages
  // from [AI ▾] sites, on [desktop ▾]". Each chip opens a menu; the secondary
  // facets wait behind "+ color" chips on a row under it until they are set.
  let openMenu = null;
  // A color bucket's dot; the color is data from lib/taxonomy.js, not a theme token.
  const swatch = (o) => (o?.swatch ? `<span class="swatch" style="background:${hex(o.swatch)}"></span>` : "");
  const EMOJI = { platform: PLATFORM_EMOJI, pattern: PATTERN_EMOJI, section: SECTION_EMOJI, industry: INDUSTRY_EMOJI, theme: THEME_EMOJI, style: STYLE_EMOJI };
  const mark = (key, o) => {
    if (o?.swatch) return swatch(o);
    const e = key === "country" ? flagEmoji(o?.value) : EMOJI[key]?.[o?.value];
    return e ? `<span class="emo" aria-hidden="true">${e}</span>` : "";
  };
  const caret = '<span class="caret" aria-hidden="true">▾</span>';

  // The trailing slot of a menu item: its count, or a check once it is the selected one.
  const menuEnd = (checked, count) => (checked ? icon("check", "i check") : count != null ? `<small>${count}</small>` : "");

  // Options may carry a `swatch` and a `group` (a heading shown when it changes).
  // Every item has an icon slot (empty for "Any …") so the labels line up.
  function menuHtml(key, label, options) {
    const val = state[key];
    const shown = meta && !["pattern", "section", "industry"].includes(key) ? options.filter((o) => o.count || o.value === val) : options;
    let group = null;
    const item = (o) => {
      const head = o.group && o.group !== group ? `<div class="menu-group" role="presentation">${esc((group = o.group))}</div>` : "";
      return head + `<button role="menuitemradio" aria-checked="${val === o.value}" data-set="${key}" data-val="${esc(o.value)}"><span class="lbl"><span class="ico">${mark(key, o)}</span>${esc(o.label)}</span>${menuEnd(val === o.value, o.count)}</button>`;
    };
    return `<div class="menu" role="menu" aria-label="${label}">` +
      `<button role="menuitemradio" aria-checked="${!val}" data-set="${key}" data-val=""><span class="lbl"><span class="ico"></span>Any ${label.toLowerCase()}</span>${menuEnd(!val)}</button>` +
      `<div class="menu-sep" role="separator"></div>` +
      shown.map(item).join("") +
      `</div>`;
  }

  const facet = (key, list) => meta?.[key] || list.map((v) => (typeof v === "object" ? { value: v.id, label: v.label, swatch: v.swatch } : { value: v, label: v }));
  // Countries come only from the library meta (those with public sites), grouped by region.
  function countryOptions() {
    const list = meta?.countries || [];
    const opts = list.map((c) => ({ ...c, group: c.region }));
    if (state.country && !list.some((c) => c.value === state.country)) {
      opts.push({ value: state.country, label: countryName(state.country), group: regionOf(state.country), count: 0 });
    }
    return opts;
  }
  // `lower` values read lowercase inside the sentence ("on desktop", "in dark mode", "in a minimal style").
  const FACET = {
    platform: { label: "Platform", lower: true, options: () => facet("platforms", PLATFORMS) },
    pattern: { label: "Page type", options: () => facet("patterns", PAGE_PATTERNS) },
    section: { label: "Section", options: () => facet("sections", SECTION_TYPES) },
    industry: { label: "Industry", options: () => facet("industries", INDUSTRIES) },
    color: { label: "Color", lower: true, options: () => facet("colors", COLOR_BUCKETS) },
    theme: { label: "Theme", lower: true, options: () => facet("themes", THEMES) },
    style: { label: "Style", lower: true, options: () => facet("styles", STYLES) },
    country: { label: "Country", options: countryOptions },
    accel: { label: "Accelerator", options: () => facet("accelerators", ACCELERATORS) },
  };

  // A facet chip. Unset it shows `any` in --faint; a secondary facet, once set,
  // ends in a clear (×) button beside it instead of the caret.
  function chip(key, any, clearable = false) {
    const f = FACET[key];
    const val = state[key];
    const picked = val ? f.options().find((o) => o.value === val) || { value: val, label: key === "country" ? countryName(val) : val } : null;
    const text = picked ? (f.lower ? picked.label.toLowerCase() : picked.label) : any;
    const x = picked && clearable ? `<button class="chip-x" type="button" aria-label="Clear ${f.label.toLowerCase()}" data-set="${key}" data-val="">${icon("x")}</button>` : "";
    return `<span class="menu-wrap${x ? " has-x" : ""}">` +
      `<button class="chip${picked ? " is-set" : ""}" type="button" aria-haspopup="menu" aria-expanded="${openMenu === key}" aria-label="${esc(`${f.label}: ${picked ? picked.label : any}`)}" data-menu="${key}">` +
      `${mark(key, picked)}<span class="val">${esc(text)}</span>${x ? "" : caret}</button>${x}` +
      `${openMenu === key ? menuHtml(key, f.label, f.options()) : ""}</span>`;
  }
  const addChip = (key, text) =>
    `<span class="menu-wrap"><button class="chip add" type="button" aria-haspopup="menu" aria-expanded="${openMenu === key}" aria-label="Add ${FACET[key].label.toLowerCase()} filter" data-menu="${key}">+ ${text}</button>` +
    `${openMenu === key ? menuHtml(key, FACET[key].label, FACET[key].options()) : ""}</span>`;

  // The view noun ("sites", "pages", "sections") is a chip too.
  const VIEWS = [["apps", "sites", "Sites"], ["screens", "pages", "Pages"], ["sections", "sections", "Sections"]];
  const TOTAL_KEY = { apps: "sites", screens: "screens", sections: "sections" };
  function nounChip() {
    const [, noun, label] = VIEWS.find(([v]) => v === state.view);
    const menu = openMenu === "view"
      ? `<div class="menu" role="menu" aria-label="Show">` + VIEWS.map(([v, , l]) =>
        `<button role="menuitemradio" aria-checked="${state.view === v}" data-view="${v}"><span class="lbl">${l}</span>${menuEnd(state.view === v, meta?.totals[TOTAL_KEY[v]])}</button>`).join("") + `</div>`
      : "";
    return `<span class="menu-wrap"><button class="chip noun" type="button" aria-haspopup="menu" aria-expanded="${openMenu === "view"}" aria-label="Show: ${label}" data-menu="view"><span class="val">${noun}</span>${caret}</button>${menu}</span>`;
  }

  function sentence() {
    const v = state.view;
    const lead = { apps: "industry", screens: "pattern", sections: "section" }[v];
    const words = [`Show me ${chip(lead, "all")}&nbsp;${nounChip()}`];
    if (v !== "apps") words.push(`from&nbsp;${chip("industry", "any")} sites,`);
    words.push(`on&nbsp;${chip("platform", "any device")}`);
    const adds = [];
    const extra = (key, show, before, after, add) => {
      if (!show) return;
      if (state[key]) words.push(`${before}&nbsp;${chip(key, "", true)}${after}`);
      else adds.push(addChip(key, add));
    };
    extra("pattern", v === "apps", "with a", " page", "page type");
    extra("pattern", v === "sections", "on", " pages", "page type");
    extra("section", v !== "sections", "with a", " section", "section");
    extra("color", true, "in", "", "color");
    extra("theme", true, "in", " mode", "theme");
    extra("style", true, "in a", " style", "style");
    extra("country", true, "from", "", "country");
    extra("accel", true, "by", " companies", "accelerator");
    if (state.q.trim()) {
      words.push(`matching&nbsp;<span class="menu-wrap has-x"><button class="chip is-set" type="button" aria-label="Search: ${esc(state.q.trim())}" data-action="search"><span class="val">“${esc(state.q.trim())}”</span></button>` +
        `<button class="chip-x" type="button" aria-label="Clear search" data-action="clear-q">${icon("x")}</button></span>`);
    }
    if (adds.length) words.push(`<span class="adds">${adds.join("")}</span>`);
    return `<div class="sentence" role="group" aria-label="Filter the library">${words.join(" ")}</div>`;
  }

  const NOUNS = { apps: ["site", "sites"], screens: ["page", "pages"], sections: ["section", "sections"] };
  let listTotal = null;
  const countText = () => (listTotal == null
    ? "Every screenshot links back to its source"
    : `${listTotal} ${NOUNS[state.view][listTotal === 1 ? 0 : 1]} · every screenshot links back to its source`);
  function updateCount() { const c = $("#toolbar .count"); if (c) c.textContent = countText(); }

  // Keep an open menu on screen: it is centred under its chip and nudged in from
  // the window edges. Phones show it as a bottom sheet instead (CSS).
  function fitMenu() {
    const m = $("#toolbar .menu");
    if (!m || matchMedia("(max-width: 640px)").matches) return;
    const r = m.getBoundingClientRect(), pad = 16;
    const dx = r.left < pad ? pad - r.left : r.right > innerWidth - pad ? innerWidth - pad - r.right : 0;
    if (dx) m.style.marginLeft = `${dx}px`;
  }

  function renderToolbar() {
    const tb = $("#toolbar");
    tb.classList.toggle("is-sentence", isBrowse(state.view));
    $("#agent-note").hidden = !isBrowse(state.view);
    $("#film-hero").hidden = state.view !== "apps" || hasFilters(state);
    // The site page draws its own controls under its header (drawDetail); Liked and boards have none.
    if (!isBrowse(state.view)) { tb.innerHTML = ""; return; }
    tb.innerHTML = sentence() +
      `<p class="sentence-sub"><span class="count">${countText()}</span>` +
      (hasFilters(state) ? `<button class="clear-link" type="button" data-action="reset">Clear</button>` : "") +
      `</p>`;
    fitMenu();
  }

  // ---------- Saved designs (likes) ----------
  // A save is keyed like the server's like target: "site:<site id>", or
  // "page:<page id>:<platform>" for one page screenshot. `likes` holds the
  // signed-in account's keys; every Save button carries its key in data-like
  // and is repainted in place when it changes.
  let likes = new Set();
  const siteKey = (id) => `site:${id}`;
  const pageKey = (sc) => (sc.pageId ? `page:${sc.pageId}:${sc.platform}` : null);
  const LIKE_LABEL = (on) => (on ? "Saved" : "Save");
  // A heart over the card's frame; `chip` draws a labelled .chip instead, and
  // `cls` replaces the icon-only button's class.
  function likeButton(key, siteId, name, { chip = "", cls: base = "like" } = {}) {
    const on = likes.has(key);
    const cls = chip ? `chip like-chip ${chip}` : base;
    return `<button class="${cls}" type="button" data-like="${esc(key)}" data-site="${esc(siteId)}" aria-pressed="${on}" aria-label="Save ${esc(name)}"${chip ? "" : ` title="${LIKE_LABEL(on)}"`}>` +
      `${icon("heart")}${chip ? `<span class="lbl">${LIKE_LABEL(on)}</span>` : ""}</button>`;
  }
  // "Add to board": opens the board menu (toggleBoardMenu) for the same key.
  function boardButton(key, siteId, name, { chip = "", cls: base = "board-btn" } = {}) {
    const cls = chip ? `chip board-chip ${chip}` : base;
    return `<button class="${cls}" type="button" data-board-for="${esc(key)}" data-site="${esc(siteId)}" aria-haspopup="menu" aria-expanded="false" aria-label="Add ${esc(name)} to a board"${chip ? "" : ' title="Add to board"'}>` +
      `${icon("board")}${chip ? '<span class="lbl">Board</span>' : ""}</button>`;
  }
  function paintLikes() {
    for (const b of document.querySelectorAll("[data-like]")) {
      const on = likes.has(b.dataset.like);
      b.setAttribute("aria-pressed", String(on));
      const lbl = b.querySelector(".lbl");
      if (lbl) lbl.textContent = LIKE_LABEL(on);
      else b.title = LIKE_LABEL(on);
    }
  }

  // ---------- Cards ----------
  const altOf = (it) => `${it.siteName} — ${it.pattern || it.type || "page"} (${platformLabel(it.platform)})`;
  const thumb = (it) => `<img src="${esc(it.sm)}" srcset="${esc(it.sm)} 1x, ${esc(it.lg)} 2x" alt="${esc(altOf(it))}" loading="lazy" decoding="async">`;

  // A hairline frame with the shot edge to edge, then one caption line:
  // the bold lead, then muted details. The source domain is always among them.
  // `out` is trusted HTML (the domain link) appended as the last detail.
  // `badge` is trusted HTML (acceleratorBadges) right after the lead.
  const caption = (lead, rest, out = "", badge = "") => `<div class="cap"><b>${esc(lead)}</b>${badge && ` ${badge}`}${rest.filter(Boolean).map((t) => ` · ${esc(t)}`).join("")}${out && ` · ${out}`}</div>`;
  const frame = (it) => `<div class="frame${it.platform === "mobile" ? " is-mobile" : ""}">${thumb(it)}</div>`;
  // The caption's domain links out to the real site. A link can't sit inside the
  // card's own link or button, so cards with one are a wrapper: .card-main covers
  // the whole card and .cap-out is layered above it.
  // data-site lets click tracking tie the outbound click to its site.
  const domainLink = (it, siteId) => outLink(it.url || `https://${it.domain}/`, `${esc(it.domain)}${icon("external", "i ext")}`, "cap-out", ` data-site="${esc(siteId)}"`);

  // "YC W26", "Techstars 2025", "F.inc", "Speedrun SR007" after the name of an
  // accelerator company's site, one per program in taxonomy order, each linking
  // to the company's page on that program's site. Text in Sqrap's own .badge
  // style: never a program's logo or color.
  const acceleratorBadges = (site) => (site.accelerators || []).map((a) => (a.url
    ? outLink(a.url, esc(a.label), "badge accel-badge", ` title="${esc(site.name)} on ${esc(a.name)}" aria-label="${esc(a.label)}: ${esc(site.name)} on ${esc(a.name)}"`)
    : `<span class="badge accel-badge" title="${esc(a.name)}">${esc(a.label)}</span>`)).join(" ");

  // "More like this" over a card's frame, top right (left of the heart when there
  // is one), for items with an image embedding: sections and home-page screens.
  const similarHref = (it) => `#/similar/${encodeURIComponent(it.id)}`;
  const similarButton = (it) => (it.similar
    ? `<a class="more-like" href="${esc(similarHref(it))}" aria-label="More like this: ${esc(it.siteName)} ${esc(it.type || it.pattern || "page")}" title="More like this">${icon("similar")}</a>`
    : "");

  // `extra` is trusted HTML laid over the card (the board view's remove button).
  function siteCard(site, extra = "") {
    const shot = site.cover.desktop || site.cover.mobile;
    const href = toHash({ ...EMPTY, view: "app", appId: site.id, platform: state.platform, pattern: state.pattern });
    return `<div class="card">
      <a class="card-main" href="${esc(href)}" aria-label="${esc(site.name)}, ${esc(site.domain)}${site.industry ? ", " + esc(site.industry) : ""}">
        ${shot ? frame(shot) : '<div class="frame is-mobile"></div>'}
      </a>
      ${likeButton(siteKey(site.id), site.id, site.name)}
      ${boardButton(siteKey(site.id), site.id, site.name)}${extra}
      ${caption(site.name, [site.industry], domainLink(site, site.id), acceleratorBadges(site))}
    </div>`;
  }

  // On a site's own page (showSite false) the site is implied, so the caption leads with the pattern.
  function screenCard(sc, i, showSite = true, extra = "") {
    const name = `${sc.siteName} ${sc.pattern || "page"}`;
    const like = (pageKey(sc) ? likeButton(pageKey(sc), sc.siteId, name) + boardButton(pageKey(sc), sc.siteId, name) : "") + extra;
    if (!showSite) {
      return `<div class="card">
      <button class="card-main" type="button" data-shot="${i}" aria-label="${esc([sc.pattern || "Other", sc.path].filter(Boolean).join(", "))}">${frame(sc)}</button>
      ${like}${similarButton(sc)}
      ${caption(sc.pattern || "Other", [sc.path])}
    </div>`;
    }
    return `<div class="card">
      <button class="card-main" type="button" data-shot="${i}" aria-label="${esc(sc.siteName)}, ${esc(sc.pattern || "Page")}, ${esc(sc.domain)}">${frame(sc)}</button>
      ${like}${similarButton(sc)}
      ${caption(sc.siteName, [sc.pattern || "Page"], domainLink(sc, sc.siteId))}
    </div>`;
  }

  // Section crops keep their own aspect: full width, centred on --chip, cropped from the top when tall.
  // `withDomain` adds the source domain link to the caption (More like this).
  function sectionCard(x, i, showSite = true, withDomain = false) {
    const cap = showSite ? caption(x.siteName, [x.type || "Section"], withDomain ? domainLink(x, x.siteId) : "") : caption(x.type || "Section", [x.path]);
    const frameHtml = `<div class="frame is-section"><img src="${esc(x.sm)}" srcset="${esc(x.sm)} 1x, ${esc(x.img)} 2x" width="${x.width}" height="${x.height}" alt="${esc(altOf(x))}" loading="lazy" decoding="async"></div>`;
    if (!x.similar && !withDomain) return `<button class="card" type="button" data-shot="${i}">${frameHtml}${cap}</button>`;
    return `<div class="card">
      <button class="card-main" type="button" data-shot="${i}" aria-label="${esc(x.siteName)}, ${esc(x.type || "Section")}${showSite ? `, ${esc(x.domain)}` : ""}">${frameHtml}</button>
      ${similarButton(x)}
      ${cap}
    </div>`;
  }

  // ---------- States ----------
  function emptyState() {
    return `<div class="empty"><h2>No matches</h2><p>Nothing fits “${esc(state.q.trim() || "these filters")}”. Try a different pattern or clear your filters.</p><button class="chip" type="button" data-action="reset">${icon("reset")}Clear filters</button></div>`;
  }
  const emptyLibrary = () => `<div class="empty"><h2>No sites yet</h2><p>Run <code>npm run pipeline</code> to fill the library.</p></div>`;
  const errorState = (err) => `<div class="empty"><h2>Couldn’t load the library</h2><p>${esc(err.message)}</p><button class="chip" type="button" data-action="retry">${icon("reset")}Try again</button></div>`;

  // A search with fewer than `below` keyword results also asks for the closest
  // matches by meaning, once typing has paused for `pauseMs`; `q` must have
  // minQ to maxQ characters (app/api/related/route.js).
  const RELATED = { below: 6, pauseMs: 400, minQ: 3, maxQ: 100 };

  const SKEL = '<div class="card"><div class="frame skel"></div></div>';
  const LISTS = {
    apps: { path: "sites", grid: "app-grid", card: (it) => siteCard(it), skel: SKEL, n: 8 },
    screens: { path: "screens", grid: "screen-grid", card: (it, i) => screenCard(it, i), skel: SKEL, n: 12 },
    sections: { path: "sections", grid: "screen-grid section-grid", card: (it, i) => sectionCard(it, i), skel: SKEL, n: 12 },
  };

  // ---------- Views ----------
  let items = []; // what the lightbox steps through, in on-screen order
  let viewCtl = null;
  let detail = null; // the last site fetched for #/app/<id>
  let similarSitesOf = null; // { id, items }: its "Similar sites" (/api/similar-sites)
  let retryMore = null; // loads the next batch of the current list

  // Infinite scroll: the first batch replaces the skeletons, then each time the
  // sentinel below the grid nears the viewport the next cursor batch is appended.
  // A change of view or filter aborts `sig`, so a stale batch never appends.
  function renderList(sig) {
    const L = LISTS[state.view];
    const view = $("#view");
    const filters = filtersOf(state);
    const skel = (n) => L.skel.repeat(n);
    let next = null, busy = false, observer = null, grid = null, sentinel = null;
    view.innerHTML = `<div class="${L.grid}" aria-busy="true">${skel(L.n)}</div>`;
    sig.addEventListener("abort", () => observer?.disconnect(), { once: true });
    // Typing re-renders the list (and aborts `sig`) on every keystroke: this
    // settles RELATED.pauseMs after the last one.
    const paused = new Promise((resolve) => {
      const t = setTimeout(resolve, RELATED.pauseMs);
      sig.addEventListener("abort", () => clearTimeout(t), { once: true });
    });

    api(L.path, filters, sig).then((data) => {
      if (sig.aborted) return;
      listTotal = data.total;
      updateCount();
      if (data.total < RELATED.below) loadRelated(data.items);
      if (!data.items.length) { view.innerHTML = hasFilters(state) ? emptyState() : emptyLibrary(); return; }
      items = data.items.slice();
      view.innerHTML = `<div class="${L.grid}">${items.map((it, i) => L.card(it, i)).join("")}</div><div class="sentinel"></div>`;
      grid = view.firstElementChild;
      sentinel = view.querySelector(".sentinel");
      next = data.next;
      watch();
    }, (err) => { if (!sig.aborted) view.innerHTML = errorState(err); });

    // "Closest matches" (/api/related): items close in meaning to `q`, under
    // the keyword results `found` (none repeated), or in place of the empty
    // state when there are none. Any failure, or nothing close enough, leaves
    // the keyword results or the empty state as they are. The count stays the
    // keyword matches'.
    function loadRelated(found) {
      const q = state.q.trim();
      if (q.length < RELATED.minQ || q.length > RELATED.maxQ) return;
      paused.then(() => (sig.aborted ? null : api("related", { ...filters, kind: L.path }, sig))).then((data) => {
        if (!data || sig.aborted) return;
        const seen = new Set(found.map((it) => it.id));
        const more = data.items.filter((it) => !seen.has(it.id));
        if (!more.length) return;
        const start = items.length;
        items.push(...more);
        const html = `<h2 class="group-title">Closest matches</h2><div class="${L.grid}">${more.map((it, i) => L.card(it, start + i)).join("")}</div>`;
        if (found.length) view.insertAdjacentHTML("beforeend", html);
        else view.innerHTML = `<p class="attribution">No exact matches for “${esc(q)}”.</p>${html}`;
      }).catch(() => {});
    }

    // Re-observing fires again if the sentinel is still in view after a batch.
    function watch() {
      observer?.disconnect();
      if (!next) { sentinel.remove(); return; }
      observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); }, { rootMargin: "1200px 0px" });
      observer.observe(sentinel);
    }

    function loadMore() {
      if (busy || !next || sig.aborted) return;
      busy = true;
      observer.disconnect();
      sentinel.innerHTML = "";
      grid.insertAdjacentHTML("beforeend", skel(L.n).replaceAll('class="card"', 'class="card is-loading"'));
      const clearSkel = () => grid.querySelectorAll(".is-loading").forEach((el) => el.remove());
      api(L.path, { ...filters, cursor: next }, sig).then((data) => {
        if (sig.aborted) return;
        clearSkel();
        const start = items.length;
        items.push(...data.items);
        grid.insertAdjacentHTML("beforeend", data.items.map((it, i) => L.card(it, start + i)).join(""));
        next = data.next;
        busy = false;
        watch();
      }, () => {
        if (sig.aborted) return;
        clearSkel();
        busy = false;
        sentinel.innerHTML = `<button class="chip" type="button" data-action="more">${icon("reset")}Couldn’t load more — try again</button>`;
      });
    }
    retryMore = loadMore;
  }

  // The detail page shows one platform at a time; default to desktop when the site has it.
  function detailPlatform(site) {
    if (state.platform && site.screens.some((s) => s.platform === state.platform)) return state.platform;
    return site.screens.some((s) => s.platform === "desktop") ? "desktop" : "mobile";
  }

  function renderDetail(sig) {
    const view = $("#view");
    loadSimilarSites(sig);
    if (detail?.id === state.appId) { drawDetail(detail); return; }
    view.innerHTML = `<div class="site-head" aria-busy="true"><div class="skel-line"></div></div><div class="screen-grid" aria-busy="true">${LISTS.screens.skel.repeat(8)}</div>`;
    api(`sites/${encodeURIComponent(state.appId)}`, null, sig).then((site) => {
      if (sig.aborted) return;
      detail = site;
      drawDetail(site);
    }, (err) => {
      if (sig.aborted) return;
      // Unknown or no-longer-public site: fall back to the browse view.
      if (err.status === 404) go({ view: "apps", appId: null, pattern: "" }, { replace: true });
      else view.innerHTML = errorState(err);
    });
  }

  // "Similar sites" at the bottom of the site page: other public sites ranked by
  // their text vector. Hidden when the site has none yet, there are no results
  // or the request fails; drawDetail repaints it from the cache.
  function loadSimilarSites(sig) {
    const id = state.appId;
    if (similarSitesOf?.id === id) return;
    api("similar-sites", { id, limit: 12 }, sig).then((data) => {
      if (sig.aborted || state.appId !== id) return;
      similarSitesOf = { id, items: data.items };
      const box = $("#view .similar-sites");
      if (box) box.outerHTML = similarSitesHtml();
    }, () => {});
  }
  function similarSitesHtml() {
    const list = similarSitesOf?.id === state.appId ? similarSitesOf.items : [];
    return `<section class="similar-sites"${list.length ? "" : " hidden"}>${list.length
      ? `<h2 class="group-title">Similar sites</h2><div class="app-grid">${list.map((s) => siteCard(s)).join("")}</div>` : ""}</section>`;
  }

  function drawDetail(site) {
    const platform = detailPlatform(site);
    const screens = site.screens.filter((s) => s.platform === platform && (!state.pattern || (s.pattern || "Other") === state.pattern));
    const sections = site.sections.filter((x) => x.platform === platform && (!state.pattern || (x.pattern || "Other") === state.pattern));
    // Pages grouped by pattern, in taxonomy order.
    const rank = (s) => PAGE_PATTERNS.indexOf(s.pattern || "Other");
    const pages = screens.slice().sort((a, b) => rank(a) - rank(b));
    items = [...pages, ...sections];
    let i = 0;
    const date = site.capturedAt ? new Date(site.capturedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
    const emo = (e) => (e ? `<span class="emo" aria-hidden="true">${e}</span>` : "");
    const country = isCountryCode(site.country) ? `${emo(flagEmoji(site.country))}${esc(countryName(site.country))}` : esc(site.country || "");
    // Desktop | Mobile for the platforms the site has, then the patterns present on that platform.
    const present = PAGE_PATTERNS.filter((p) => site.screens.some((s) => s.platform === platform && (s.pattern || "Other") === p));
    const patternChip = (p, label) => `<button class="chip" type="button" aria-pressed="${state.pattern === p}" data-set="pattern" data-val="${esc(p)}">${p ? emo(PATTERN_EMOJI[p]) : ""}${esc(label)}</button>`;
    const view = $("#view");
    // Re-rendering replaces the controls: keep keyboard focus on the one that was pressed.
    const had = view.contains(document.activeElement) ? document.activeElement.closest("[data-set]") : null;
    view.innerHTML = `
      <button class="back" type="button" data-action="back">${icon("back")}All sites</button>
      <header class="site-head">
        <div class="site-title"><h1>${esc(site.name)}</h1>${acceleratorBadges(site)}</div>
        ${site.tagline ? `<p class="tagline">${esc(site.tagline)}</p>` : ""}
        <div class="site-actions">
          ${outLink(site.url, `<span>Visit ${esc(site.domain)}</span>${icon("external", "i ext")}`, "visit-btn")}
          ${likeButton(siteKey(site.id), site.id, site.name, { cls: "round-btn" })}
          ${boardButton(siteKey(site.id), site.id, site.name, { cls: "round-btn" })}
        </div>
        <div class="site-facts">
          ${site.industry ? `<span class="chip">${emo(INDUSTRY_EMOJI[site.industry])}${esc(site.industry)}</span>` : ""}
          ${(site.style || []).map((st) => STYLES.find((s) => s.id === st)).filter(Boolean).map((s) => `<span class="chip">${emo(STYLE_EMOJI[s.id])}${esc(s.label)}</span>`).join("")}
          ${site.country ? `<span class="chip">${country}</span>` : ""}
          <span class="chip">${site.pages.length} ${site.pages.length === 1 ? "page" : "pages"}</span>
        </div>
      </header>
      <div class="site-controls">
        <div class="seg" role="group" aria-label="Platform">${PLATFORMS.filter((p) => site.screens.some((s) => s.platform === p.id)).map((p) =>
          `<button type="button" aria-pressed="${platform === p.id}" data-set="platform" data-val="${p.id}">${esc(p.label)}</button>`).join("")}</div>
        <div class="site-patterns" role="group" aria-label="Page type">${patternChip("", "All pages")}${present.map((p) => patternChip(p, p)).join("")}</div>
      </div>
      <p class="attribution">Screenshots captured ${esc(date)} from ${outLink(site.url, esc(site.domain))}.</p>
      <div class="screen-grid">${pages.map((sc) => screenCard(sc, i++, false)).join("")}</div>
      ${sections.length ? `<h2 class="group-title">Sections</h2><div class="screen-grid section-grid">${sections.map((x) => sectionCard(x, i++, false)).join("")}</div>` : ""}
      ${similarSitesHtml()}`;
    if (had) view.querySelector(`[data-set="${had.dataset.set}"][data-val="${CSS.escape(had.dataset.val)}"]`)?.focus();
  }

  // #/liked: the account's saved sites, then its saved pages, newest save first.
  // Un-saving here keeps the card on screen (press again to undo) until the next visit.
  function renderLiked(sig) {
    const view = $("#view");
    const head = (sub) => `<header class="site-head liked-head"><h1>Liked</h1><p class="tagline">${sub}</p></header>`;
    if (!accountLoaded) { view.innerHTML = head("&nbsp;") + `<div class="screen-grid" aria-busy="true">${SKEL.repeat(8)}</div>`; return; }
    if (!account) {
      view.innerHTML = `<div class="empty"><h2>Sign in to see what you saved</h2><p>Press the heart on any site or page to save it. Your saves are kept here.</p><a class="chip" href="#/signin">Sign in</a></div>`;
      return;
    }
    view.innerHTML = head("Sites and pages you saved") + `<div class="screen-grid" aria-busy="true">${SKEL.repeat(8)}</div>`;
    api("likes/items", null, sig).then((data) => {
      if (sig.aborted) return;
      if (!data.sites.length && !data.screens.length) {
        view.innerHTML = `<div class="empty"><h2>Nothing saved yet</h2><p>Press the heart on any site or page and it shows up here.</p><button class="chip" type="button" data-action="back">${icon("grid")}Browse sites</button></div>`;
        return;
      }
      items = data.screens.slice();
      const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
      view.innerHTML = head(esc([data.sites.length && n(data.sites.length, "site", "sites"), data.screens.length && n(data.screens.length, "page", "pages")].filter(Boolean).join(" · "))) +
        (data.sites.length ? `<h2 class="group-title">Sites</h2><div class="app-grid">${data.sites.map(siteCard).join("")}</div>` : "") +
        (data.screens.length ? `<h2 class="group-title">Pages</h2><div class="screen-grid">${items.map((sc, i) => screenCard(sc, i)).join("")}</div>` : "");
    }, (err) => { if (!sig.aborted) view.innerHTML = errorState(err); });
  }

  // #/similar/<id>: the section or home-page screen <id> on top, with its source
  // domain, then the most similar ones from other public sites (/api/similar).
  // Everything opens in the lightbox: the source first, then the results.
  function renderSimilar(sig) {
    const view = $("#view");
    const head = (sub) => `<button class="back" type="button" data-action="back">${icon("back")}All sites</button>
      <header class="site-head similar-head"><h1>More like this</h1><p class="tagline">${sub}</p></header>`;
    view.innerHTML = head("&nbsp;") + `<div class="screen-grid" aria-busy="true">${SKEL.repeat(8)}</div>`;
    api("similar", { id: state.similarId }, sig).then((data) => {
      if (sig.aborted) return;
      const src = data.source;
      const srcIsSection = src.img !== undefined;
      const isSections = data.kind === "sections";
      items = [src, ...data.items];
      const what = srcIsSection ? `${esc(src.type || "Section")} section` : `${esc(src.pattern || "Home")} page`;
      const card = (it, i) => (it.img !== undefined ? sectionCard(it, i, true, true) : screenCard(it, i));
      view.innerHTML = head(`${what} from ${esc(src.siteName)}, ${outLink(src.url || `https://${src.domain}/`, esc(src.domain), "", ` data-site="${esc(src.siteId)}"`)}`) +
        `<div class="similar-source${srcIsSection ? " is-section" : ""}">${card({ ...src, similar: false }, 0)}</div>` +
        `<h2 class="group-title">Similar ${isSections ? "sections" : "pages"} from other sites</h2>` +
        (data.items.length
          ? `<div class="screen-grid${isSections ? " section-grid" : ""}">${data.items.map((it, i) => card(it, i + 1)).join("")}</div>`
          : `<div class="empty"><p>No similar ${isSections ? "sections" : "pages"} from other sites yet.</p></div>`);
    }, (err) => {
      if (sig.aborted) return;
      // Unknown, no-longer-public or not-embedded item: fall back to the browse view.
      if (err.status === 404) go({ view: "apps", similarId: null }, { replace: true });
      else view.innerHTML = errorState(err);
    });
  }

  // ---------- Boards ----------
  // #/boards: my boards. #/board/<id>: one of mine, to rename, share, delete or
  // trim. #/b/<share id>: a public board, read-only, for anyone. A board that is
  // not mine, private or gone falls back to the browse view, the same way an
  // unknown one does.
  let board = null; // the open #/board/<id> or #/b/<share id>: { board, sites, screens }
  let boardEdit = null; // "rename" or "delete" while that inline form is open
  const count = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const browse = () => go({ view: "apps", appId: null, boardId: null }, { replace: true });

  // JSON mutations for the board routes; throws an Error with .status and the server's message.
  async function send(path, method, body = {}) {
    const res = await fetch(`/api/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      const err = new Error(json?.error?.message || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json.data;
  }

  // A lapsed session on a board request: forget the account and ask to sign in again.
  function sessionLapsed() {
    account = null;
    renderAccount();
    accountChanged();
    location.hash = "#/signin";
  }

  const newBoardForm = (id) => `<form class="inline-form" id="${id}" data-form="board-new" novalidate>` +
    `<input name="name" type="text" maxlength="60" autocomplete="off" placeholder="Board name, e.g. Pricing pages" aria-label="Board name" required>` +
    `<button class="btn-primary" type="submit">Create board</button><p class="form-status" role="status"></p></form>`;

  function renderBoards(sig) {
    const view = $("#view");
    const head = (sub) => `<header class="site-head liked-head"><h1>Boards</h1><p class="tagline">${sub}</p></header>`;
    if (!accountLoaded) { view.innerHTML = head("&nbsp;") + `<div class="app-grid" aria-busy="true">${SKEL.repeat(4)}</div>`; return; }
    if (!account) {
      view.innerHTML = `<div class="empty"><h2>Sign in to see your boards</h2><p>Boards collect sites and pages under a name, like “Pricing pages”. Make as many as you want and share any of them with a link.</p><a class="chip" href="#/signin">Sign in</a></div>`;
      return;
    }
    view.innerHTML = head("&nbsp;") + `<div class="app-grid" aria-busy="true">${SKEL.repeat(4)}</div>`;
    api("boards", null, sig).then(({ boards }) => {
      if (sig.aborted) return;
      const card = (b) => `<a class="card board-card" href="#/board/${esc(b.id)}" aria-label="${esc(b.name)}, ${count(b.count, "design", "designs")}${b.isPublic ? ", public" : ""}">
        <div class="frame${b.cover?.platform === "mobile" ? " is-mobile" : ""}${b.cover ? "" : " is-empty"}">${b.cover ? `<img src="${esc(b.cover.sm)}" alt="" loading="lazy" decoding="async">` : icon("board")}</div>
        ${caption(b.name, [count(b.count, "design", "designs"), b.isPublic ? "Public" : ""])}</a>`;
      view.innerHTML = head(boards.length ? count(boards.length, "board", "boards") : "Collect sites and pages under a name, then share a board with a link.") +
        `<div class="board-new">${newBoardForm("board-new-form")}</div>` +
        (boards.length ? `<div class="app-grid board-grid">${boards.map(card).join("")}</div>`
          : `<div class="empty"><h2>No boards yet</h2><p>Create one here, or press the board button on any site or page.</p></div>`);
    }, (err) => { if (!sig.aborted) view.innerHTML = errorState(err); });
  }

  function renderBoard(sig) {
    const view = $("#view");
    boardEdit = null;
    if (!accountLoaded) { view.innerHTML = `<div class="site-head" aria-busy="true"><div class="skel-line"></div></div>`; return; }
    if (!account) { browse(); return; }
    board = null; // always ask the server: the account may have changed since the last visit
    view.innerHTML = `<div class="site-head" aria-busy="true"><div class="skel-line"></div></div><div class="screen-grid" aria-busy="true">${SKEL.repeat(8)}</div>`;
    api(`boards/${encodeURIComponent(state.boardId)}`, null, sig).then((data) => {
      if (sig.aborted) return;
      board = data;
      drawBoard();
    }, (err) => {
      if (sig.aborted) return;
      if (err.status === 404 || err.status === 401) browse();
      else view.innerHTML = errorState(err);
    });
  }

  const shareUrl = (b) => `${location.origin}/#/b/${b.shareId}`;
  const designCount = (d) => [d.sites.length && count(d.sites.length, "site", "sites"), d.screens.length && count(d.screens.length, "page", "pages")].filter(Boolean).join(" · ") || "Empty";

  function drawBoard() {
    const b = board.board;
    const view = $("#view");
    items = board.screens.slice();
    const remove = (key, siteId, name) => `<button class="board-remove" type="button" data-board-remove="${esc(key)}" data-site="${esc(siteId)}" aria-label="Remove ${esc(name)} from this board" title="Remove from board">${icon("x")}</button>`;
    const edit = boardEdit === "rename"
      ? `<form class="inline-form" data-form="board-rename" novalidate><input name="name" type="text" maxlength="60" autocomplete="off" value="${esc(b.name)}" aria-label="Board name" required>` +
        `<button class="btn-primary" type="submit">Save</button><button class="chip" type="button" data-action="board-cancel">Cancel</button><p class="form-status" role="status"></p></form>`
      : boardEdit === "delete"
        ? `<div class="inline-form board-confirm" role="group" aria-label="Delete board"><p>Delete “${esc(b.name)}”? The board goes away; the designs stay in the library and in Liked.</p>` +
          `<button class="btn-primary" type="button" data-action="board-delete-yes">Delete board</button><button class="chip" type="button" data-action="board-cancel">Cancel</button><p class="form-status" role="status"></p></div>`
        : "";
    view.innerHTML = `
      <a class="back" href="#/boards">${icon("back")}All boards</a>
      <header class="site-head">
        <h1>${esc(b.name)}</h1>
        <p class="tagline">${esc(designCount(board))} · ${b.isPublic ? "Public: anyone with the link can view it" : "Private: only you can see it"}</p>
        <div class="site-facts">
          <button class="chip chip-outline" type="button" data-action="board-rename">Rename</button>
          <button class="chip chip-outline" type="button" data-action="board-public" aria-pressed="${b.isPublic}">${b.isPublic ? "Make private" : "Make public"}</button>
          ${b.isPublic ? `<button class="chip chip-outline" type="button" data-action="board-copy">Copy link</button>` : ""}
          <button class="chip chip-outline" type="button" data-action="board-delete">Delete</button>
        </div>
        ${b.isPublic ? `<p class="attribution board-link">Public link: <a href="${esc(shareUrl(b))}">${esc(shareUrl(b))}</a></p>` : ""}
        ${edit}
        <p class="form-status board-status" role="status"></p>
      </header>
      ${!board.sites.length && !board.screens.length ? `<div class="empty"><h2>This board is empty</h2><p>Press the board button on any site or page to add it here.</p><button class="chip" type="button" data-action="back">${icon("grid")}Browse sites</button></div>` : ""}
      ${board.sites.length ? `<h2 class="group-title">Sites</h2><div class="app-grid">${board.sites.map((x) => siteCard(x, remove(x.target, x.id, x.name))).join("")}</div>` : ""}
      ${board.screens.length ? `<h2 class="group-title">Pages</h2><div class="screen-grid">${items.map((sc, i) => screenCard(sc, i, true, remove(sc.target, sc.siteId, `${sc.siteName} ${sc.pattern || "page"}`))).join("")}</div>` : ""}`;
    const input = view.querySelector('[data-form="board-rename"] input');
    if (input) { input.focus(); input.select(); }
    else if (boardEdit === "delete") view.querySelector('[data-action="board-delete-yes"]')?.focus();
  }

  function renderShared(sig) {
    const view = $("#view");
    view.innerHTML = `<div class="site-head" aria-busy="true"><div class="skel-line"></div></div><div class="screen-grid" aria-busy="true">${SKEL.repeat(8)}</div>`;
    api(`boards/shared/${encodeURIComponent(state.boardId)}`, null, sig).then((data) => {
      if (sig.aborted) return;
      board = null;
      items = data.screens.slice();
      view.innerHTML = `
        <header class="site-head">
          <h1>${esc(data.board.name)}</h1>
          <p class="tagline">${esc(["A shared board", designCount(data)].join(" · "))}</p>
        </header>
        <p class="attribution">Every screenshot links to the site it was captured from.</p>
        ${!data.sites.length && !data.screens.length ? `<div class="empty"><h2>This board is empty</h2><p>Nothing on it is in the library right now.</p><button class="chip" type="button" data-action="back">${icon("grid")}Browse sites</button></div>` : ""}
        ${data.sites.length ? `<h2 class="group-title">Sites</h2><div class="app-grid">${data.sites.map((x) => siteCard(x)).join("")}</div>` : ""}
        ${data.screens.length ? `<h2 class="group-title">Pages</h2><div class="screen-grid">${items.map((sc, i) => screenCard(sc, i)).join("")}</div>` : ""}`;
    }, (err) => {
      if (sig.aborted) return;
      // Private, deleted or unknown: the same fall back, so nothing is learned.
      if (err.status === 404) browse();
      else view.innerHTML = errorState(err);
    });
  }

  // True while #/board/<id> still shows board `id` (a late answer must not redraw another view).
  const showing = (id) => state.view === "board" && state.boardId === id && board?.board.id === id;

  // The buttons on #/board/<id>.
  async function boardAction(action, btn) {
    if (state.view !== "board" || !board) return;
    const b = board.board;
    const status = (msg) => { const el = $("#view .inline-form .form-status") || $("#view .board-status"); if (el) el.textContent = msg; };
    if (action === "board-rename" || action === "board-delete") { boardEdit = boardEdit === action.slice(6) ? null : action.slice(6); drawBoard(); return; }
    if (action === "board-cancel") { boardEdit = null; drawBoard(); return; }
    if (action === "board-copy") {
      try { await navigator.clipboard.writeText(shareUrl(b)); status("Link copied"); }
      catch { status("Copy the link above"); }
      return;
    }
    btn.disabled = true;
    try {
      if (action === "board-public") {
        const { board: next } = await send(`boards/${encodeURIComponent(b.id)}`, "PATCH", { isPublic: !b.isPublic });
        if (!showing(b.id)) return;
        board.board = { ...board.board, ...next };
        drawBoard();
        status(next.isPublic ? "Public. Anyone with the link can view this board." : "Private. The link no longer opens it.");
      } else if (action === "board-delete-yes") {
        await send(`boards/${encodeURIComponent(b.id)}`, "DELETE");
        if (!showing(b.id)) return;
        board = null;
        location.hash = "#/boards";
      }
    } catch (err) {
      if (signal.aborted) return;
      btn.disabled = false;
      if (err.status === 401) sessionLapsed();
      else if (err.status === 404) browse();
      else status(err.message);
    }
  }

  async function removeFromBoard(btn) {
    if (state.view !== "board" || !board) return;
    const { boardRemove: key, site: siteId } = btn.dataset;
    const [kind, pageId, platform] = key.split(":");
    const id = board.board.id;
    btn.disabled = true;
    try {
      await send(`boards/${encodeURIComponent(id)}/items`, "POST", kind === "page" ? { siteId, pageId, platform, add: false } : { siteId, add: false });
      if (!showing(id)) return;
      board.sites = board.sites.filter((x) => x.target !== key);
      board.screens = board.screens.filter((x) => x.target !== key);
      drawBoard();
    } catch (err) {
      if (signal.aborted) return;
      btn.disabled = false;
      if (err.status === 401) sessionLapsed();
      else { const el = $("#view .board-status"); if (el) el.textContent = err.message; }
    }
  }

  // Create (on #/boards) and rename (on #/board/<id>).
  $("#view").addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-form]");
    if (!form) return;
    e.preventDefault();
    const name = form.elements.name.value.replace(/\s+/g, " ").trim();
    const status = form.querySelector(".form-status");
    if (!name) { status.textContent = "Give the board a name"; form.elements.name.focus(); return; }
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      if (form.dataset.form === "board-new") {
        const { board: b } = await send("boards", "POST", { name });
        location.hash = `#/board/${b.id}`;
      } else if (form.dataset.form === "board-rename" && board) {
        const id = board.board.id;
        const { board: next } = await send(`boards/${encodeURIComponent(id)}`, "PATCH", { name });
        if (!showing(id)) return;
        board.board = { ...board.board, ...next };
        boardEdit = null;
        drawBoard();
      }
    } catch (err) {
      if (signal.aborted) return;
      submit.disabled = false;
      if (err.status === 401) sessionLapsed();
      else status.textContent = err.message;
    }
  }, { signal });

  function renderView() {
    viewCtl?.abort();
    listTotal = null; items = []; retryMore = null;
    viewCtl = new AbortController();
    const sig = AbortSignal.any([signal, viewCtl.signal]);
    if (state.view === "app") renderDetail(sig);
    else if (state.view === "liked") renderLiked(sig);
    else if (state.view === "boards") renderBoards(sig);
    else if (state.view === "board") renderBoard(sig);
    else if (state.view === "shared") renderShared(sig);
    else if (state.view === "similar") renderSimilar(sig);
    else renderList(sig);
  }

  // ---------- Lightbox ----------
  let lbIndex = -1, lbReturn = null, lbStatusTimer = 0;
  function openLightbox(i) {
    lbReturn = document.activeElement;
    lbIndex = i;
    renderLightbox();
    $("#lightbox").hidden = false;
    document.body.style.overflow = "hidden";
    $("#lightbox [data-lb=close]").focus();
  }
  function closeLightbox() {
    closeBoardMenu();
    dropFilm();
    $("#lightbox").hidden = true;
    document.body.style.overflow = "";
    lbIndex = -1;
    if (lbReturn) lbReturn.focus();
  }
  // The home page film plays in the same viewer. It is not one of `items`, so
  // lbIndex stays -1 and the image keys do nothing while it is open.
  const filmOpen = () => Boolean($("#lightbox video"));
  let filmWatcher = null;
  function openFilm() {
    const hero = $("#film-hero");
    lbReturn = hero; // not activeElement: Safari does not focus a clicked button
    lbIndex = -1;
    const film = matchMedia("(max-width: 640px)").matches ? "sqrap-film-720-v3.mp4" : "sqrap-film-1080-v3.mp4";
    const box = $("#lightbox");
    box.setAttribute("aria-label", "Film viewer");
    box.innerHTML = `
      <div class="lb-bar"><div class="lb-title"><b>The Sqrap film</b><span>43 seconds</span></div>
        <button class="lb-btn" type="button" data-lb="close" aria-label="Close viewer">${icon("x")}</button></div>
      <div class="lb-stage is-film">
        <video class="lb-film" controls autoplay playsinline tabindex="0" width="1920" height="1080" poster="${esc(hero.querySelector("img").currentSrc)}" aria-label="The Sqrap film">
          <source src="/film/${film}" type="video/mp4">
        </video>
      </div>`;
    box.hidden = false;
    document.body.style.overflow = "hidden";
    // Tab has to reach the player's own controls, so the page behind goes inert instead of trapping the key.
    for (const el of [topbar, $(".main")]) el.inert = true;
    // Chrome keeps keys pressed inside the player's controls to itself, so the document never sees Escape there.
    if (typeof CloseWatcher === "function") {
      filmWatcher = new CloseWatcher();
      filmWatcher.addEventListener("close", closeLightbox, { signal });
    }
    const video = box.querySelector("video");
    video.focus();
    video.play().catch(() => {}); // refused autoplay leaves the controls to start it
  }
  // Removing a <video> alone can leave it playing and downloading: unload it first.
  function dropFilm() {
    const video = $("#lightbox video");
    if (!video) return;
    const watcher = filmWatcher;
    filmWatcher = null;
    watcher?.destroy();
    video.pause();
    video.replaceChildren();
    video.removeAttribute("src");
    video.load();
    $("#lightbox").innerHTML = "";
    $("#lightbox").setAttribute("aria-label", "Screenshot viewer");
    for (const el of [topbar, $(".main")]) el.inert = false;
  }
  function renderLightbox() {
    closeBoardMenu(); // its button is about to be replaced
    clearTimeout(lbStatusTimer);
    const it = items[lbIndex];
    if (!it) return closeLightbox();
    const isSection = it.img !== undefined;
    const label = [isSection ? it.type || "Section" : it.pattern || "Page", it.path, platformLabel(it.platform), `${lbIndex + 1} of ${items.length}`].filter(Boolean);
    $("#lightbox").innerHTML = `
      <div class="lb-bar"><div class="lb-title"><b>${esc(it.siteName)}</b><span>${label.map(esc).join(" · ")}</span></div>
        ${it.similar ? `<a class="chip lb-similar" href="${esc(similarHref(it))}" data-lb="similar" aria-label="More like this" title="More like this">${icon("similar")}<span>More like this</span></a>` : ""}
        ${!isSection && pageKey(it) ? likeButton(pageKey(it), it.siteId, `${it.siteName} ${it.pattern || "page"}`, { chip: "lb-like" }) +
          boardButton(pageKey(it), it.siteId, `${it.siteName} ${it.pattern || "page"}`, { chip: "lb-board" }) : ""}
        ${outLink(it.url || `https://${it.domain}/`, `<span>${esc(it.domain)}</span>${icon("external", "i ext")}`, "chip lb-link")}
        <button class="lb-btn" type="button" data-lb="download" aria-label="Download image (D)" title="Download image (D)">${icon("download")}</button>
        ${canCopyImage() ? `<button class="lb-btn" type="button" data-lb="copy" aria-label="Copy image (C)" title="Copy image (C)">${icon("copy")}</button>` : ""}
        <button class="lb-btn" type="button" data-lb="close" aria-label="Close viewer">${icon("x")}</button>
        <span class="lb-status" id="lb-status" role="status"></span></div>
      <div class="lb-stage">
        <button class="lb-btn" type="button" data-lb="prev" aria-label="Previous" ${lbIndex === 0 ? "disabled" : ""}>${icon("left")}</button>
        <div class="lb-shot ${it.platform}"><div class="lb-scroll" tabindex="0" aria-label="Full page, scrollable">
          <img src="${esc(isSection ? it.img : it.full)}" width="${it.width || ""}" height="${it.height || ""}" alt="${esc(altOf(it))}" decoding="async">
        </div></div>
        <button class="lb-btn" type="button" data-lb="next" aria-label="Next" ${lbIndex === items.length - 1 ? "disabled" : ""}>${icon("right")}</button>
      </div>`;
  }
  // Download and Copy take the image the viewer shows: a page's full shot or a
  // section crop, from the same-origin /shots route (public sites only).
  const shotUrl = (it) => (it.img !== undefined ? it.img : it.full);
  const canCopyImage = () => typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function";
  const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  // stripe.com-pricing-desktop.webp for a page, stripe.com-hero.webp for a home-page section.
  function lbFilename(it) {
    const page = it.path && it.path !== "/" ? slug(it.path) : "";
    const parts = it.img !== undefined ? [it.domain, page, it.type || "section"] : [it.domain, page || "home", it.platform];
    return `${parts.map(slug).filter(Boolean).join("-") || "sqrap"}.webp`;
  }
  // Shows feedback for `it`, unless the viewer has moved on to another item or closed.
  function lbStatus(it, text, keep = false) {
    if ($("#lightbox").hidden || items[lbIndex] !== it) return;
    clearTimeout(lbStatusTimer);
    $("#lb-status").textContent = text;
    if (!keep) lbStatusTimer = setTimeout(() => { const el = $("#lb-status"); if (el) el.textContent = ""; }, 2500);
  }
  async function fetchShot(url) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  }
  async function downloadShot() {
    const it = items[lbIndex], url = it && shotUrl(it);
    if (!url) return;
    lbStatus(it, "Downloading…", true);
    try {
      const href = URL.createObjectURL(await fetchShot(url));
      const a = document.createElement("a"); // detached, so the click tracker never sees it
      a.href = href; a.download = lbFilename(it);
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      lbStatus(it, "Downloaded");
    } catch {
      if (!signal.aborted) lbStatus(it, "Couldn’t download");
    }
  }
  // Clipboard targets (Figma included) take only image/png, so the WebP is
  // redrawn on a canvas, shrunk to fit when it is past the canvas limit. The
  // PNG goes in as a promise so Safari keeps the click's user gesture.
  async function copyShot() {
    const it = items[lbIndex], url = it && shotUrl(it);
    if (!url || !canCopyImage()) return;
    let scaled = false;
    const png = fetchShot(url).then(async (blob) => {
      let img;
      if (typeof createImageBitmap === "function") img = await createImageBitmap(blob);
      else {
        img = new Image();
        img.src = URL.createObjectURL(blob);
        try { await img.decode(); } finally { URL.revokeObjectURL(img.src); }
      }
      const f = fitCanvas(img.width, img.height);
      scaled = f.scaled;
      const canvas = document.createElement("canvas");
      canvas.width = f.w; canvas.height = f.h;
      canvas.getContext("2d").drawImage(img, 0, 0, f.w, f.h);
      img.close?.();
      return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("toBlob"))), "image/png"));
    });
    png.catch(() => {}); // the write below reports it
    lbStatus(it, "Copying…", true);
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      lbStatus(it, scaled ? "Copied (scaled down)" : "Copied");
    } catch {
      if (!signal.aborted) lbStatus(it, "Couldn’t copy. Try Download");
    }
  }
  function stepLightbox(d) {
    if (filmOpen()) return;
    const n = lbIndex + d;
    if (n < 0 || n >= items.length) return;
    lbIndex = n; renderLightbox(); $("#lightbox [data-lb=close]").focus();
    if (n >= items.length - 3) retryMore?.();
  }

  // ---------- Render ----------
  function render() {
    renderToolbar();
    renderView();
    const q = $("#q");
    if (q.value !== state.q) q.value = state.q;
    if (state.q) topbar.classList.add("search-open");
    else if (document.activeElement !== q) closeSearch();
    $("#clear-q").hidden = !state.q;
    if (state.view === "liked") $("#liked-link").setAttribute("aria-current", "page");
    else $("#liked-link").removeAttribute("aria-current");
    if (state.view === "boards" || state.view === "board") $("#boards-link").setAttribute("aria-current", "page");
    else $("#boards-link").removeAttribute("aria-current");
    $("#clear-q").innerHTML = icon("x");
    $("#search-icon").innerHTML = icon("search");
    $("#search-toggle").innerHTML = icon("search");
  }

  // ---------- Search suggestions ----------
  // Fetched 120ms after the last keystroke; a newer keystroke aborts the older fetch.
  let sugItems = [], sugActive = -1, sugTimer = null, sugCtl = null;
  const SUG_KIND = { site: "Site", pattern: "Page pattern", section: "Section", industry: "Industry" };

  function closeSuggest() {
    clearTimeout(sugTimer);
    sugCtl?.abort();
    sugItems = []; sugActive = -1;
    $("#suggest").hidden = true;
    $("#suggest").innerHTML = "";
    $("#q").setAttribute("aria-expanded", "false");
    $("#q").removeAttribute("aria-activedescendant");
  }

  function drawSuggest() {
    const box = $("#suggest");
    if (!sugItems.length) { closeSuggest(); return; }
    box.innerHTML = sugItems.map((it, i) =>
      `<div class="sug" role="option" id="sug-${i}" data-sug="${i}" aria-selected="${i === sugActive}">` +
      `<span class="sug-ic">${icon(it.kind === "site" ? "grid" : it.kind === "section" ? "sections" : it.kind === "industry" ? "industry" : "pattern")}</span>` +
      `<span class="sug-text"><b>${esc(it.label)}</b><small>${esc(it.kind === "site" ? it.sub : SUG_KIND[it.kind])}</small></span></div>`).join("");
    box.hidden = false;
    $("#q").setAttribute("aria-expanded", "true");
    if (sugActive >= 0) $("#q").setAttribute("aria-activedescendant", `sug-${sugActive}`);
    else $("#q").removeAttribute("aria-activedescendant");
  }

  function scheduleSuggest(text) {
    clearTimeout(sugTimer);
    sugCtl?.abort();
    if (!text.trim()) { closeSuggest(); return; }
    sugTimer = setTimeout(() => {
      sugCtl = new AbortController();
      const sig = AbortSignal.any([signal, sugCtl.signal]);
      api("suggest", { q: text }, sig).then((data) => {
        if (sig.aborted || $("#q").value !== text || document.activeElement !== $("#q")) return;
        sugItems = data.items; sugActive = -1;
        drawSuggest();
      }, () => {});
    }, 120);
  }

  function pickSuggest(it) {
    closeSuggest();
    const back = isBrowse(state.view) ? state.view : "screens";
    if (it.kind === "site") go({ ...EMPTY, view: "app", appId: it.value });
    else if (it.kind === "pattern") go({ q: "", pattern: it.value, view: back === "sections" ? "screens" : back, appId: null });
    else if (it.kind === "section") go({ q: "", section: it.value, view: "sections", appId: null });
    else if (it.kind === "industry") go({ q: "", industry: it.value, view: back, appId: null });
  }

  function reset() { openMenu = null; go({ ...EMPTY, view: isBrowse(state.view) ? state.view : "apps", appId: null, similarId: null }); }

  // ---------- Events ----------
  // Keep focus in the search field while a suggestion is pressed.
  $("#suggest").addEventListener("mousedown", (e) => e.preventDefault(), { signal });
  $("#suggest").addEventListener("click", (e) => {
    const t = e.target.closest("[data-sug]");
    if (t) pickSuggest(sugItems[Number(t.dataset.sug)]);
  }, { signal });
  $("#q").addEventListener("blur", () => { closeSuggest(); closeSearch(); }, { signal });
  $("#search-toggle").addEventListener("click", openSearch, { signal });

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-like],[data-board-for],[data-board-remove],[data-action],[data-view],[data-set],[data-menu],[data-shot],[data-lb],[data-film]");
    if (!t) { if (openMenu) { openMenu = null; renderToolbar(); } return; }
    const d = t.dataset;
    if (d.like) { toggleLike(t); return; }
    if (d.boardFor) { toggleBoardMenu(t); return; }
    if (d.boardRemove) { removeFromBoard(t); return; }
    if (d.action?.startsWith("board-")) { boardAction(d.action, t); return; }
    // More like this: close the viewer and let the link change the hash.
    if (d.lb === "similar") { lbReturn = null; closeLightbox(); return; }
    if (d.lb) {
      if (d.lb === "close") closeLightbox();
      else if (d.lb === "download") downloadShot();
      else if (d.lb === "copy") copyShot();
      else stepLightbox(d.lb === "next" ? 1 : -1);
      return;
    }
    if (d.shot !== undefined) { openLightbox(Number(d.shot)); return; }
    if (d.film !== undefined) { openFilm(); return; }
    if (d.action === "search") { openSearch(); return; }
    if (d.action === "clear-q") { go({ q: "" }); return; }
    if (d.action === "reset") { reset(); return; }
    if (d.action === "retry") { renderView(); return; }
    if (d.action === "more") { retryMore?.(); return; }
    if (d.action === "back") { go({ view: "apps", appId: null, similarId: null, pattern: "" }); return; }
    if (d.view) { openMenu = null; go({ view: d.view }); return; }
    if (d.set) { e.stopPropagation(); openMenu = null; go({ [d.set]: d.val }); return; }
    if (d.menu) {
      openMenu = openMenu === d.menu ? null : d.menu;
      renderToolbar();
      const first = document.querySelector(".menu button[aria-checked=true]") || document.querySelector(".menu button");
      if (first) first.focus();
    }
  }, { signal });

  $("#about-btn").addEventListener("click", () => $("#about").showModal(), { signal });

  // ---------- Accounts ----------
  // #/signin and #/signup open the auth dialog over whatever view is showing,
  // #/keys the API keys dialog and #/connect the Connect your agent dialog;
  // closing any of them puts that view's hash back. Signed out, those two open
  // the auth dialog first and follow it, by email or Google: the target travels
  // as ?next=, one of RETURN_TARGETS. #/forgot, #/reset and #/verify open the
  // auth dialog for the emailed-link flows; the links' token leaves the URL at once.
  let account = null;
  let accountLoaded = false;
  let accountOpen = false;
  let googleOn = false;
  let emailOn = false;
  const VERIFY_DISMISSED = "sqrap:verify-note-dismissed";
  const verifyDismissed = () => { try { return localStorage.getItem(VERIFY_DISMISSED) === account?.id; } catch { return false; } };
  const AUTH_ERRORS = {
    google_off: "Google sign-in is not available right now.",
    google_failed: "Google sign-in did not complete. Try again.",
    google_unverified: "Google could not confirm that email address, so it cannot be used to sign in.",
  };
  const authHash = (mode, next) => `#/${mode}${next ? `?next=${next}` : ""}`;
  const authRoute = () => {
    const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
    if (!["signin", "signup", "keys", "connect", "forgot", "reset", "verify"].includes(path)) return null;
    const q = new URLSearchParams(query);
    return { mode: path, error: q.get("error"), token: q.get("token"), next: RETURN_TARGETS.find((t) => t === q.get("next")) || null };
  };
  const authDialog = $("#auth");
  const authForm = $("#auth-form");
  const keysDialog = $("#keys");
  const connectDialog = $("#connect");

  // Signed in: the avatar opens a menu with the email, "Liked", "Boards", "API keys",
  // "Admin" (only when auth/me says this account is an admin) and "Sign out".
  function renderAccount() {
    const el = $("#account");
    accountOpen = false;
    if (!account) { el.innerHTML = '<a class="top-link" href="#/signin">Sign in</a>'; return; }
    const initial = (account.name || account.email).trim().charAt(0).toUpperCase();
    el.innerHTML = `<span class="menu-wrap"><button class="avatar" id="account-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Account: ${esc(account.email)}" title="${esc(account.email)}">${esc(initial)}</button>` +
      `<div class="menu account-menu" role="menu" aria-label="Account" hidden><div class="menu-group" role="presentation">${esc(account.email)}</div>` +
      (emailOn && !account.emailVerified && !verifyDismissed()
        ? `<div class="menu-note" role="presentation"><p id="verify-note-text">Confirm your email: open the link we sent to this address.</p>` +
          `<div class="menu-note-actions"><button role="menuitem" id="verify-resend" type="button">Resend link</button><button role="menuitem" id="verify-dismiss" type="button">Dismiss</button></div></div>`
        : "") +
      `<a role="menuitem" href="#/liked">Liked</a><a role="menuitem" href="#/boards">Boards</a><a role="menuitem" href="#/keys">API keys</a>` +
      (account.isAdmin ? '<a role="menuitem" href="/admin">Admin</a>' : "") +
      `<button role="menuitem" id="signout" type="button">Sign out</button></div></span>`;
  }

  function toggleAccount(open, { focus = false } = {}) {
    const menu = $(".account-menu");
    if (!menu || accountOpen === open) return;
    accountOpen = open;
    menu.hidden = !open;
    $("#account-btn").setAttribute("aria-expanded", String(open));
    if (focus) (open ? menu.querySelector("[role=menuitem]") : $("#account-btn")).focus();
  }

  function authFieldErrors(fields = {}) {
    for (const el of authForm.querySelectorAll(".field[data-field]")) {
      const msg = fields[el.dataset.field];
      el.classList.toggle("invalid", !!msg);
      const err = el.querySelector(".err");
      if (err) { err.hidden = !msg; err.textContent = msg || ""; }
    }
  }

  // Per mode: title, lead, which fields show, the submit label, the switch link.
  const AUTH_LEAD = "Save designs and connect your agent.";
  const AUTH_MODES = {
    signin: { title: "Sign in", lead: AUTH_LEAD, submit: "Sign in", email: true, password: "current-password", switchText: "New to Sqrap?", switchLabel: "Sign up", switchTo: "signup", google: true },
    signup: { title: "Create your account", lead: AUTH_LEAD, submit: "Sign up", email: true, password: "new-password", switchText: "Already have an account?", switchLabel: "Sign in", switchTo: "signin", google: true },
    forgot: { title: "Reset your password", lead: "Enter the email you signed up with and we will send you a link to set a new password.", submit: "Send link", email: true, switchText: "Remembered it?", switchLabel: "Sign in", switchTo: "signin" },
    reset: { title: "Set a new password", lead: "Choose a new password. Setting it signs you out everywhere else.", submit: "Set password", password: "new-password", passwordLabel: "New password", token: true, switchText: "Remembered it?", switchLabel: "Sign in", switchTo: "signin" },
    verify: { title: "Confirm your email", lead: "Confirm that this email address belongs to your Sqrap account.", submit: "Confirm email", token: true },
  };
  const OFF_LEAD = "Password reset is not available right now. Sign in with Google if your account uses it.";
  const NO_TOKEN_LEAD = "This link is incomplete. Open it again from the email, or ask for a new one.";

  // Opens a RETURN_TARGETS dialog for the signed-in account, over the view.
  function openTarget(target) {
    if (authRoute()?.mode !== target) history.replaceState(history.state, "", `#/${target}`);
    if (target === "connect") openConnect(); else openKeys();
    // After it, so their close events find the new dialog open and keep the hash.
    for (const d of [authDialog, target === "connect" ? keysDialog : connectDialog]) if (d.open) d.close();
  }

  function openAuth({ mode, error, next = null }) {
    if (RETURN_TARGETS.includes(mode)) {
      if (!accountLoaded) return; // the auth/me answer opens it
      if (account) { openTarget(mode); return; }
      next = mode; // sign in or up first; it opens after
      mode = next === "connect" ? "signup" : "signin";
    }
    const m = AUTH_MODES[mode];
    const tokenMissing = m.token && linkToken?.mode !== mode;
    const off = mode === "forgot" && !emailOn;
    const blocked = tokenMissing || off;
    $("#auth-title").textContent = m.title;
    const lead = $("#auth-lead");
    lead.textContent = off ? OFF_LEAD : tokenMissing ? NO_TOKEN_LEAD : m.lead || "";
    lead.hidden = !lead.textContent;
    authForm.querySelector('[data-field="email"]').hidden = !m.email || blocked;
    authForm.querySelector('[data-field="password"]').hidden = !m.password || blocked;
    $("#auth-password-label").textContent = m.passwordLabel || "Password";
    authForm.elements.password.autocomplete = m.password || "current-password";
    $("#auth-forgot").hidden = mode !== "signin" || !emailOn;
    const submit = $("#auth-submit");
    submit.textContent = m.submit;
    submit.hidden = blocked;
    $("#auth-switch-row").hidden = !m.switchText;
    $("#auth-switch-text").textContent = m.switchText || "";
    const sw = $("#auth-switch");
    sw.textContent = m.switchLabel || "";
    sw.href = authHash(m.switchTo || "signin", next);
    $("#auth-forgot").href = authHash("forgot", next);
    $("#auth-google").hidden = $("#auth-or").hidden = !googleOn || !m.google;
    $("#auth-google").href = `/api/auth/google/start${next ? `?next=${next}` : ""}`;
    authDialog.dataset.next = next || "";
    authDialog.dataset.mode = mode;
    authFieldErrors();
    $("#auth-status").textContent = AUTH_ERRORS[error] || "";
    // Signed in, sign-in and sign-up have nothing to do; a reset or verify link still works.
    if (account && !m.token) { if (next) openTarget(next); else closeAuth(); return; }
    if (!authDialog.open) authDialog.showModal();
  }

  // Closes the dialog and, if the URL still names it, restores the view's hash.
  function closeAuth() {
    if (authDialog.open) authDialog.close();
    if (authRoute()) history.replaceState(history.state, "", toHash(state));
  }

  // ---------- Saving designs ----------
  // A Save pressed while signed out opens sign-in and is finished once signed in;
  // closing the dialog signed out drops it.
  let pendingLike = null;
  const liking = new Set(); // keys with a request in flight

  // Optimistic: the heart changes at once and changes back if the request fails.
  // A lapsed session asks to sign in again and retries; other refusals (the save
  // limit) put the server's message in the button's tooltip.
  async function setLike(key, siteId, liked) {
    if (liking.has(key)) return;
    liking.add(key);
    const was = likes.has(key);
    const set = likes; // a sign-out meanwhile replaces it; do not roll back into the new one
    const apply = (on) => { if (on) set.add(key); else set.delete(key); paintLikes(); };
    apply(liked);
    const [kind, pageId, platform] = key.split(":");
    try {
      const res = await fetch("/api/likes", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify(kind === "page" ? { siteId, pageId, platform, liked } : { siteId, liked }),
      });
      if (res.ok) return;
      apply(was);
      if (res.status === 401 && set === likes) {
        account = null;
        likes = new Set();
        renderAccount();
        paintLikes();
        pendingLike = liked ? { key, siteId } : null;
        location.hash = "#/signin";
        return;
      }
      const message = (await res.json().catch(() => null))?.error?.message;
      if (message) for (const b of document.querySelectorAll(`[data-like="${CSS.escape(key)}"]`)) b.title = message;
    } catch {
      if (!signal.aborted) apply(was);
    } finally {
      liking.delete(key);
    }
  }

  function toggleLike(btn) {
    const { like: key, site: siteId } = btn.dataset;
    if (account) { setLike(key, siteId, !likes.has(key)); return; }
    pendingLike = { key, siteId };
    location.hash = "#/signin";
  }

  // ---------- Board menu ----------
  // The board button on a card, a site's header or the lightbox opens #board-menu
  // under it: my boards with a check on those that hold the design, then "New
  // board…". Signed out it opens #/signin. Boards and likes are separate.
  const boardMenu = $("#board-menu");
  let bm = null; // { key, siteId, anchor, boards, creating }

  function closeBoardMenu({ focus = false } = {}) {
    if (!bm) return;
    const { anchor } = bm;
    bm = null;
    boardMenu.hidden = true;
    boardMenu.innerHTML = "";
    anchor.setAttribute("aria-expanded", "false");
    if (focus && anchor.isConnected) anchor.focus();
  }

  function placeBoardMenu() {
    if (!bm) return;
    const r = bm.anchor.getBoundingClientRect();
    const w = boardMenu.offsetWidth, h = boardMenu.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8));
    const below = r.bottom + 6 + h <= innerHeight - 8;
    boardMenu.style.left = `${left}px`;
    boardMenu.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
  }

  function drawBoardMenu(message = "") {
    if (!bm) return;
    const list = bm.boards == null
      ? '<div class="menu-group">Loading…</div>'
      : bm.boards.map((b) => `<button role="menuitemcheckbox" type="button" aria-checked="${b.has}" data-bm-board="${esc(b.id)}"><span class="lbl">${esc(b.name)}</span>${b.has ? icon("check", "i check") : `<small>${b.count}</small>`}</button>`).join("");
    boardMenu.innerHTML = `<div class="menu-group">Add to board</div><div class="board-menu-list">${list}</div><div class="menu-sep"></div>` +
      (bm.creating
        ? `<form class="board-menu-new" novalidate><input name="name" type="text" maxlength="60" autocomplete="off" placeholder="Board name" aria-label="New board name" required><button class="btn-primary" type="submit">Create</button></form>`
        : `<button role="menuitem" type="button" data-bm-new><span class="lbl">New board…</span></button>`) +
      `<p class="board-menu-status" role="status">${esc(message)}</p>`;
    placeBoardMenu();
  }

  function toggleBoardMenu(btn) {
    if (bm?.anchor === btn) { closeBoardMenu({ focus: true }); return; }
    closeBoardMenu();
    if (!account) { location.hash = "#/signin"; return; }
    bm = { key: btn.dataset.boardFor, siteId: btn.dataset.site, anchor: btn, boards: null, creating: false };
    btn.setAttribute("aria-expanded", "true");
    boardMenu.hidden = false;
    drawBoardMenu();
    const mine = bm;
    api("boards", { target: bm.key }, signal).then(({ boards }) => {
      if (bm !== mine) return;
      bm.boards = boards;
      if (!boards.length) bm.creating = true;
      drawBoardMenu();
      (boardMenu.querySelector("input,[data-bm-board]") || boardMenu.querySelector("button"))?.focus();
    }, (err) => {
      if (bm !== mine) return;
      if (err.status === 401) { closeBoardMenu(); sessionLapsed(); return; }
      bm.boards = [];
      drawBoardMenu(err.message);
    });
  }

  const itemBody = (key, siteId, add) => {
    const [kind, pageId, platform] = key.split(":");
    return kind === "page" ? { siteId, pageId, platform, add } : { siteId, add };
  };

  // Optimistic like the hearts: the check flips at once and back if the request fails.
  async function toggleBoardItem(boardId) {
    const mine = bm;
    const b = mine.boards.find((x) => x.id === boardId);
    if (!b || b.busy) return;
    const add = !b.has;
    Object.assign(b, { has: add, count: b.count + (add ? 1 : -1), busy: true });
    drawBoardMenu();
    boardMenu.querySelector(`[data-bm-board="${CSS.escape(boardId)}"]`)?.focus();
    try {
      await send(`boards/${encodeURIComponent(boardId)}/items`, "POST", itemBody(mine.key, mine.siteId, add));
      b.busy = false;
      if (showing(boardId)) renderView(); // the open board gained or lost this design
    } catch (err) {
      Object.assign(b, { has: !add, count: b.count + (add ? -1 : 1), busy: false });
      if (signal.aborted || bm !== mine) return;
      if (err.status === 401) { closeBoardMenu(); sessionLapsed(); return; }
      drawBoardMenu(err.message);
    }
  }

  boardMenu.addEventListener("click", (e) => {
    if (!bm?.boards) return;
    const t = e.target.closest("[data-bm-board],[data-bm-new]");
    if (!t) return;
    if (t.dataset.bmBoard) { toggleBoardItem(t.dataset.bmBoard); return; }
    bm.creating = true;
    drawBoardMenu();
    boardMenu.querySelector("input")?.focus();
  }, { signal });

  // "New board…": creates the board with this design already on it.
  boardMenu.addEventListener("submit", async (e) => {
    e.preventDefault();
    const mine = bm;
    if (!mine) return;
    const form = e.target;
    const name = form.elements.name.value.replace(/\s+/g, " ").trim();
    if (!name) { drawBoardMenuStatus("Give the board a name"); return; }
    form.querySelector("button").disabled = true;
    try {
      const { board: b } = await send("boards", "POST", { name });
      // Listed at once, so a failed add below leaves a board the visitor can see, not a hidden duplicate.
      const entry = { ...b, has: false, count: 0 };
      mine.boards.unshift(entry);
      mine.creating = false;
      await send(`boards/${encodeURIComponent(b.id)}/items`, "POST", itemBody(mine.key, mine.siteId, true));
      Object.assign(entry, { has: true, count: 1 });
      if (bm !== mine) return;
      drawBoardMenu(`Added to “${name}”`);
      boardMenu.querySelector(`[data-bm-board="${CSS.escape(b.id)}"]`)?.focus();
    } catch (err) {
      if (signal.aborted || bm !== mine) return;
      if (err.status === 401) { closeBoardMenu(); sessionLapsed(); return; }
      if (!mine.creating) { drawBoardMenu(err.message); return; } // the board exists; only the add failed
      form.querySelector("button").disabled = false;
      drawBoardMenuStatus(err.message);
    }
  }, { signal });
  const drawBoardMenuStatus = (msg) => { const el = boardMenu.querySelector(".board-menu-status"); if (el) el.textContent = msg; };

  // Keys pressed in the menu stay there: the viewer's arrows, Escape and Tab trap must not see them.
  boardMenu.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); closeBoardMenu({ focus: true }); return; }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.target.tagName !== "INPUT") {
      const all = [...boardMenu.querySelectorAll("button[role]")];
      const i = all.indexOf(document.activeElement);
      e.preventDefault();
      all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
    }
  }, { signal });
  boardMenu.addEventListener("focusout", (e) => {
    if (bm && e.relatedTarget && !boardMenu.contains(e.relatedTarget) && e.relatedTarget !== bm.anchor) closeBoardMenu();
  }, { signal });
  document.addEventListener("click", (e) => {
    // composedPath: a press in the menu may have redrawn it, detaching e.target.
    if (bm && !e.composedPath().includes(boardMenu) && !e.target.closest("[data-board-for]")) closeBoardMenu();
  }, { signal });
  // A phone's keyboard opening for the menu's input scrolls and resizes the page: keep the menu then.
  const typingInMenu = () => boardMenu.contains(document.activeElement) && document.activeElement.tagName === "INPUT";
  window.addEventListener("resize", () => { if (typingInMenu()) placeBoardMenu(); else closeBoardMenu(); }, { signal });
  window.addEventListener("scroll", () => {
    if (!bm || bm.anchor.closest(".lightbox")) return;
    if (typingInMenu()) placeBoardMenu(); else closeBoardMenu();
  }, { signal, passive: true });

  // Loads the account's saves (or forgets them when signed out), finishes a
  // pending Save, and redraws the Liked view, which depends on the account.
  async function accountChanged() {
    if (signal.aborted) return; // a StrictMode unmount's late auth/me answer
    if (state.view === "liked" || state.view === "boards" || state.view === "board") renderView();
    board = null;
    if (!account) { closeBoardMenu(); likes = new Set(); paintLikes(); return; }
    try {
      likes = new Set((await api("likes", null, signal)).targets);
    } catch { /* the hearts stay empty; pressing one still saves */ }
    paintLikes();
    if (pendingLike) {
      const { key, siteId } = pendingLike;
      pendingLike = null;
      if (!likes.has(key)) setLike(key, siteId, true);
    }
  }

  api("auth/me", null, signal).then((me) => {
    account = me.user;
    googleOn = me.googleEnabled;
    emailOn = Boolean(me.emailEnabled);
    renderAccount();
    accountLoaded = true;
    accountChanged();
    const route = authRoute();
    if (route) openAuth(route); // now with the account, Google and email settings
  }, () => { accountLoaded = true; accountChanged(); if (RETURN_TARGETS.includes(authRoute()?.mode)) openAuth(authRoute()); });
  renderAccount();

  authDialog.addEventListener("close", () => {
    if (!account) pendingLike = null;
    if (authRoute() && !keysDialog.open && !connectDialog.open) history.replaceState(history.state, "", toHash(state));
  }, { signal });
  $("#auth-close").addEventListener("click", closeAuth, { signal });
  $("#account").addEventListener("click", async (e) => {
    if (e.target.closest("#account-btn")) { toggleAccount(!accountOpen, { focus: true }); return; }
    if (e.target.closest(".account-menu a")) { toggleAccount(false); return; }
    if (e.target.closest("#verify-dismiss")) {
      try { localStorage.setItem(VERIFY_DISMISSED, account.id); } catch { /* private mode: it shows again next load */ }
      renderAccount();
      toggleAccount(true, { focus: true });
      return;
    }
    const resend = e.target.closest("#verify-resend");
    if (resend) {
      const note = $("#verify-note-text");
      resend.disabled = true;
      try {
        const res = await fetch("/api/auth/verify/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal });
        const json = await res.json().catch(() => null);
        note.textContent = res.ok ? `We sent a new link to ${account.email}.` : json?.error?.message || `Request failed (${res.status})`;
      } catch {
        if (!signal.aborted) { note.textContent = "Could not reach Sqrap. Try again."; resend.disabled = false; }
      }
      return;
    }
    if (!e.target.closest("#signout")) return;
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal });
      if (!res.ok) return;
    } catch { return; }
    account = null;
    renderAccount();
    accountChanged();
  }, { signal });
  document.addEventListener("click", (e) => { if (accountOpen && !e.target.closest("#account")) toggleAccount(false); }, { signal });
  $("#account").addEventListener("keydown", (e) => {
    if (!accountOpen) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); toggleAccount(false, { focus: true }); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = [...document.querySelectorAll(".account-menu [role=menuitem]")];
      const i = items.indexOf(document.activeElement);
      e.preventDefault();
      e.stopPropagation();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  }, { signal });
  // Tabbing out closes the menu. A null relatedTarget (a click: Safari does not focus
  // clicked buttons) is left to the click handlers, or the press would miss its item.
  $("#account").addEventListener("focusout", (e) => { if (accountOpen && e.relatedTarget && !$("#account").contains(e.relatedTarget)) toggleAccount(false); }, { signal });

  // ---------- API keys ----------
  const keysForm = $("#keys-form");
  let keys = [];
  let keysMax = 3;
  const keyDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

  function renderKeys() {
    $("#keys-list").innerHTML = keys.map((k) =>
      `<li><div class="key-info"><div class="key-name">${esc(k.name || "Unnamed key")}</div>` +
      `<div class="key-sub">${esc(k.prefix)}… · created ${esc(keyDate(k.createdAt))}</div></div>` +
      `<button class="chip" type="button" data-revoke="${esc(k.id)}" aria-label="Revoke ${esc(k.name || k.prefix)}">Revoke</button></li>`).join("");
    const full = keys.length >= keysMax;
    $("#keys-create").disabled = full;
    keysForm.elements.name.disabled = full;
    if (full) $("#keys-status").textContent = `You have ${keysMax} of ${keysMax} keys. Revoke one to create another.`;
  }

  async function keysRequest(path, init = {}) {
    const res = await fetch(`/api/account/keys${path}`, { ...init, headers: { "Content-Type": "application/json" }, signal });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(json?.error?.message || `Request failed (${res.status})`), { status: res.status });
    return json.data;
  }

  async function loadKeys() {
    const status = $("#keys-status");
    status.textContent = "Loading…";
    try {
      const data = await keysRequest("");
      keys = data.keys;
      keysMax = data.max;
      status.textContent = "";
      renderKeys();
    } catch (err) {
      if (!signal.aborted) status.textContent = err.message;
    }
  }

  function openKeys() {
    $("#keys-new").hidden = true;
    $("#keys-new-value").textContent = "";
    $("#keys-status").textContent = "";
    keysForm.reset();
    if (!keysDialog.open) keysDialog.showModal();
    loadKeys();
  }

  keysDialog.addEventListener("close", () => {
    $("#keys-new-value").textContent = ""; // the key is not kept on the page
    if (authRoute()?.mode === "keys") history.replaceState(history.state, "", toHash(state));
  }, { signal });
  $("#keys-close").addEventListener("click", () => keysDialog.close(), { signal });
  $("#keys-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#keys-new-value").textContent);
      $("#keys-copy").textContent = "Copied";
    } catch {
      getSelection().selectAllChildren($("#keys-new-value"));
    }
  }, { signal });
  keysForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = $("#keys-create");
    const status = $("#keys-status");
    status.textContent = "Creating…";
    button.disabled = true;
    try {
      const data = await keysRequest("", { method: "POST", body: JSON.stringify({ name: keysForm.elements.name.value }) });
      keys = [...keys, data.apiKey];
      keysForm.reset();
      status.textContent = "";
      $("#keys-new-value").textContent = data.key;
      $("#keys-copy").textContent = "Copy";
      $("#keys-new").hidden = false;
      renderKeys();
    } catch (err) {
      if (!signal.aborted) status.textContent = err.message;
    } finally {
      button.disabled = keys.length >= keysMax;
    }
  }, { signal });
  // Revoking takes two presses: "Revoke", then "Confirm revoke".
  $("#keys-list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-revoke]");
    if (!b) return;
    if (!b.dataset.confirm) { b.dataset.confirm = "1"; b.textContent = "Confirm revoke"; return; }
    const status = $("#keys-status");
    b.disabled = true;
    try {
      await keysRequest(`/${encodeURIComponent(b.dataset.revoke)}`, { method: "DELETE", body: "{}" });
      keys = keys.filter((k) => k.id !== b.dataset.revoke);
      status.textContent = "Key revoked. Calls with it now answer 401.";
      $("#keys-new").hidden = true;
      $("#keys-new-value").textContent = "";
      renderKeys();
    } catch (err) {
      b.disabled = false;
      if (!signal.aborted) status.textContent = err.message;
    }
  }, { signal });
  // ---------- Connect your agent ----------
  // The prompt with a new API key in it. Opening creates nothing and shows a
  // masked key; the first Copy creates one, and later presses in the same open
  // dialog reuse it. Closing forgets it (only its hash is stored).
  const connectPrompt = $("#connect-prompt");
  const connectCard = $("#connect-card");
  const connectCopy = $("#connect-copy");
  const connectStatus = $("#connect-status");
  // The address the visitor is on: a client that follows a redirect to another
  // host (sqrap.com to www.sqrap.com) drops the Authorization header.
  const promptText = (key) => `Connect to Sqrap, a library of real website designs, and use it whenever you design or build UI for me.

MCP server: ${location.origin}/mcp (Streamable HTTP)
Header: Authorization: Bearer ${key}

Add it to your own MCP settings and keep the key out of any file you commit. Then call find_designs with a short brief of my project and show me the three best matches.`;
  // The same text on screen, the key in a pill. Paragraphs are real <p>s, so a
  // manual copy of the selection keeps the prompt's blank lines.
  function showPrompt(key) {
    connectPrompt.replaceChildren(...promptText(key).split("\n\n").map((text) => {
      const p = document.createElement("p");
      const [before, after] = text.split(key);
      p.append(before);
      if (after !== undefined) {
        const pill = document.createElement("span");
        pill.className = "connect-key";
        pill.textContent = key;
        p.append(pill, after);
      }
      return p;
    }));
    connectPrompt.scrollTop = 0;
    fadePrompt();
  }
  function fadePrompt() {
    connectCard.classList.toggle("at-end", connectPrompt.scrollTop + connectPrompt.clientHeight >= connectPrompt.scrollHeight - 2);
  }
  connectPrompt.addEventListener("scroll", fadePrompt, { signal, passive: true });
  const copyLabel = (name, label) => { connectCopy.innerHTML = `${icon(name)}${label}`; };

  let connect = {}; // of the open dialog: { creating: the request for its key, key }

  function connectFull(max) {
    connectCopy.disabled = true;
    connectStatus.innerHTML = `You have ${Number(max)} of ${Number(max)} keys, so a new one cannot be made. <a class="link" href="#/keys">Manage keys</a> to revoke one, then connect again.`;
  }

  // The session ended elsewhere: sign in again, then come back here.
  function connectSignIn() {
    account = null;
    renderAccount();
    accountChanged();
    openAuth({ mode: "signin", next: "connect" });
    connectDialog.close();
  }

  async function openConnect() {
    // A key still being made when the dialog was closed is picked up, not made twice.
    if (connect.key || !connect.creating) connect = {};
    const mine = connect;
    showPrompt("sqrap_••••••••");
    connectStatus.textContent = mine.creating ? "Creating your key…" : "";
    copyLabel("copy", "Copy prompt");
    connectCopy.disabled = false;
    if (!connectDialog.open) connectDialog.showModal();
    fadePrompt(); // measurable only once the dialog shows
    connectCopy.focus(); // rather than the scrollable prompt above it
    try {
      const data = await keysRequest("");
      keysMax = data.max;
      if (connect === mine && !mine.creating && data.keys.length >= data.max) connectFull(data.max);
    } catch (err) {
      if (err.status === 401 && connect === mine && connectDialog.open) connectSignIn();
      // Copy reports anything else
    }
  }

  // Puts what `text` resolves to on the clipboard. The write starts inside the
  // press, before the key exists: Safari refuses one that starts after an await.
  async function copyLater(text) {
    if (typeof ClipboardItem === "function" && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
        return;
      } catch { /* a browser that takes no promise here: write the text itself */ }
    }
    await navigator.clipboard.writeText(await text);
  }

  connectCopy.addEventListener("click", async () => {
    const mine = connect;
    const name = `Connect prompt, ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
    mine.creating ??= keysRequest("", { method: "POST", body: JSON.stringify({ name }) });
    const text = mine.creating.then((data) => promptText(data.key));
    const copied = copyLater(text).then(() => true, () => false);
    if (!mine.key) connectStatus.textContent = "Creating your key…";
    try {
      const data = await mine.creating;
      mine.key = data.key;
      const ok = await copied;
      if (connect !== mine) return;
      if (!connectDialog.open) { connect = {}; return; } // closed meanwhile: the key stays off the page
      if (ok) {
        showPrompt(`${data.apiKey.prefix}…`);
        copyLabel("check", "Copied");
        connectStatus.textContent = "Copied. Paste it into your agent.";
      } else {
        showPrompt(data.key);
        connectPrompt.focus();
        getSelection().selectAllChildren(connectPrompt);
        connectStatus.textContent = "Your browser did not allow copying. The prompt is selected: copy it yourself.";
      }
    } catch (err) {
      mine.creating = null;
      if (connect !== mine || !connectDialog.open || signal.aborted) return;
      if (err.status === 401) { connectSignIn(); return; }
      if (err.status === 409) connectFull(keysMax);
      else connectStatus.textContent = err.status ? err.message : "Could not reach Sqrap. Check your connection and try again.";
    }
  }, { signal });
  $("#connect-close").addEventListener("click", () => connectDialog.close(), { signal });
  connectDialog.addEventListener("close", () => {
    if (connectDialog.open) return; // reopened before this event
    if (connect.key || !connect.creating) connect = {};
    connectPrompt.textContent = ""; // the key is not kept on the page
    if (authRoute()?.mode === "connect" && !authDialog.open) history.replaceState(history.state, "", toHash(state));
  }, { signal });
  $("#about-connect").addEventListener("click", () => $("#about").close(), { signal });

  // A spent or refused link token is dropped, so the dialog says to ask for a new one.
  async function submitLink(mode, body, status) {
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, token: linkToken?.token }), signal });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      authFieldErrors(json?.error?.fields);
      status.textContent = json?.error?.message || `Request failed (${res.status})`;
      if (res.status === 400 && !json?.error?.fields) { linkToken = null; $("#auth-submit").hidden = true; $("#auth-lead").hidden = true; authForm.querySelector('[data-field="password"]').hidden = true; }
      return null;
    }
    linkToken = null;
    return json.data;
  }

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = $("#auth-submit");
    const status = $("#auth-status");
    const mode = authDialog.dataset.mode;
    const body = Object.fromEntries(new FormData(authForm));
    authFieldErrors();
    status.textContent = "Working…";
    button.disabled = true;
    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: body.email }), signal });
        const json = await res.json().catch(() => null);
        if (!res.ok) { authFieldErrors(json?.error?.fields); status.textContent = json?.error?.message || `Request failed (${res.status})`; return; }
        status.textContent = "If an account uses that email, a link to reset its password is on its way. Check your inbox.";
        return;
      }
      if (mode === "verify") {
        if (!(await submitLink("verify", {}, status))) return;
        status.textContent = "Your email is confirmed. Thank you.";
        button.hidden = true;
        $("#auth-lead").hidden = true;
        // The link may belong to another account than the one signed in here: ask.
        if (account) api("auth/me", null, signal).then((me) => { account = me.user; renderAccount(); }, () => {});
        return;
      }
      if (mode === "reset") {
        const data = await submitLink("reset", { password: body.password }, status);
        if (!data) return;
        account = data.user;
        authForm.reset();
        status.textContent = "";
        renderAccount();
        accountChanged();
        closeAuth();
        return;
      }
      const res = await fetch(`/api/auth/${mode === "signup" ? "signup" : "login"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        authFieldErrors(json?.error?.fields);
        status.textContent = json?.error?.message || `Request failed (${res.status})`;
        return;
      }
      account = json.data.user;
      authForm.reset();
      status.textContent = "";
      renderAccount();
      accountChanged();
      const next = authDialog.open && authDialog.dataset.next; // closed meanwhile: stay on the view
      if (next) openTarget(next); else closeAuth();
    } catch (err) {
      if (!signal.aborted) status.textContent = "Could not reach Sqrap. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  }, { signal });

  // ---------- Removal request ----------
  const removal = $("#removal-form");
  function showFieldErrors(fields = {}) {
    for (const el of removal.querySelectorAll(".field[data-field]")) {
      const msg = fields[el.dataset.field];
      el.classList.toggle("invalid", !!msg);
      const err = el.querySelector(".err");
      if (err) { err.hidden = !msg; err.textContent = msg || ""; }
    }
  }
  $("#removal-open").addEventListener("click", () => {
    $("#about").close();
    showFieldErrors();
    $("#removal-status").textContent = "";
    $("#removal").showModal();
  }, { signal });
  $("#removal-close").addEventListener("click", () => $("#removal").close(), { signal });
  removal.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = removal.querySelector("[type=submit]");
    const status = $("#removal-status");
    const body = Object.fromEntries(new FormData(removal));
    showFieldErrors();
    status.textContent = "Sending…";
    button.disabled = true;
    try {
      const res = await fetch("/api/removal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showFieldErrors(json?.error?.fields);
        status.textContent = json?.error?.message || `Request failed (${res.status})`;
        return;
      }
      status.textContent = json.data.message;
      removal.reset();
      // The domain is hidden now: refresh what is on screen.
      detail = null;
      similarSitesOf = null;
      api("library/meta", null, signal).then((m) => { meta = m; renderToolbar(); }, () => {});
      renderView();
    } catch (err) {
      if (!signal.aborted) status.textContent = "Could not send the request. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  }, { signal });
  $("#clear-q").addEventListener("click", () => { closeSuggest(); go({ q: "" }, { replace: true }); $("#q").focus(); }, { signal });

  $("#q").addEventListener("input", (e) => {
    const patch = { q: e.target.value };
    if (!isBrowse(state.view)) { patch.view = "screens"; patch.appId = null; patch.pattern = ""; }
    go(patch, { replace: isBrowse(state.view) });
    scheduleSuggest(e.target.value);
  }, { signal });

  $("#q").addEventListener("keydown", (e) => {
    const open = !$("#suggest").hidden;
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); closeSuggest(); return; }
    if (e.key === "Escape" && !e.target.value) { e.target.blur(); return; }
    if (!open || !sugItems.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = sugItems.length;
      sugActive = e.key === "ArrowDown" ? (sugActive + 1) % n : (sugActive - 1 + n) % n;
      drawSuggest();
      $(`#sug-${sugActive}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (sugActive >= 0) pickSuggest(sugItems[sugActive]);
      else closeSuggest();
    }
  }, { signal });

  document.addEventListener("keydown", (e) => {
    // The sign-in dialog can open over the viewer (Save while signed out): leave its keys alone.
    if (authDialog.open || keysDialog.open || connectDialog.open) return;
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowRight") stepLightbox(1);
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if ((e.key === "d" || e.key === "D") && !e.metaKey && !e.ctrlKey && !e.altKey) downloadShot();
      else if ((e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && !e.altKey && canCopyImage()) copyShot();
      else if (e.key === "Tab" && !filmOpen()) { // keep focus inside the viewer
        const f = [...$("#lightbox").querySelectorAll("a[href], button:not([disabled]), [tabindex='0']")];
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    if (openMenu && e.key === "Escape") { const k = openMenu; openMenu = null; renderToolbar(); document.querySelector(`[data-menu="${k}"]`).focus(); return; }
    if (openMenu && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const list = [...document.querySelectorAll(".menu button")];
      const i = list.indexOf(document.activeElement);
      e.preventDefault();
      list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
      return;
    }
    if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); }
  }, { signal });

  // ---------- Click tracking ----------
  // Every click on something clickable is queued as { target, label, view, siteId }
  // and sent in batches to /api/clicks, which feeds the admin's "Most clicked" tab.
  // `target` is a stable key for the item, so the same card or chip counts as one
  // however it is labelled. Capture phase: it reads `items` and `sugItems` before
  // the click handlers above re-render them.
  const CLICKABLE = "a[href],button,[role=button],[role=menuitemradio],[data-sug],summary,select,input[type=checkbox],input[type=radio]";
  const clickQueue = [];
  let clickTimer = 0;
  // A menu item's .lbl leaves out its trailing count.
  const textOf = (el) => (el.getAttribute("aria-label") || el.querySelector(".lbl")?.textContent || el.textContent || el.value || "").replace(/\s+/g, " ").trim().slice(0, 120);

  function clickOf(el) {
    const d = el.dataset;
    const lbItem = !$("#lightbox").hidden ? items[lbIndex] : null;
    let target = null, siteId = lbItem?.siteId || (state.view === "app" ? state.appId : null);
    if (d.shot !== undefined && items[Number(d.shot)]) {
      const it = items[Number(d.shot)];
      target = `${it.img !== undefined ? "section" : "screen"}:${it.id}`;
      siteId = it.siteId;
    } else if (d.sug !== undefined) {
      const s = sugItems[Number(d.sug)];
      if (s) target = `suggest:${s.kind}=${s.value}`;
      if (s?.kind === "site") siteId = s.value;
    } else if (d.like) { target = `like:${d.like}`; siteId = d.site || siteId; }
    else if (d.boardFor) { target = `board:${d.boardFor}`; siteId = d.site || siteId; }
    else if (d.set) target = `filter:${d.set}=${d.val || ""}`;
    else if (d.view) target = `view:${d.view}`;
    else if (d.menu) target = `menu:${d.menu}`;
    else if (d.action) target = `action:${d.action}`;
    else if (d.lb) target = `lightbox:${d.lb}`;
    else if (el.id) target = `ui:${el.id}`;
    else if (el.tagName === "A") {
      const href = el.getAttribute("href");
      const app = href.match(/^#\/app\/([\w-]+)/);
      if (app) { target = `site:${app[1]}`; siteId = app[1]; }
      else if (href.startsWith("#")) target = `nav:${href.split("?")[0]}`;
      else {
        try {
          const u = new URL(href, location.href);
          target = u.origin === location.origin ? `nav:${u.pathname}` : `out:${u.hostname.replace(/^www\./, "")}`;
          if (d.site) siteId = d.site;
        } catch { /* an unparseable href falls through to the generic key */ }
      }
    }
    // The search chip's aria-label carries the visitor's query; never store it.
    const label = d.action === "search" ? "Search" : textOf(el);
    target ??= `ui:${el.tagName.toLowerCase()}${label ? "=" + label.slice(0, 60) : ""}`;
    return { target, label: label || null, view: state.view, siteId };
  }

  function flushClicks() {
    clearTimeout(clickTimer);
    clickTimer = 0;
    if (!clickQueue.length) return;
    const body = JSON.stringify({ clicks: clickQueue.splice(0) });
    // A text/plain beacon survives the page unloading and needs no CORS preflight.
    if (!navigator.sendBeacon?.("/api/clicks", body)) fetch("/api/clicks", { method: "POST", body, keepalive: true }).catch(() => {});
  }

  document.addEventListener("click", (e) => {
    const el = e.target instanceof Element ? e.target.closest(CLICKABLE) : null;
    if (!el || el.disabled) return;
    clickQueue.push(clickOf(el));
    if (clickQueue.length >= 20) flushClicks();
    else if (!clickTimer) clickTimer = setTimeout(flushClicks, 5000);
  }, { signal, capture: true });
  window.addEventListener("pagehide", flushClicks, { signal });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushClicks(); }, { signal });

  // ---------- Scroll restoration ----------
  // Every route change re-renders #view and refetches the list, so the browser's
  // own restoration runs against a page that is not tall enough yet. Instead each
  // history entry gets a key in history.state, the window offset is recorded per
  // key, and on Back/Forward it is re-applied as the list and its infinite-scroll
  // batches grow (being at the bottom keeps the sentinel in view, so batches load).
  const prevRestoration = history.scrollRestoration;
  history.scrollRestoration = "manual";
  let entryKey = null, restoreStop = null;

  // Returns the saved offset when this entry was visited before (a traversal).
  function trackEntry() {
    const st = history.state && typeof history.state === "object" ? history.state : {};
    if (typeof st.sqrapKey === "string") { entryKey = st.sqrapKey; return SCROLL.get(entryKey); }
    entryKey = Math.random().toString(36).slice(2);
    history.replaceState({ ...st, sqrapKey: entryKey }, "");
    return undefined;
  }

  function restoreScroll(y) {
    const ctl = new AbortController();
    let timer = 0, ro = null;
    const stop = () => { ctl.abort(); ro?.disconnect(); clearTimeout(timer); if (restoreStop === stop) restoreStop = null; };
    const attempt = () => { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) < 2) stop(); };
    restoreStop = stop;
    // Any input from the visitor wins over the restore.
    const sig = AbortSignal.any([signal, ctl.signal]);
    for (const ev of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(ev, stop, { signal: sig, passive: true });
    timer = setTimeout(stop, 8000);
    ro = new ResizeObserver(attempt);
    ro.observe($("#view"));
    attempt();
  }

  // Clamped offsets while a restore waits for content must not overwrite the saved one.
  window.addEventListener("scroll", () => { if (entryKey && !restoreStop) SCROLL.set(entryKey, window.scrollY); }, { signal, passive: true });

  // Unknown routes and filter values fall back to the browse view; rewrite the URL to match.
  let rendered = false;
  function sync() {
    if (filmOpen()) closeLightbox(); // Back leaves the home page: stop the film
    const auth = authRoute();
    if (auth) {
      // An emailed link's token is read once and taken out of the URL (and history).
      if (auth.token && (auth.mode === "reset" || auth.mode === "verify")) {
        linkToken = { mode: auth.mode, token: auth.token };
        history.replaceState(history.state, "", `#/${auth.mode}`);
      }
      // Keep the view underneath; on a direct visit to #/signin it is the browse view.
      if (!rendered) { rendered = true; render(); }
      openAuth(auth);
      return;
    }
    if (authDialog.open) authDialog.close();
    if (keysDialog.open) keysDialog.close();
    if (connectDialog.open) connectDialog.close();
    closeBoardMenu();
    rendered = true;
    restoreStop?.();
    state = readHash();
    openMenu = null;
    if (toHash(state) !== location.hash) history.replaceState(history.state, "", toHash(state));
    const saved = trackEntry();
    render();
    if (saved !== undefined) restoreScroll(saved);
    else if (state.view !== "app" && window.scrollY) window.scrollTo(0, 0); // a new filter starts at the top
    else if (state.view !== "app" && window.scrollY) window.scrollTo(0, 0); // a new filter starts at the top
  }
  window.addEventListener("hashchange", sync, { signal });
  sync();

  return () => {
    restoreStop?.();
    flushClicks();
    ac.abort();
    history.scrollRestoration = prevRestoration;
    closeSuggest();
    clearTimeout(lbStatusTimer);
    dropFilm();
    topbar.classList.remove("search-open");
    if (!$("#lightbox").hidden) { $("#lightbox").hidden = true; document.body.style.overflow = ""; }
    if ($("#removal").open) $("#removal").close();
    $("#board-menu").hidden = true;
    // The auth, keys and connect dialogs stay as they are: their close events would fire after the next mount and rewrite the hash.
  };
}
