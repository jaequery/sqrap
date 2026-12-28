// What the operator API accepts from a machine that captured a page
// (lib/operator-capture.js). Server only. The machine opens strangers'
// websites, so nothing it sends is taken on trust: every field is checked
// against the vocabularies in lib/taxonomy.js and the limits the capture engine
// itself keeps to, and anything not listed here is dropped.
import { z } from "zod";
import { MAX_SECTIONS } from "../pipeline/sections.js";
import { checked } from "./operator.js";
import { AGENT_IMAGE, PAGE_PATTERNS, PLATFORMS, SECTION_TYPES } from "./taxonomy.js";

export const MAX_FILE_BYTES = 32 * 1024 * 1024; // a 12,000 px page of pure noise is 9.3 MB; real ones stay near 1
export const MAX_PAGE_BYTES = 256 * 1024 * 1024;
export const MAX_FILES = 600; // one page: two screens, 20 sections each, all in tiles
export const MAX_SUBPAGES = 8;
const MAX_TILES = 24; // a 12,000 px mobile page is 12
const MAX_FACTS = 20 * 1024;

// Image names, relative to the folder the server picked: what writeScreen
// (pipeline/capture.js) writes.
const TILE = "-agent(?:-\\d{1,2})?";
const NAMES = {
  screen: `[a-z0-9][a-z0-9-]{0,63}-(?:${PLATFORMS.map((p) => p.id).join("|")})`,
  section: "sections/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
};
const name = (kind, suffix) => z.string().regex(new RegExp(`^${NAMES[kind]}${suffix}\\.webp$`));
const anyName = z.string().regex(new RegExp(`^(?:${NAMES.screen}(?:-full|-lg|-sm|${TILE})|${NAMES.section}(?:-sm|${TILE})?)\\.webp$`));

const px = (max) => z.number().finite().min(0).max(max);
const size = z.number().int().min(1).max(16383);
const color = z.string().regex(/^#[0-9A-F]{6}$/);
const text = (max) => z.string().transform((s) => s.replace(/\0/g, "").slice(0, max));
const pagePath = z.string().max(300).regex(/^\/[^\s#\\]*$/);

// Measured facts (design tokens, outlines): plain JSON of the shape
// pipeline/tokens.js and pipeline/sections.js produce, with known top-level
// keys and short leaves.
function facts(keys) {
  const plain = (v, depth) => v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) ||
    (typeof v === "string" && v.length <= 200 && !v.includes("\0")) ||
    (depth < 5 && typeof v === "object" && (Array.isArray(v)
      ? v.length <= 24 && v.every((x) => plain(x, depth + 1))
      : Object.entries(v).length <= 24 && Object.entries(v).every(([k, x]) => /^\w{1,40}$/.test(k) && plain(x, depth + 1))));
  return z.record(z.string(), z.unknown())
    .refine((v) => Object.keys(v).every((k) => keys.includes(k)) && plain(v, 0) && JSON.stringify(v).length <= MAX_FACTS, "not what the capture measures")
    .nullable();
}
const tokens = facts(["version", "viewport", "fonts", "type", "spacing", "layout", "radius", "buttons", "link"]);
const outline = facts(["version", "viewport", "height", "columns", "arrangement", "intro", "align", "elements"]);

const tiles = (kind) => z.array(z.object({
  path: name(kind, TILE), width: size.max(AGENT_IMAGE.width.desktop), height: size.max(AGENT_IMAGE.maxHeight),
})).min(1).max(MAX_TILES);

const screen = z.object({
  screen: z.object({
    width: size, height: size, dominant: color, palette: z.array(color).min(1).max(5), tokens,
    fullPath: name("screen", "-full"), lgPath: name("screen", "-lg"), smPath: name("screen", "-sm"),
  }),
  agentTiles: tiles("screen"),
  sections: z.array(z.object({
    id: z.uuid(), type: z.enum(SECTION_TYPES).nullable(), y: px(50000), height: px(50000), outline,
    imgPath: name("section", ""), smPath: name("section", "-sm"), agentTiles: tiles("section"),
  })).max(MAX_SECTIONS),
  trimmed: z.record(z.string(), z.union([z.number().finite(), z.string().max(100), z.boolean(), z.null()])).nullable(),
  deduped: z.array(z.object({ y: px(50000), height: px(50000), of: px(50000) })).max(MAX_SECTIONS),
});

const page = z.object({
  path: pagePath, url: z.url({ protocol: /^https?$/ }).max(2000), title: text(500).nullable(), pattern: z.enum(PAGE_PATTERNS),
  screens: z.object(Object.fromEntries(PLATFORMS.map((p) => [p.id, screen]))),
});

const failure = z.object({
  // Anything the engine has no code for is "error"; an opt-out is the server's to say.
  code: z.enum(["redirected_offsite", "blocked", "robots_disallowed", "timeout", "error"]).catch("error"),
  message: text(500),
  // Only a hint: a bad one must not keep the failure itself from being recorded.
  finalUrl: z.url({ protocol: /^https?$/ }).max(2000).optional().catch(undefined),
});

const SCHEMAS = {
  claim: z.object({ key: z.string().regex(/^[\w-]{16,64}$/), kinds: z.array(z.enum(["capture", "finish"])).min(1).max(2) }),
  check: z.object({ url: z.url({ protocol: /^https?$/ }).max(2000).optional() }),
  uploads: z.object({
    files: z.array(z.object({ name: anyName, size: z.number().int().min(12).max(MAX_FILE_BYTES) })).min(1).max(MAX_FILES)
      .refine((files) => new Set(files.map((f) => f.name)).size === files.length, "the same name twice")
      .refine((files) => files.reduce((n, f) => n + f.size, 0) <= MAX_PAGE_BYTES, "too many bytes for one page"),
  }),
  page: z.object({ dir: z.string().regex(/^[\w/-]{1,120}$/), page }),
  done: z.object({
    paths: z.array(pagePath).max(MAX_SUBPAGES),
    skipped: z.array(z.object({ path: pagePath, code: z.string().regex(/^\w{1,40}$/).nullable().catch(null), message: text(500) })).max(MAX_SUBPAGES),
  }),
  failure,
};

// `body` checked and cleaned as `kind` (a key of SCHEMAS), or a 422.
export const parse = (kind, body) => checked(SCHEMAS[kind], body);
