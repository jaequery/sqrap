// Design tokens of a prepared page, measured from the live DOM's computed
// styles: fonts and the h1/h2/h3/body type scale, the spacing rhythm, content
// max-width and grid columns, corner radii, the primary and secondary button
// and the link style. Stored per screen (screens.tokens, migration 020) and
// handed to agents next to the palette (lib/agent-api.js, lib/agent-catalog.js).
//
// Every value is what getComputedStyle reports (px, hex colors), so it matches
// devtools for the same element. Fields the page has no evidence for are null.

export const TOKENS_VERSION = 1;

// Runs in the page. Returns the tokens object (see lib/openapi.js "Tokens").
function measure() {
  const MAX_ELEMENTS = 8000;
  const vw = document.documentElement.clientWidth || innerWidth;
  const sy = scrollY;

  const px = (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
  };
  const hex = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || "");
    if (!m) return null;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number.parseFloat);
    if (parts.length > 3 && parts[3] < 0.5) return null; // transparent enough to show what is behind
    return "#" + parts.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  };
  const family = (f) => (f || "").split(",")[0].trim().replace(/^["']|["']$/g, "") || null;
  const visible = (el, s = getComputedStyle(el)) => {
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
  // Most common key in a Map of key → weight; ties keep the first seen.
  const top = (tally) => {
    let best = null;
    for (const [k, n] of tally) if (best === null || n > best[1]) best = [k, n];
    return best ? best[0] : null;
  };
  const add = (tally, key, n = 1) => key != null && tally.set(key, (tally.get(key) || 0) + n);

  const all = [...document.body.querySelectorAll("*")].slice(0, MAX_ELEMENTS);
  const styles = new Map();
  const style = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };

  /* ---------- Type ---------- */

  const typeOf = (el) => {
    const s = style(el);
    const size = px(s.fontSize);
    const lh = s.lineHeight === "normal" ? null : px(s.lineHeight);
    return {
      family: family(s.fontFamily), size, weight: Number(s.fontWeight) || null,
      lineHeight: lh && size ? Math.round((lh / size) * 100) / 100 : null,
      letterSpacing: s.letterSpacing === "normal" ? null : px(s.letterSpacing),
    };
  };
  const firstVisible = (sel) => [...document.querySelectorAll(sel)].find((el) => el.textContent.trim() && visible(el, style(el)));
  // Largest visible text in the first 1.5 viewports, for pages without an <h1>.
  const largestText = () => {
    let best = null;
    for (const el of all) {
      if (!ownText(el)) continue;
      const s = style(el);
      if (!visible(el, s)) continue;
      const y = el.getBoundingClientRect().top + sy;
      if (y > innerHeight * 1.5) continue;
      const size = px(s.fontSize);
      if (!best || size > best.size) best = { el, size };
    }
    return best?.el ?? null;
  };
  // Body text: the size and family most of the paragraph text is set in. List
  // and table cells count only on pages with little <p> text: elsewhere they
  // are often product mock-ups set in another face.
  const bodyEl = () => {
    const pText = [...document.querySelectorAll("p")].reduce((n, el) => n + el.textContent.trim().length, 0);
    // By family and size first, so one face set in two weights is not split;
    // then the weight most of that text uses.
    const tally = new Map();
    const weights = new Map();
    for (const el of document.querySelectorAll(pText >= 300 ? "p" : "p, li, dd, td")) {
      const s = style(el);
      if (!visible(el, s)) continue;
      const len = el.textContent.trim().length;
      if (len < 20) continue;
      const key = `${s.fontFamily}|${s.fontSize}`;
      add(tally, key, len);
      if (!weights.has(key)) weights.set(key, new Map());
      const byWeight = weights.get(key);
      const prev = byWeight.get(s.fontWeight);
      byWeight.set(s.fontWeight, { el: prev?.el ?? el, n: (prev?.n ?? 0) + len });
    }
    const best = weights.get(top(tally));
    if (!best) return document.body;
    return [...best.values()].sort((a, b) => b.n - a.n)[0].el;
  };

  const h1 = firstVisible("h1") ?? largestText();
  const h2 = firstVisible("h2");
  const h3 = firstVisible("h3");
  const body = bodyEl();
  const type = {
    h1: h1 ? typeOf(h1) : null,
    h2: h2 ? typeOf(h2) : null,
    h3: h3 ? typeOf(h3) : null,
    body: typeOf(body),
  };
  const fonts = {
    heading: type.h1?.family ?? type.h2?.family ?? null,
    body: type.body.family,
  };

  /* ---------- Layout ---------- */

  // Wide visible blocks: the layout skeleton (sections, containers, rows).
  const wide = all.filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.5 || r.height < 24) return false;
    const s = style(el);
    return visible(el, s) && s.display !== "inline" && s.position !== "fixed";
  });

  // Vertical gaps between stacked visible children of wide blocks, plus their
  // vertical padding, rounded to 4px. ≥ 48px is section rhythm, under it block rhythm.
  const sectionGaps = new Map();
  const blockGaps = new Map();
  const gap = (v) => {
    if (v == null || v < 4 || v > 320) return;
    const r = Math.round(v / 4) * 4;
    add(r >= 48 ? sectionGaps : blockGaps, r);
  };
  for (const el of wide) {
    const s = style(el);
    gap(px(s.paddingTop));
    gap(px(s.paddingBottom));
    const kids = [...el.children].filter((k) => visible(k, style(k)) && style(k).position !== "absolute" && style(k).position !== "fixed");
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1].getBoundingClientRect();
      const b = kids[i].getBoundingClientRect();
      if (b.top >= a.bottom - 1) gap(b.top - a.bottom);
    }
  }
  const common = (tally, n) => [...tally].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

  // Content max-width: the most common width of horizontally centered,
  // max-width-limited containers.
  const maxWidths = new Map();
  for (const el of wide) {
    const s = style(el);
    const mw = px(s.maxWidth);
    if (!mw || mw < 480 || mw >= vw) continue;
    const r = el.getBoundingClientRect();
    if (Math.abs(r.left - (vw - r.right)) > 24) continue;
    add(maxWidths, Math.round(mw), r.height);
  }

  // Grid columns: the most common column count of grid and flex rows that are
  // wide enough to be layout, weighted by height.
  const columns = new Map();
  const colGaps = new Map();
  for (const el of all) {
    const s = style(el);
    if (!/grid|flex/.test(s.display)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.5 || r.height < 80 || !visible(el, s)) continue;
    let n = 0;
    if (s.display.includes("grid")) {
      n = s.gridTemplateColumns === "none" ? 0 : s.gridTemplateColumns.trim().split(/\s+(?![^(]*\))/).length;
    } else if (!s.flexDirection.startsWith("column")) {
      const kids = [...el.children].filter((k) => visible(k, style(k)) && k.getBoundingClientRect().width > 60);
      const row = kids.filter((k) => Math.abs(k.getBoundingClientRect().top - (kids[0]?.getBoundingClientRect().top ?? 0)) < 4);
      n = row.length;
    }
    if (n < 2 || n > 12) continue;
    add(columns, n, r.height);
    const cg = px(s.columnGap);
    if (cg) add(colGaps, `${n}|${Math.round(cg)}`, r.height);
  }
  const cols = top(columns);
  const colGap = cols ? top(new Map([...colGaps].filter(([k]) => k.startsWith(`${cols}|`)))) : null;

  /* ---------- Radii ---------- */

  const radius = (s) => {
    const r = px(s.borderTopLeftRadius);
    return r == null ? null : Math.min(r, 9999);
  };
  const inputs = new Map();
  for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea, select")) {
    const s = style(el);
    if (visible(el, s)) add(inputs, radius(s));
  }
  // Cards: medium boxes that stand out (own background, border or shadow).
  const cards = new Map();
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width < 160 || r.height < 100 || r.width > vw * 0.95) continue;
    const s = style(el);
    if (el.matches("button, [role=button], input") || !visible(el, s)) continue;
    const boxed = hex(s.backgroundColor) || px(s.borderTopWidth) > 0 || s.boxShadow !== "none";
    // Pills and circles (avatars, badges) are not card corners.
    if (boxed && radius(s) > 0 && radius(s) < Math.min(r.width, r.height) / 4) add(cards, radius(s));
  }

  /* ---------- Buttons and links ---------- */

  const buttonStyle = (el) => {
    const s = style(el);
    const bw = px(s.borderTopWidth);
    return {
      background: hex(s.backgroundColor), color: hex(s.color), radius: radius(s),
      padding: `${Math.round(px(s.paddingTop))}px ${Math.round(px(s.paddingRight))}px`,
      fontWeight: Number(s.fontWeight) || null, fontSize: px(s.fontSize),
      border: bw > 0 && s.borderTopStyle !== "none" && hex(s.borderTopColor) ? `${bw}px ${s.borderTopStyle} ${hex(s.borderTopColor)}` : null,
    };
  };
  const buttons = new Map();
  const buttonRadii = new Map();
  for (const el of document.querySelectorAll("button, [role=button], input[type=submit], input[type=button], a")) {
    const s = style(el);
    if (!visible(el, s)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 24 || r.height > 88 || r.width < 40 || r.width > 480) continue;
    const text = (el.value || el.textContent || "").trim();
    if (!text || text.length > 40) continue;
    const b = buttonStyle(el);
    // A button looks like one: filled or outlined, with horizontal padding.
    if (!b.background && !b.border) continue;
    if (px(s.paddingLeft) < 6) continue;
    add(buttonRadii, b.radius);
    const key = JSON.stringify(b);
    const y = r.top + sy;
    const prev = buttons.get(key);
    // Weight: count, with buttons in the first fold counting double (the CTA).
    const w = y < innerHeight ? 2 : 1;
    buttons.set(key, { style: b, weight: (prev?.weight ?? 0) + w, first: Math.min(prev?.first ?? Infinity, y) });
  }
  const ranked = [...buttons.values()].sort((a, b) => b.weight - a.weight || a.first - b.first);
  const pageBg = hex(style(document.body).backgroundColor) ?? hex(style(document.documentElement).backgroundColor) ?? "#FFFFFF";
  const primary = ranked.find((b) => b.style.background && b.style.background !== pageBg) ?? ranked[0] ?? null;
  const secondary = ranked.find((b) => b !== primary && (b.style.background !== primary?.style.background || b.style.border !== primary?.style.border)) ?? null;

  const links = new Map();
  for (const el of document.querySelectorAll("p a, li a, dd a, td a, article a")) {
    if (el.closest("nav, header, footer")) continue;
    const s = style(el);
    if (!visible(el, s) || hex(s.backgroundColor)) continue;
    add(links, JSON.stringify({ color: hex(s.color), underline: s.textDecorationLine.includes("underline") }));
  }
  const link = top(links);

  return {
    version: 0, // set by the caller
    viewport: vw,
    fonts,
    type,
    spacing: { sections: common(sectionGaps, 3), blocks: common(blockGaps, 3) },
    layout: { maxWidth: top(maxWidths), columns: cols, columnGap: colGap ? Number(colGap.split("|")[1]) : null },
    radius: { button: top(buttonRadii), card: top(cards), input: top(inputs) },
    buttons: { primary: primary?.style ?? null, secondary: secondary?.style ?? null },
    link: link ? JSON.parse(link) : null,
  };
}

// The tokens of the page as it stands (prepared, scrolled to the top), or null
// when measuring fails: tokens are extra facts and must never fail a capture.
export async function extractTokens(page) {
  try {
    const tokens = await page.evaluate(measure);
    return tokens ? { ...tokens, version: TOKENS_VERSION } : null;
  } catch (err) {
    console.warn(`tokens: could not measure ${page.url()}: ${err.message.split("\n")[0]}`);
    return null;
  }
}
