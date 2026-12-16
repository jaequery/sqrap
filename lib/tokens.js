// Design tokens (screens.tokens, measured at capture by pipeline/tokens.js) as
// one compact line for markdown readers: /designs/<domain>.md and /llms-full.txt.

// Radii from 999px up are pills.
const r = (v) => (v >= 999 ? "pill" : `${v}px`);

const t = (x) => x && [
  x.size != null && `${x.size}px`,
  x.lineHeight != null && `/${x.lineHeight}`,
  x.weight != null && ` ${x.weight}`,
].filter(Boolean).join("");

const btn = (b) => b && [
  b.background ? `${b.background} fill` : "no fill",
  b.color && `${b.color} text`,
  b.radius != null && `radius ${r(b.radius)}`,
  b.padding && `padding ${b.padding}`,
  b.fontWeight && `weight ${b.fontWeight}`,
  b.border && `border ${b.border}`,
].filter(Boolean).join(", ");

// A compact, human-readable summary of a tokens object, for the `Tokens:`
// lines of /designs/<domain>.md and /llms-full.txt. Empty for no tokens.
export function tokensLine(tokens) {
  if (!tokens || typeof tokens !== "object") return "";
  const { fonts = {}, type = {}, spacing = {}, layout = {}, radius = {}, buttons = {}, link } = tokens;
  const parts = [
    (fonts.heading || fonts.body) && `fonts ${fonts.heading || "—"} (headings), ${fonts.body || "—"} (body)`,
    ["h1", "h2", "h3", "body"].some((k) => type[k]) && `type ${["h1", "h2", "h3", "body"].filter((k) => type[k]).map((k) => `${k} ${t(type[k])}`).join(" · ")}`,
    (spacing.sections?.length || spacing.blocks?.length) && `spacing ${[
      spacing.sections?.length && `sections ${spacing.sections.join("/")}px`,
      spacing.blocks?.length && `blocks ${spacing.blocks.join("/")}px`,
    ].filter(Boolean).join(", ")}`,
    layout.maxWidth && `max-width ${layout.maxWidth}px`,
    layout.columns && `grid ${layout.columns} columns${layout.columnGap ? ` (gap ${layout.columnGap}px)` : ""}`,
    ["button", "card", "input"].some((k) => radius[k] != null) && `radius ${["button", "card", "input"].filter((k) => radius[k] != null).map((k) => `${k} ${r(radius[k])}`).join(", ")}`,
    buttons.primary && `primary button ${btn(buttons.primary)}`,
    buttons.secondary && `secondary button ${btn(buttons.secondary)}`,
    link?.color && `links ${link.color}${link.underline ? " underlined" : ", no underline"}`,
  ].filter(Boolean);
  return parts.join("; ");
}

// A stored tokens value (a JSONB object, or JSON text from older readers) as
// an object, or null when there is none.
export function tokensOf(value) {
  if (value == null) return null;
  if (typeof value === "object") return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
