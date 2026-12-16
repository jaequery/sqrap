// Section layout outlines (sections.outline, measured at capture by
// outlineSections in pipeline/sections.js) as one human line per section, e.g.
// "hero: 2 columns, text left / image right, left-aligned, ~720px tall;
// headline, subcopy, 2 CTAs, 1 image", for the agent records (lib/agent-api.js,
// lib/agent-mcp.js) and the `Layout:` lists of /designs/<domain>.md and
// /llms-full.txt (lib/agent-catalog.js).

const SIDES = { 2: ["left", "right"], 3: ["left", "center", "right"] };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "2 columns, text left / image right", "3 columns of cards", "4 columns: text / image / text / form".
function columnsText(columns, kinds) {
  if (!(columns >= 2)) return "single column";
  if (!kinds?.length) return `${columns} columns`;
  if (kinds.every((k) => k === kinds[0])) return `${columns} columns of ${kinds[0] === "card" ? "cards" : kinds[0]}`;
  if (SIDES[columns]) return `${columns} columns, ${kinds.map((k, i) => `${k} ${SIDES[columns][i]}`).join(" / ")}`;
  return `${columns} columns: ${kinds.join(" / ")}`;
}

// The outline of a section record as one line, starting with its type (the
// judge may refine the type after capture, so it is read from the row, not the
// outline). A section without an outline still gets its type and height.
export function outlineLine(type, outline, height = null) {
  const name = (type || "Other").toLowerCase();
  const tall = outline?.height ?? height;
  const parts = [];
  if (outline) {
    parts.push(`${outline.intro ? "heading above " : ""}${columnsText(outline.columns, outline.arrangement)}`);
    if (outline.align) parts.push(outline.align === "center" ? "centered" : `${outline.align}-aligned`);
  }
  if (tall) parts.push(`~${Math.round(tall)}px tall`);
  const e = outline?.elements;
  const items = e ? [
    e.headline && "headline",
    e.subcopy && "subcopy",
    e.ctas && plural(e.ctas, "CTA"),
    e.images && plural(e.images, "image"),
    e.videos && plural(e.videos, "video"),
    e.logos && `logo row (${plural(e.logos, "logo")})`,
    e.cards && plural(e.cards, "card"),
  ].filter(Boolean) : [];
  return `${name}: ${parts.join(", ") || "no outline"}${items.length ? `; ${items.join(", ")}` : ""}`;
}

// A stored outline value (a JSONB object, or JSON text from older readers) as
// an object, or null when there is none.
export function outlineOf(value) {
  if (value == null) return null;
  if (typeof value === "object") return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
