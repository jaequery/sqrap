// Finds a page's top-level visual blocks (nav, hero, feature bands, footer...)
// so each can be cropped out of the full-page screenshot.
import { SECTION_TYPES } from "../lib/taxonomy.js";

export const MAX_SECTIONS = 20;
const MIN_HEIGHT = 160;
const TINY = 120; // blocks shorter than this merge into a neighbour

// Runs in the page. Returns [{ y, height, tag, id, class }] in css px, top to bottom.
function collectBlocks({ minHeight, maxHeight }) {
  const vw = document.documentElement.clientWidth;
  const scrollY = window.scrollY;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { y: Math.round(r.top + scrollY), height: Math.round(r.height), width: r.width };
  };
  const shown = (el) => {
    const s = getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden" && s.position !== "fixed" && s.position !== "absolute";
  };
  const semantic = (el) => /^(HEADER|NAV|SECTION|FOOTER|ARTICLE|ASIDE)$/.test(el.tagName) ||
    /section/i.test(typeof el.className === "string" ? el.className : "");
  const wide = (el) => box(el).width >= vw * 0.8;
  // Visible children; `display: contents` wrappers have no box, so their children stand in.
  const kids = (el) => [...el.children].flatMap((c) => {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|META)$/.test(c.tagName)) return [];
    if (getComputedStyle(c).display === "contents") return kids(c);
    return shown(c) ? [c] : [];
  });

  // Descend through single-child wrappers (#__next > div > main ...) until a level
  // with several wide children: that level is the page's stack of sections.
  let root = document.body;
  for (let depth = 0; depth < 8; depth++) {
    const wideKids = kids(root).filter((c) => wide(c) && box(c).height > 0);
    if (wideKids.length >= 3) break;
    const biggest = wideKids.sort((a, b) => box(b).height - box(a).height)[0];
    if (!biggest || box(biggest).height < window.innerHeight * 0.5) break;
    root = biggest;
  }

  // The element under `el` (through single-child wrappers) whose children stack
  // two or more section-sized blocks, or null.
  const stackOf = (el) => {
    for (let n = el, depth = 0; n && depth < 6; depth++) {
      const ks = kids(n).filter((c) => box(c).width >= vw * 0.5 && box(c).height > 0);
      const big = ks.filter((c) => box(c).height >= minHeight);
      if (big.length >= 2) return n;
      n = big.length === 1 ? big[0] : ks.length === 1 ? ks[0] : null;
    }
    return null;
  };

  const out = [];
  const visit = (parent, level) => {
    for (const el of kids(parent)) {
      const b = box(el);
      // Top level wants full-bleed bands; inside a container, centered content columns count too.
      if (b.height <= 0 || b.width < vw * (level ? 0.5 : 0.8)) continue;
      // A <main>, or any block taller than 1.5 screens that stacks section-sized
      // children, holds sections of its own.
      const tall = !/^(HEADER|NAV|FOOTER)$/.test(el.tagName) && b.height > window.innerHeight * 1.5;
      const inner = (el.tagName === "MAIN" || tall) && level < 4 ? stackOf(el) : null;
      if (inner) { visit(inner, level + 1); continue; }
      if (b.height < minHeight && !/^(HEADER|NAV)$/.test(el.tagName) && !semantic(el)) {
        if (b.height >= 24) out.push({ y: b.y, height: b.height, tag: el.tagName.toLowerCase(), id: el.id || "", class: "", small: true });
        continue;
      }
      out.push({
        y: b.y, height: b.height, tag: el.tagName.toLowerCase(), id: el.id || "",
        class: typeof el.className === "string" ? el.className.slice(0, 200) : "",
      });
    }
  };
  visit(root, 0);
  return out
    .filter((s) => s.y < maxHeight)
    .map((s) => ({ ...s, y: Math.max(0, s.y), height: Math.min(s.height, maxHeight - Math.max(0, s.y)) }))
    .sort((a, b) => a.y - b.y);
}

// Merges tiny blocks into the block that follows, folds overlaps into the outer
// block, and clamps everything to the captured height.
export function tidySections(blocks, captureHeight) {
  const merged = [];
  let carry = null;
  for (const b of blocks) {
    let s = { ...b };
    if (carry) {
      const top = Math.min(carry.y, s.y);
      s = { ...s, y: top, height: Math.max(carry.y + carry.height, s.y + s.height) - top };
      carry = null;
    }
    const prev = merged[merged.length - 1];
    if (prev && s.y < prev.y + prev.height - 8) {
      prev.height = Math.max(prev.y + prev.height, s.y + s.height) - prev.y;
      continue;
    }
    if (s.small || s.height < TINY) carry = s;
    else merged.push(s);
  }
  if (carry && merged.length) {
    const last = merged[merged.length - 1];
    last.height = Math.max(last.y + last.height, carry.y + carry.height) - last.y;
  }
  return merged
    .map(({ small, ...s }) => ({ ...s, height: Math.min(s.height, captureHeight - s.y) }))
    .filter((s) => s.height >= MIN_HEIGHT || (s.height >= 40 && /^(header|nav|footer)$/.test(s.tag)))
    .slice(0, MAX_SECTIONS);
}

export async function findSections(page, captureHeight) {
  const blocks = await page.evaluate(collectBlocks, { minHeight: MIN_HEIGHT, maxHeight: captureHeight });
  return tidySections(blocks, captureHeight);
}

// A first guess at the section type from tag and class names; the AI judge refines it.
export function guessSectionType(s, index, count) {
  const type = guess(s, index, count);
  return SECTION_TYPES.includes(type) ? type : null;
}

function guess(s, index, count) {
  const hint = `${s.tag} ${s.id} ${s.class}`.toLowerCase();
  if (s.tag === "nav" || (s.tag === "header" && index === 0 && s.height < 200) || /\bnav(bar|igation)?\b/.test(hint)) return "Navigation";
  if (s.tag === "footer" || /footer/.test(hint) || (index === count - 1 && /bottom/.test(hint))) return "Footer";
  if (/hero|masthead|banner|jumbotron/.test(hint)) return "Hero";
  if (/pricing|plans/.test(hint)) return "Pricing table";
  if (/faq|questions/.test(hint)) return "FAQ";
  if (/testimonial|review|quote/.test(hint)) return "Testimonials";
  if (/logo|customers|trusted|brands/.test(hint)) return "Logo cloud";
  if (/newsletter|subscribe/.test(hint)) return "Newsletter";
  if (/stat|metric|number/.test(hint)) return "Stats";
  if (/team|people/.test(hint)) return "Team";
  if (/gallery|showcase|portfolio/.test(hint)) return "Gallery";
  if (/cta|call-to-action|get-started|signup/.test(hint)) return "CTA";
  if (/feature|benefit/.test(hint)) return "Features";
  if (index <= 1 && s.y < 1000) return "Hero";
  return null;
}

/* ---------- Layout outline ---------- */

// Version of the outline measurement (sections.outline.version).
export const OUTLINE_VERSION = 1;

// Runs in the page. For each band { y, height } (css px, page coordinates, as
// cut by findSections) returns its layout outline: the main row's column count
// and what each column holds, the headline's alignment, and counts of the main
// elements. See lib/openapi.js "Outline" for the fields.
function outlineBands({ bands }) {
  const MAX_ELEMENTS = 15000;
  const vw = document.documentElement.clientWidth || innerWidth;
  const sy = scrollY;
  const styles = new Map();
  const style = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };
  const px = (v) => Number.parseFloat(v) || 0;
  const rects = new Map();
  const rect = (el) => {
    if (!rects.has(el)) {
      const r = el.getBoundingClientRect();
      rects.set(el, { x: r.left, y: r.top + sy, w: r.width, h: r.height, r: r.right, b: r.bottom + sy });
    }
    return rects.get(el);
  };
  const shown = (el) => {
    const s = style(el);
    return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) !== 0;
  };
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data).join(" ").replace(/\s+/g, " ").trim();
  const filled = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s.backgroundColor || "");
    const parts = m ? m[1].split(/[\s,/]+/).filter(Boolean).map(Number.parseFloat) : [];
    return parts.length >= 3 && !(parts.length > 3 && parts[3] < 0.5);
  };
  const bordered = (s) => px(s.borderTopWidth) > 0 && s.borderTopStyle !== "none";
  // Looks like a button: a short label, filled or outlined, with horizontal padding.
  const isCta = (el) => {
    if (!el.matches("button, [role=button], input[type=submit], input[type=button], a")) return false;
    const r = rect(el);
    if (r.h < 24 || r.h > 88 || r.w < 40 || r.w > 480) return false;
    const text = (el.value || el.textContent || "").trim();
    if (!text || text.length > 40) return false;
    const s = style(el);
    return (filled(s) || bordered(s)) && px(s.paddingLeft) >= 6;
  };
  const bgImage = (el) => /url\(/.test(style(el).backgroundImage || "");
  // A picture-sized image, illustration or video, not an icon.
  const mediaKind = (el) => {
    const r = rect(el);
    if (r.w < 120 || r.h < 80) return null;
    if (el.tagName === "VIDEO" || (el.tagName === "IFRAME" && /youtube|vimeo|wistia|loom/.test(el.src || ""))) return "video";
    if (/^(IMG|CANVAS)$/.test(el.tagName)) return "image";
    if (el.tagName === "svg" && !el.parentElement?.closest("svg")) return "image";
    if (r.w >= 200 && r.h >= 150 && bgImage(el)) return "image";
    return null;
  };
  // A logo-sized image: small, wider than an icon.
  const isLogo = (el) => {
    if (!/^(IMG|svg)$/.test(el.tagName) || el.parentElement?.closest("svg, button, [role=button]")) return false;
    const r = rect(el);
    return r.w >= 40 && r.w <= 260 && r.h >= 12 && r.h <= 90;
  };
  const kidsOf = (el) => [...el.children].flatMap((c) => {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|META)$/.test(c.tagName)) return [];
    if (style(c).display === "contents") return kidsOf(c);
    return shown(c) ? [c] : [];
  });
  // Elements laid out in rows: [[el, …], …] by top, left to right.
  const rowsOf = (els) => {
    const rows = [];
    for (const el of [...els].sort((a, b) => rect(a).y - rect(b).y || rect(a).x - rect(b).x)) {
      const r = rect(el);
      const row = rows.find((row) => row.some((o) => {
        const q = rect(o);
        return Math.min(r.b, q.b) - Math.max(r.y, q.y) > Math.min(r.h, q.h) * 0.5;
      }));
      if (row) row.push(el);
      else rows.push([el]);
    }
    for (const row of rows) row.sort((a, b) => rect(a).x - rect(b).x);
    return rows;
  };
  const disjoint = (row) => row.every((el, i) => !i || rect(el).x >= rect(row[i - 1]).r - 4);

  // Every element, once, in the band its centre falls in.
  const all = [...document.body.querySelectorAll("*")].slice(0, MAX_ELEMENTS);
  const inBand = bands.map(() => []);
  for (const el of all) {
    const r = rect(el);
    if (r.w <= 0 || r.h <= 0) continue;
    const cy = r.y + r.h / 2;
    const i = bands.findIndex((b) => cy >= b.y && cy < b.y + b.height && r.h <= b.height + 8);
    if (i >= 0) inBand[i].push(el);
  }

  return bands.map((band, bi) => {
    const els = inBand[bi].filter((el) => !el.closest("[aria-hidden=true]") || el.tagName === "IMG");
    const visible = els.filter(shown);
    const onScreen = (el) => rect(el).x >= -4 && rect(el).r <= vw + 4;

    // Inside a button-sized control (a label, not a whole clickable card).
    const inControl = (el, sel = "button, [role=button]") => {
      const c = el.closest(sel);
      return !!c && rect(c).h <= 88;
    };

    /* Headline and text */
    let headline = null;
    let headSize = 0;
    let textChars = 0;
    let subcopy = false;
    for (const el of visible) {
      const text = ownText(el);
      if (!text || inControl(el)) continue;
      const size = px(style(el).fontSize);
      const heading = /^H[1-3]$/.test(el.tagName) || size >= (vw < 600 ? 20 : 24);
      if (heading && text.length <= 200 && size > headSize && onScreen(el)) {
        headline = el;
        headSize = size;
      }
      textChars += text.length;
    }
    // Text an h1–h3 holds inside spans counts as its own.
    if (headline && !/^H[1-3]$/.test(headline.tagName)) {
      const h = headline.closest("h1, h2, h3");
      if (h && els.includes(h)) headline = h;
    }
    for (const el of visible) {
      if (headline && (headline.contains(el) || el.contains(headline))) continue;
      const text = ownText(el) || (el.tagName === "P" ? el.textContent.replace(/\s+/g, " ").trim() : "");
      if (text.length >= 40 && px(style(el).fontSize) < (headSize || 99) && !inControl(el, "a, button, [role=button]") && !el.closest("nav, li")) { subcopy = true; break; }
    }

    /* Buttons, media, logos */
    const ctas = visible.filter((el) => onScreen(el) && isCta(el) && !el.parentElement?.closest("button, [role=button], a")).length;
    const media = visible.map((el) => [el, mediaKind(el)]).filter(([el, k]) => k && onScreen(el))
      // An image inside a counted picture-sized container counts once.
      .filter(([el], _, list) => !list.some(([o]) => o !== el && o.contains(el)));
    const images = media.filter(([, k]) => k === "image").length;
    const videos = media.filter(([, k]) => k === "video").length;
    const logoRows = rowsOf(visible.filter((el) => isLogo(el) && onScreen(el))).filter((row) => row.length >= 4);
    const logos = logoRows.reduce((n, row) => n + new Set(row.map((el) => el.currentSrc || el.outerHTML.slice(0, 200))).size, 0);

    /* Cards: three or more siblings of about the same size, each with content */
    let cards = 0;
    let cardSet = new Set();
    for (const el of visible) {
      const kids = kidsOf(el).filter((c) => rect(c).w >= 120 && rect(c).h >= 100 && onScreen(c));
      if (kids.length < 3) continue;
      const w = kids.map((c) => rect(c).w).sort((a, b) => a - b)[Math.floor(kids.length / 2)];
      const h = kids.map((c) => rect(c).h).sort((a, b) => a - b)[Math.floor(kids.length / 2)];
      const alike = kids.filter((c) => Math.abs(rect(c).w - w) <= w * 0.12 && Math.abs(rect(c).h - h) <= h * 0.3 &&
        (c.textContent.trim().length >= 10 || c.querySelector("img, svg, video, picture")));
      if (alike.length < 3 || w > vw * 0.95) continue;
      // Stacked full-width blocks (one per row) are cards only when they look boxed.
      const sideBySide = rowsOf(alike).some((row) => row.length >= 2);
      if (!sideBySide && !alike.every((c) => filled(style(c)) || bordered(style(c)) || style(c).boxShadow !== "none")) continue;
      if (alike.length > cards) { cards = alike.length; cardSet = new Set(alike); }
    }

    /* Columns: the row of side-by-side blocks that covers the most of the band */
    let best = null;
    for (const el of visible) {
      const kids = kidsOf(el).filter((c) => rect(c).w >= vw * 0.12 && rect(c).h >= 60 && onScreen(c));
      if (kids.length < 2) continue;
      for (const row of rowsOf(kids)) {
        if (row.length < 2 || !disjoint(row)) continue;
        const span = rect(row[row.length - 1]).r - rect(row[0]).x;
        const height = Math.max(...row.map((c) => rect(c).h));
        if (span < vw * 0.45 || height < Math.max(60, band.height * 0.15)) continue;
        const score = span * height;
        if (!best || score > best.score) best = { row, score, top: Math.min(...row.map((c) => rect(c).y)) };
      }
    }
    // What a column holds, from what covers it.
    const kindOf = (col) => {
      if (cardSet.has(col)) return "card";
      const r = rect(col);
      const area = r.w * r.h || 1;
      const inside = media.filter(([el]) => col.contains(el));
      const cover = (k) => inside.filter(([, kk]) => kk === k).reduce((n, [el]) => n + rect(el).w * rect(el).h, 0) / area;
      if (cover("video") >= 0.25) return "video";
      if (cover("image") >= 0.35 || ((mediaKind(col) === "image") && !col.textContent.trim())) return "image";
      if (col.querySelector("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea, select")) return "form";
      if ([...cardSet].filter((c) => col.contains(c)).length >= 2) return "cards";
      if (col.textContent.trim()) return "text";
      return inside.length ? "image" : "other";
    };
    const columns = best ? best.row.length : 1;
    const arrangement = best ? best.row.map(kindOf) : [];
    // A headline or text block above the main row (a centred intro over cards).
    const intro = !!best && !!headline && !best.row.some((c) => c.contains(headline)) && rect(headline).b <= best.top + 4;

    /* Alignment of the headline (else the first text), from where its lines sit */
    let align = null;
    const anchor = headline || visible.find((el) => ownText(el).length >= 20 && onScreen(el));
    if (anchor) {
      const ta = style(anchor).textAlign;
      const range = document.createRange();
      range.selectNodeContents(anchor);
      // One box per line: [left, right], top to bottom.
      const lines = [];
      for (const q of range.getClientRects()) {
        if (q.width < 2) continue;
        const line = lines.find((l) => Math.abs(l.top - q.top) < q.height / 2);
        if (line) { line.left = Math.min(line.left, q.left); line.right = Math.max(line.right, q.right); }
        else lines.push({ top: q.top, left: q.left, right: q.right });
      }
      const same = (vals) => Math.max(...vals) - Math.min(...vals) <= 3;
      const widths = lines.map((l) => l.right - l.left);
      if (ta === "center") align = "center";
      else if (ta === "right" || ta === "end") align = "right";
      else if (lines.length >= 2 && !same(widths)) {
        align = same(lines.map((l) => l.left)) ? "left" : same(lines.map((l) => (l.left + l.right) / 2)) ? "center" : same(lines.map((l) => l.right)) ? "right" : "left";
      } else if (lines.length) {
        // One line (or lines of one width): compare its margins inside the nearest wider box.
        const left = Math.min(...lines.map((l) => l.left));
        const right = Math.max(...lines.map((l) => l.right));
        let box = anchor;
        while (box && box !== document.body && rect(box).w < right - left + 40) box = box.parentElement;
        const b = box ? box.getBoundingClientRect() : { left: 0, right: vw };
        const gapL = left - b.left;
        const gapR = b.right - right;
        align = Math.abs(gapL - gapR) <= Math.max(8, (gapL + gapR) * 0.1) ? "center" : gapL < gapR ? "left" : "right";
      }
    }

    return {
      version: 0, // set by the caller
      viewport: vw,
      height: Math.round(band.height),
      columns,
      arrangement,
      intro,
      align,
      elements: { headline: !!headline, subcopy, ctas, images, videos, logos, cards },
    };
  });
}

// The layout outline of each section (same order), measured on the page as
// it stands after findSections. null entries (or all null) when measuring
// fails: the outline is an extra fact and must never fail a capture.
export async function outlineSections(page, sections) {
  if (!sections.length) return [];
  try {
    const out = await page.evaluate(outlineBands, { bands: sections.map(({ y, height }) => ({ y, height })) });
    return out.map((o) => (o ? { ...o, version: OUTLINE_VERSION } : null));
  } catch (err) {
    console.warn(`outline: could not measure ${page.url()}: ${err.message.split("\n")[0]}`);
    return sections.map(() => null);
  }
}
