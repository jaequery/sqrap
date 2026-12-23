// The hand-written OpenAPI 3.1 description of the agent API (app/api/v1),
// served at /api/v1/openapi.json. Keep it in step with the routes and the
// shapes in lib/agent-api.js. Enums come from lib/taxonomy.js.
import { ACCELERATORS, COLOR_BUCKETS, IMAGERY, INDUSTRIES, PAGE_PATTERNS, PLATFORMS, SECTION_TYPES, STYLES, THEMES } from "./taxonomy.js";
import {
  BRIEF_ABOUT, BRIEF_LIMIT, IMAGE_UPLOAD, MATCH_ABOUT, MATCH_BRIEF_MAX, MATCH_KINDS, MATCH_LIMIT, SIMILAR_KINDS, SIMILAR_LIMIT,
} from "./agent-api.js";
import { SCORE_KEYS } from "../pipeline/judge/schema.js";

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const nstr = (description, extra = {}) => ({ type: ["string", "null"], description, ...extra });
const ycBatch = nstr("Deprecated: use `accelerators` (its `yc` entry's batch). Y Combinator batch of the site's company, e.g. W26 (Winter 2026), X25 (Spring), S24 (Summer), F25 (Fall). Null when it is not a known YC company", { pattern: "^[WXSF][0-9]{2}$", deprecated: true });
const ycUrl = nstr("Deprecated: use `accelerators` (its `yc` entry's url). The company's page on ycombinator.com, when it is a YC company", { format: "uri", deprecated: true });
const int = (description) => ({ type: "integer", description });
const obj = (properties, required = Object.keys(properties), extra = {}) => ({ type: "object", properties, required, ...extra });
const accelerators = {
  type: "array",
  description: "Accelerator programs the site's company went through, matched by its exact domain, in this order: " + ACCELERATORS.map((a) => `${a.id} (${a.label})`).join(", ") + ". Empty when none",
  items: obj({
    program: str("Program id", { enum: ACCELERATORS.map((a) => a.id) }),
    name: str("Program name"),
    batch: nstr("The program's cohort: YC's batch (W26, X25, S24, F25), the Techstars cohort year (2025), the speedrun cohort (SR007); null for Founders Inc, which publishes none"),
    label: str("Badge text, e.g. YC W26, Techstars 2025, F.inc, Speedrun SR007"),
    url: nstr("The company's page on the program's site", { format: "uri" }),
  }),
};
const ok = (schema, description) => ({
  description,
  headers: {
    "X-RateLimit-Limit": { $ref: "#/components/headers/RateLimitLimit" },
    "X-RateLimit-Remaining": { $ref: "#/components/headers/RateLimitRemaining" },
  },
  content: { "application/json": { schema: obj({ data: schema }) } },
});
const errors = (...codes) => Object.fromEntries(codes.map((c) => [String(c), { $ref: `#/components/responses/E${c}` }]));
const list = (item) => obj({
  items: { type: "array", items: ref(item) },
  total: int("How many items match the filters"),
  next: nstr("Cursor of the next page; null on the last one"),
});

const FILTER_PARAMS = [
  { name: "q", in: "query", description: "Full-text search over site names, domains, taglines, page titles, patterns and section types", schema: { type: "string", maxLength: 100 } },
  { name: "platform", in: "query", schema: { type: "string", enum: PLATFORMS.map((p) => p.id) } },
  { name: "pattern", in: "query", description: "Page pattern. Feed lists member posts; Post is a member thread, distinct from editorial Blog/Article. Profile, Submit and Leaderboard cover users, posting and rankings.", schema: { type: "string", enum: [...PAGE_PATTERNS] } },
  { name: "section", in: "query", description: "Only items with a section of this type (`type` is accepted too). Feed list includes voting/ranking controls; Comments covers replies.", schema: { type: "string", enum: [...SECTION_TYPES] } },
  { name: "industry", in: "query", description: "Community & Social covers forums, link aggregators, launch communities and social apps.", schema: { type: "string", enum: [...INDUSTRIES] } },
  { name: "color", in: "query", description: "Color bucket of the screen's dominant color", schema: { type: "string", enum: COLOR_BUCKETS.map((c) => c.id) } },
  { name: "theme", in: "query", description: "Whether the screen's background reads light or dark", schema: { type: "string", enum: THEMES.map((t) => t.id) } },
  { name: "style", in: "query", description: "Visual style of the site (a site has one or two)", schema: { type: "string", enum: STYLES.map((s) => s.id) } },
  { name: "imagery", in: "query", description: "Image treatment of the page, primary or secondary: " + IMAGERY.map((i) => `${i.id} (${i.hint})`).join("; "), schema: { type: "string", enum: IMAGERY.map((i) => i.id) } },
  { name: "country", in: "query", description: "ISO 3166-1 alpha-2 country of the site", schema: { type: "string", pattern: "^[A-Z]{2}$" } },
  { name: "cursor", in: "query", description: "The `next` value of the previous page", schema: { type: "string" } },
  { name: "limit", in: "query", description: "Items per page", schema: { type: "integer", minimum: 1, maximum: 100 } },
];
const SIMILAR_PARAMS = [
  { name: "kind", in: "query", description: "Return sections or whole-page screens. Default: the kind of `id`; for an image, sections", schema: { type: "string", enum: [...SIMILAR_KINDS] } },
  { name: "type", in: "query", description: "Only sections of this type (with `kind=screens`: pages that have one); `section` is accepted too", schema: { type: "string", enum: [...SECTION_TYPES] } },
  { name: "platform", in: "query", schema: { type: "string", enum: PLATFORMS.map((p) => p.id) } },
  { name: "limit", in: "query", description: `Items (default ${SIMILAR_LIMIT.default})`, schema: { type: "integer", minimum: 1, maximum: SIMILAR_LIMIT.max } },
];
const filterRefs = (names) => names.map((n) => ({ $ref: `#/components/parameters/${n}` }));
const ALL_FILTERS = FILTER_PARAMS.map((p) => p.name);
const SCORES = obj(Object.fromEntries(SCORE_KEYS.map((k) => [k, { type: ["integer", "null"], minimum: 1, maximum: 10 }])));
const styleList = { type: "array", items: { type: "string", enum: STYLES.map((s) => s.id) }, description: "Visual styles, the most fitting first (one or two); empty when not tagged yet" };

const image = obj({ url: str("Absolute image URL (WebP)", { format: "uri" }), width: int("Pixels"), height: int("Pixels") });
const images = obj({
  agent: { type: "array", items: image, description: "Agent-sized WebP tiles, at most 1024 px wide (585 on mobile) and 1536 px tall, top first. Empty when not built yet." },
  sm: nstr("Small thumbnail URL", { format: "uri" }),
});
const source = {
  domain: str("Domain of the real website the record was captured from. Always show it with the image."),
  sourceUrl: str("URL of the real page the record was captured from", { format: "uri" }),
};
// Design tokens of a page (pipeline/tokens.js), null until measured.
const tokens = { anyOf: [ref("Tokens"), { type: "null" }], description: "Design tokens measured from the live page's computed styles at capture: fonts, type scale, spacing, layout, radii, buttons and links. Null for pages captured before tokens existed" };
const num = (description) => ({ type: ["number", "null"], description });
const typeStyle = (description) => ({
  anyOf: [obj({
    family: nstr("First font family of the stack, as the page names it"), size: num("Font size, px"), weight: num("Font weight (100–900)"),
    lineHeight: num("Line height as a multiple of the size; null for `normal`"), letterSpacing: num("Letter spacing, px; null for `normal`"),
  }), { type: "null" }],
  description,
});
const buttonStyle = (description) => ({
  anyOf: [obj({
    background: nstr("Fill color, hex; null when transparent (an outline or text button)"), color: nstr("Text color, hex"),
    radius: num("Corner radius, px (9999 or more is a pill)"), padding: str("Vertical and horizontal padding, e.g. `12px 20px`"),
    fontWeight: num("Font weight"), fontSize: num("Font size, px"), border: nstr("Border, e.g. `1px solid #B9B9F9`; null for none"),
  }), { type: "null" }],
  description,
});

// Section layout outlines (outlineSections in pipeline/sections.js, lib/outline.js).
const outline = { anyOf: [ref("Outline"), { type: "null" }], description: "Layout outline measured from the live page's DOM at capture. Null for sections captured before outlines existed" };
const layoutLine = str("The section as one line: type, columns and what each holds, alignment, height and main elements, e.g. `hero: 2 columns, text left / image right, left-aligned, ~720px tall; headline, subcopy, 2 CTAs, 1 image`. Type and height only until the outline is measured");
const layout = {
  type: "array",
  description: "The page's sections top to bottom, one outline line each, with the section's crops",
  items: obj({
    sectionId: str("Section id"), type: nstr("Section type", { enum: [...SECTION_TYPES, null] }), line: layoutLine,
    sm: nstr("The section's small crop (WebP)", { format: "uri" }),
    fullUrl: nstr("The section's own full-size crop (WebP). Null when there is none", { format: "uri" }),
  }),
};

const fullUrl = nstr("The whole captured page, full size (WebP). Null when there is none", { format: "uri" });
const lgUrl = nstr("The large first-screen shot (WebP). Null when there is none", { format: "uri" });
const sectionFullUrl = nstr("The section's own full-size crop (WebP). Null when there is none", { format: "uri" });
const line = str("One line to forward word for word to whoever designs from this result: `<site name> — <page URL> — <full-page image URL>` (for a section, its full-size crop; the large or small image when the full one is missing)");
// A page's image treatment (db/migrations/022), null until labeled.
const imagery = {
  anyOf: [obj({
    primary: str("The page's main image treatment", { enum: IMAGERY.map((i) => i.id) }),
    secondary: { type: "array", items: { type: "string", enum: IMAGERY.map((i) => i.id) }, maxItems: 2, description: "Other treatments that clearly appear on the page too; often empty" },
  }), { type: "null" }],
  description: "How the page uses imagery: " + IMAGERY.map((i) => `${i.id} (${i.hint})`).join("; ") + ". Null until the page is labeled",
};
const heroImage = nstr("One sentence on what the top of the page shows as its visual, e.g. `dashboard screenshot on a tilted laptop`. Null until the page is labeled");

const topOfPageOnly = { type: "boolean", const: true, description: "Present only when the images show just the top of the page" };

export function openApiSpec(origin) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Sqrap agent API",
      version: "1.0.0",
      summary: "Real websites, their pages and sections, with screenshots and design data, for design inspiration.",
      description: "Read-only access to Sqrap's public library of real, well-designed websites. Every record names the real site it shows (`domain`, `sourceUrl`): show and link it. Screens carry `fullUrl` (the whole page) and `lgUrl` (the large first screen), sections their full-size crop as `fullUrl`, and each `/match` result a forwardable `line`; the keyless surfaces (`/designs.md`, `/llms-full.txt`, keyless MCP) only link small thumbnails. Create an API key in your Sqrap account (`/#/keys`) and send it as `Authorization: Bearer <key>`. (The MCP server at `/mcp` also answers a few read-only tools without a key; this REST API always needs one.) Each key has a daily quota that resets at midnight UTC; over it, calls answer 429 with `Retry-After`. " +
        `The same data and key work over MCP at ${origin}/mcp; setup for coding agents is at ${origin}/agents.`,
      termsOfService: `${origin}/terms`,
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ bearer: [] }],
    paths: {
      "/sites": {
        get: {
          operationId: "listSites", summary: "Sites with at least one screen matching every filter",
          description: "Newest first, or best match first with `q`. Each site has a desktop and a mobile cover screen: its home page, or its first page of the chosen `pattern`.",
          parameters: filterRefs(ALL_FILTERS),
          responses: { 200: ok(list("SiteSummary"), "A page of sites"), ...errors(400, 401, 429, 500, 503) },
        },
      },
      "/sites/{ref}": {
        get: {
          operationId: "getSite", summary: "One site by id or domain",
          description: "The site's pages, and its screens each with their sections in page order (top to bottom).",
          parameters: [{ name: "ref", in: "path", required: true, description: "A site id, or a domain such as `stripe.com` (a URL works too)", schema: { type: "string" } }],
          responses: { 200: ok(ref("Site"), "The site"), ...errors(401, 404, 429, 500, 503) },
        },
      },
      "/screens": {
        get: {
          operationId: "listScreens", summary: "Page screenshots matching every filter",
          description: "Newest first, or best match first with `q`.",
          parameters: filterRefs(ALL_FILTERS),
          responses: { 200: ok(list("Screen"), "A page of screens"), ...errors(400, 401, 429, 500, 503) },
        },
      },
      "/sections": {
        get: {
          operationId: "listSections", summary: "Page sections (hero, pricing table, footer…) matching every filter",
          description: "Newest first, or best match first with `q`. `section` (or `type`) picks the section type.",
          parameters: [...filterRefs(ALL_FILTERS), { name: "type", in: "query", description: "Same as `section`", schema: { type: "string", enum: [...SECTION_TYPES] } }],
          responses: { 200: ok(list("Section"), "A page of sections"), ...errors(400, 401, 429, 500, 503) },
        },
      },
      "/similar": {
        get: {
          operationId: "findSimilar", summary: "More like a Sqrap section or screen",
          description: "Sections or screens of other public sites that look like the given section or screen, most similar first (image embeddings). The query item's own site is left out. One page only.",
          parameters: [
            { name: "id", in: "query", required: true, description: "A section or screen id (`id` of a search result)", schema: { type: "string" } },
            ...SIMILAR_PARAMS,
          ],
          responses: { 200: ok(ref("Similar"), "The most similar items"), ...errors(400, 401, 404, 429, 500, 503) },
        },
        post: {
          operationId: "findSimilarToImage", summary: "More like an uploaded screenshot",
          description: `Sections or screens of public sites that look like the screenshot in the body, most similar first. The image is at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB, used for this search only and never stored, and counts as ${IMAGE_UPLOAD.calls} calls against the daily quota.`,
          parameters: SIMILAR_PARAMS,
          requestBody: {
            required: true,
            content: {
              "image/*": { schema: { type: "string", format: "binary" } },
              "multipart/form-data": { schema: obj({ image: { type: "string", format: "binary", description: "The screenshot" } }) },
            },
          },
          responses: { 200: ok(ref("Similar"), "The most similar items"), ...errors(400, 401, 413, 429, 500, 503) },
        },
      },
      "/match": {
        post: {
          operationId: "matchBrief", summary: "Designs matching a free-text project brief (start here)",
          description: "Send your project's context in one call instead of browsing: what it is, who it is for, its brand and feel, and what you are building now. " +
            "Returns public screens (default), sections or sites ranked by meaning: the brief's embedding (bge-small-en-v1.5, run by Sqrap) is compared with each site's text vector, and an optional screenshot with the image vectors (SigLIP) of its pages and sections, " +
            "blended with the design judge's quality score so strong designs win close calls (`rankedBy` gives the weights). Screens and sections come one per site first. " +
            "Filters narrow the results; when too few sites fit, filters are dropped (imagery, then style, theme, industry, section, pattern, platform) and `relaxed` and `note` say so. " +
            `An optional \`image\` (base64 screenshot of your current UI, at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB, never stored) also ranks by look and counts as ${IMAGE_UPLOAD.calls} calls against the daily quota. ` + MATCH_ABOUT,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: obj({
                  brief: str("What the project is, its audience, brand and feel, and what is being built now", { minLength: 1, maxLength: MATCH_BRIEF_MAX }),
                  kind: str("What to return (default screens)", { enum: [...MATCH_KINDS] }),
                  pattern: str("Only pages with this pattern", { enum: [...PAGE_PATTERNS] }),
                  section: str("Section type: with kind sections the sections' own type, else pages that have one", { enum: [...SECTION_TYPES] }),
                  industry: str("Industry of the site", { enum: [...INDUSTRIES] }),
                  theme: str("Light or dark page", { enum: THEMES.map((t) => t.id) }),
                  style: str("Visual style of the site", { enum: STYLES.map((st) => st.id) }),
                  imagery: str("Image treatment of the page, primary or secondary", { enum: IMAGERY.map((i) => i.id) }),
                  platform: str("Platform", { enum: PLATFORMS.map((pl) => pl.id) }),
                  image: str("A screenshot of your current UI, base64 (a data: URL works too)", { contentEncoding: "base64" }),
                  limit: { type: "integer", minimum: 1, maximum: MATCH_LIMIT.max, description: `Results (default ${MATCH_LIMIT.default})` },
                }, ["brief"]),
                example: { brief: "Pricing page for a developer-tools startup that sells observability to small teams. Dark, dense, technical.", kind: "screens", limit: 8 },
              },
            },
          },
          responses: { 200: ok(ref("Match"), "The best matches"), ...errors(400, 401, 413, 429, 500, 503) },
        },
      },
      "/brief": {
        get: {
          operationId: "designBrief", summary: "References for a page you are about to build",
          description: `${BRIEF_LIMIT.min} to ${BRIEF_LIMIT.max} public sites with a screen matching the goal's filters, most similar to \`reference\` first when given, else the best-judged first. ` +
            "When too few match, filters are dropped (style, then theme, industry, pattern) and `relaxed` says which. To match a free-text description of the project instead, use POST /match. " + BRIEF_ABOUT,
          parameters: [
            ...filterRefs(["pattern", "industry", "theme", "style", "platform"]),
            { name: "reference", in: "query", description: "A site domain (e.g. `linear.app`) or a site, section or screen id: rank by visual similarity to its home page", schema: { type: "string", maxLength: 300 } },
            { name: "limit", in: "query", description: `References (default ${BRIEF_LIMIT.default})`, schema: { type: "integer", minimum: BRIEF_LIMIT.min, maximum: BRIEF_LIMIT.max } },
          ],
          responses: { 200: ok(ref("Brief"), "The brief"), ...errors(400, 401, 429, 500, 503) },
        },
      },
      "/filters": {
        get: {
          operationId: "listFilters", summary: "Every filter value with how many public items carry it",
          responses: { 200: ok(ref("Filters"), "The filter values"), ...errors(401, 429, 500, 503) },
        },
      },
    },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "A Sqrap API key (`sqrap_…`)" } },
      parameters: Object.fromEntries(FILTER_PARAMS.map((p) => [p.name, p])),
      headers: {
        RateLimitLimit: { description: "Calls this key may make per UTC day", schema: { type: "integer" } },
        RateLimitRemaining: { description: "Calls left today", schema: { type: "integer" } },
      },
      responses: {
        E400: { description: "A filter value is not one of the allowed values, or the request is malformed (an empty or oversized brief, an unreadable image)", content: { "application/json": { schema: ref("Error") } } },
        E401: { description: "Missing, unknown or revoked API key", headers: { "WWW-Authenticate": { schema: { type: "string" } } }, content: { "application/json": { schema: ref("Error") } } },
        E404: { description: "No public site (or section or screen) with that id or domain", content: { "application/json": { schema: ref("Error") } } },
        E413: { description: `The image (or the body carrying it) is over ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB`, content: { "application/json": { schema: ref("Error") } } },
        E429: { description: "The key's daily quota is used up", headers: { "Retry-After": { description: "Seconds until the quota resets (midnight UTC)", schema: { type: "integer" } } }, content: { "application/json": { schema: ref("Error") } } },
        E500: { description: "Server error", content: { "application/json": { schema: ref("Error") } } },
        E503: { description: "Keys cannot be checked (or similarity search and brief matching are unavailable) right now; try again later", content: { "application/json": { schema: ref("Error") } } },
      },
      schemas: {
        Error: obj({ error: obj({ code: str("unauthorized, rate_limited, not_found, bad_request, too_large, server_error, unavailable"), message: str("What went wrong") }) }),
        HomePageJudge: {
          ...obj({
            scope: str("Always the home page's first screens: these scores are not a critique of any other page"),
            scores: SCORES,
            reasons: { type: "array", items: { type: "string" }, maxItems: 3, description: "Why the judge rated the site as it did" },
          }),
          type: ["object", "null"],
          description: "Sqrap's design judge's scores (1 to 10) for the site's home page, desktop and mobile first screens only. Null when not judged.",
        },
        SiteBase: obj({
          id: str("Site id"), name: str("Site name"), ...source,
          tagline: nstr("Short tagline in Sqrap's words"), description: nstr("One-line description in Sqrap's words"),
          industry: nstr("Industry", { enum: [...INDUSTRIES, null] }), country: nstr("ISO 3166-1 alpha-2"), style: styleList,
          accelerators, ycBatch, ycUrl,
          capturedAt: nstr("When the site was captured (ISO 8601)"), homePageJudge: ref("HomePageJudge"),
        }),
        SiteSummary: {
          allOf: [ref("SiteBase"), obj({ cover: obj({ desktop: { anyOf: [ref("Screen"), { type: "null" }] }, mobile: { anyOf: [ref("Screen"), { type: "null" }] } }) })],
        },
        Site: {
          allOf: [ref("SiteBase"), obj({
            pages: { type: "array", items: obj({ id: str("Page id"), path: nstr("Path"), sourceUrl: str("Page URL", { format: "uri" }), pattern: nstr("Page pattern", { enum: [...PAGE_PATTERNS, null] }), title: nstr("Page title"), imagery, heroImage, capturedAt: nstr("ISO 8601") }) },
            screens: { type: "array", items: { allOf: [ref("Screen"), obj({ sections: { type: "array", items: ref("Section"), description: "Top to bottom" } })] } },
          })],
        },
        Tokens: obj({
          version: int("Version of the measurement"),
          viewport: int("CSS width the page was measured at"),
          fonts: obj({ heading: nstr("Heading font family"), body: nstr("Body text font family") }),
          type: obj({ h1: typeStyle("The first visible h1, else the largest text near the top"), h2: typeStyle("The first visible h2"), h3: typeStyle("The first visible h3"), body: typeStyle("The style most paragraph text is set in") }),
          spacing: obj({
            sections: { type: "array", items: { type: "number" }, description: "Most common vertical gaps and paddings of 48px or more between and inside layout blocks, px, most common first" },
            blocks: { type: "array", items: { type: "number" }, description: "Most common vertical gaps and paddings under 48px, px, most common first" },
          }),
          layout: obj({ maxWidth: num("Most common max-width of centered content containers, px"), columns: num("Most common column count of the main grid and flex rows"), columnGap: num("Their column gap, px") }),
          radius: obj({ button: num("Most common button corner radius, px"), card: num("Most common card corner radius, px"), input: num("Most common form field corner radius, px") }),
          buttons: obj({ primary: buttonStyle("The most used filled button style, first-fold buttons counting double"), secondary: buttonStyle("The next most used button style") }),
          link: { anyOf: [obj({ color: nstr("Text link color, hex"), underline: { type: "boolean", description: "Whether text links are underlined" } }), { type: "null" }], description: "In-text links (outside nav, header and footer)" },
        }, ["version", "fonts", "type", "spacing", "layout", "radius", "buttons", "link"]),
        Screen: obj({
          id: str("Screen id"), siteId: str("Site id"), siteName: str("Site name"), ...source,
          platform: str("Platform", { enum: PLATFORMS.map((p) => p.id) }), pattern: nstr("Page pattern", { enum: [...PAGE_PATTERNS, null] }),
          path: nstr("Page path"), title: nstr("Page title"),
          width: { type: ["integer", "null"], description: "CSS width the page was captured at" }, height: { type: ["integer", "null"], description: "Full page height in CSS pixels" },
          theme: nstr("Light or dark background", { enum: [...THEMES.map((t) => t.id), null] }),
          color: nstr("Color bucket of the dominant color", { enum: [...COLOR_BUCKETS.map((c) => c.id), null] }),
          dominant: nstr("Dominant (background) color, hex"),
          palette: { type: "array", items: { type: "string" }, description: "Up to 5 distinct colors in the top of the page, most common first, hex" },
          tokens, imagery, heroImage,
          topOfPageOnly, images, fullUrl, lgUrl, layout,
        }, ["id", "siteId", "siteName", "domain", "sourceUrl", "platform", "palette", "imagery", "heroImage", "images", "fullUrl", "lgUrl", "layout"]),
        Section: obj({
          id: str("Section id"), siteId: str("Site id"), siteName: str("Site name"), ...source,
          screenId: str("Screen the section belongs to"),
          type: nstr("Section type", { enum: [...SECTION_TYPES, null] }),
          platform: str("Platform", { enum: PLATFORMS.map((p) => p.id) }), pattern: nstr("Page pattern", { enum: [...PAGE_PATTERNS, null] }), path: nstr("Page path"),
          position: { type: ["integer", "null"], description: "0-based place on its page, top to bottom" },
          y: { type: ["number", "null"], description: "Top edge on the page, CSS pixels" },
          height: { type: ["number", "null"], description: "Height, CSS pixels" },
          width: int("CSS width of the page"),
          outline, layout: layoutLine,
          topOfPageOnly, images, fullUrl: sectionFullUrl,
        }, ["id", "siteId", "siteName", "domain", "sourceUrl", "screenId", "platform", "position", "outline", "layout", "images", "fullUrl"]),
        Outline: obj({
          version: int("Version of the measurement"),
          viewport: int("CSS width the page was measured at"),
          height: int("Height of the section, CSS pixels"),
          columns: int("Blocks side by side in the section's main row; 1 for a single column"),
          arrangement: { type: "array", items: str("", { enum: ["text", "image", "video", "form", "card", "cards", "other"] }), description: "What each column of the main row holds, left to right; empty for a single column" },
          intro: { type: "boolean", description: "Whether a headline sits above the main row (an intro over columns or cards)" },
          align: nstr("Alignment of the headline (else the first text)", { enum: ["left", "center", "right", null] }),
          elements: obj({
            headline: { type: "boolean", description: "Has a headline (h1–h3 or large text)" },
            subcopy: { type: "boolean", description: "Has body copy of a sentence or more" },
            ctas: int("Buttons and button-styled links"),
            images: int("Picture-sized images and illustrations (not icons)"),
            videos: int("Videos and video embeds"),
            logos: int("Logos in rows of four or more (a logo cloud); 0 for none"),
            cards: int("Blocks in the largest group of three or more alike siblings (cards, tiles, stats); 0 for none"),
          }),
        }),
        Similar: obj({
          kind: str("What the items are", { enum: [...SIMILAR_KINDS] }),
          items: {
            type: "array",
            description: "Most similar first. Sections or screens, as `kind` says, each with `similarity`",
            items: { allOf: [{ anyOf: [ref("Section"), ref("Screen")] }, obj({ similarity: { type: "number", description: "Cosine similarity of the images, 1 is identical" } })] },
          },
          total: int("How many items came back"),
          next: { type: "null", description: "Always null: there is one page" },
        }),
        Match: obj({
          about: str("What the results are"),
          kind: str("What the items are", { enum: [...MATCH_KINDS] }),
          filters: { type: "object", description: "The filters asked for", additionalProperties: { type: "string" } },
          impliedFilters: {
            type: "object",
            description: "Filter values the brief names (by word), e.g. { pattern: [\"Pricing\"], theme: [\"dark\"] }: pass them as filters, here or to the list endpoints, to refine",
            additionalProperties: { type: "array", items: { type: "string" } },
          },
          rankedBy: str("How the items are ranked: the signals and their weights for this call"),
          relaxed: { type: "array", items: { type: "string" }, description: "Filters dropped because too few sites matched; absent when none was" },
          note: str("Present when filters were relaxed or no match vectors are ready yet"),
          items: {
            type: "array",
            description: "Best match first; items that meet every filter come before relaxed ones. Screens, sections or sites, as `kind` says",
            items: {
              allOf: [
                { anyOf: [ref("Screen"), ref("Section"), ref("SiteBase")] },
                obj({
                  match: { type: "number", minimum: 0, maximum: 1, description: "Blended match score, 1 is best; compare within one response only" },
                  signals: obj({
                    text: { type: "number", description: "Cosine similarity of the brief and the site's text" },
                    visual: { type: "number", description: "Unused (the brief is no longer compared with images); kept for compatibility" },
                    look: { type: "number", description: "With `image`: cosine similarity of the screenshot and that image" },
                  }, [], { description: "Raw similarities behind the score; each is absent when there is no vector" }),
                  style: styleList,
                  industry: nstr("Industry of the site"),
                  theme: nstr("Sections: light or dark page they sit on"),
                  palette: { type: "array", items: { type: "string" }, description: "Sections: hex colors of the page they sit on" },
                  tokens: { ...tokens, description: "Sections: design tokens of the page they sit on" },
                  page: {
                    type: ["object", "null"],
                    description: "Sites: the page that stands for the site (matching the filters, desktop and the home page first)",
                    properties: {
                      screenId: str("Screen id"), pattern: nstr("Page pattern"), path: nstr("Page path"), platform: str("Platform"), sourceUrl: str("Page URL", { format: "uri" }),
                      theme: nstr("Light or dark"), color: nstr("Color bucket"), palette: { type: "array", items: { type: "string" } }, tokens, imagery, heroImage, layout,
                      image: nstr("Agent tile (or small thumbnail) URL", { format: "uri" }), fullUrl, lgUrl,
                    },
                  },
                  line,
                  quality: { type: ["number", "null"], description: "Sites: the judge's overall score of the home page, 1 to 10" },
                  relaxed: { type: "array", items: { type: "string" }, description: "Filters this item does not meet" },
                }, ["match", "signals", "style", "line"]),
              ],
            },
          },
          total: int("How many items came back"),
        }, ["about", "kind", "filters", "impliedFilters", "rankedBy", "items", "total"]),
        Brief: obj({
          about: str("What the facts are, and that they are not a critique"),
          goal: { type: "object", description: "The filters and reference asked for", additionalProperties: { type: "string" } },
          rankedBy: str("How the references are ordered"),
          note: str("Present when the reference has no image embedding yet"),
          relaxed: { type: "array", items: { type: "string" }, description: "Filters dropped because too few sites matched; absent when none was" },
          summary: obj({
            references: int("How many references there are"),
            themes: { type: "object", additionalProperties: { type: "integer" }, description: "References per theme" },
            styles: { type: "object", additionalProperties: { type: "integer" }, description: "References per style" },
            commonSectionOrder: { type: "array", items: { type: "string" }, description: "Section types at least half the pages have, in their usual order" },
          }),
          references: {
            type: "array",
            items: obj({
              site: str("Site name"), ...source, siteId: str("Site id"),
              industry: nstr("Industry"), country: nstr("ISO 3166-1 alpha-2"), style: styleList,
              accelerators, ycBatch, ycUrl,
              page: {
                ...obj({
                  screenId: str("Screen id"), pattern: nstr("Page pattern"), path: nstr("Page path"), platform: str("Platform"),
                  theme: nstr("Light or dark"), color: nstr("Color bucket"),
                  palette: { type: "array", items: { type: "string" }, description: "Hex colors, most common first" },
                  tokens, imagery, heroImage,
                  sectionOrder: { type: "array", items: { type: "string" }, description: "Section types top to bottom" },
                  layout,
                  image: nstr("Agent tile (or small thumbnail) URL", { format: "uri" }), fullUrl, lgUrl,
                }),
                type: ["object", "null"],
                description: "The page that stands for the site: a screen matching the goal (desktop and the home page first), else its first page with the pattern, else its home page",
              },
              homePageJudge: {
                ...obj({ scope: str("Home page, first screens only"), quality: { type: ["number", "null"], description: "Overall, 1 to 10" }, scores: SCORES }),
                type: ["object", "null"],
              },
              similarity: { type: ["number", "null"], description: "With a reference: cosine similarity of the home pages; null without an embedding" },
              relaxed: { type: "array", items: { type: "string" }, description: "Goal filters this reference does not meet" },
            }, ["site", "domain", "sourceUrl", "siteId", "style", "page", "homePageJudge"]),
          },
        }, ["about", "goal", "rankedBy", "summary", "references"]),
        Filters: {
          type: "object",
          description: "Each list is [{ value, label, count }] (colors add `swatch`, countries `region`); pass `value` as the filter.",
          properties: {
            totals: obj({ sites: int("Public sites"), screens: int("Public screens"), sections: int("Public sections") }),
            ...Object.fromEntries(["platforms", "patterns", "sections", "industries", "colors", "themes", "styles", "imagery", "countries"].map((k) => [k, {
              type: "array", items: { type: "object", properties: { value: { type: "string" }, label: { type: "string" }, count: { type: "integer" } }, required: ["value", "label", "count"] },
            }])),
          },
        },
      },
    },
  };
}
