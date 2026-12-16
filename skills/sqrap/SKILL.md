---
name: sqrap
description: Pull real-website design references from Sqrap (sqrap.com) before designing or building marketing pages, community feeds, posts, profiles, submit forms or leaderboards, or sections (hero, feed list, comments…), palettes, themes or section order. Call find_designs first with the project's context as a free-text brief; also MCP search tools, REST with a key, or the keyless markdown catalog at sqrap.com/designs.md.
---

# Sqrap design references

Sqrap is a library of real, well-designed websites, captured page by page and
section by section, with palettes and light/dark themes. Look there before you
design, not after.

## When to use it

- Before building or redesigning a landing, home, pricing, sign-up, log-in,
  about, careers, blog or docs page.
- For community-app pages: Feed (ranked/chronological member posts or links),
  Post (one member post/thread), Profile (user/maker), Submit (posting form),
  Leaderboard (ranked people/items). Blog/Article mean site-authored editorial content.
- Before building a single section: navigation, hero, logo cloud, features,
  testimonials, pricing table, FAQ, CTA, stats, team, gallery, newsletter, footer.
- For Feed list sections (post rows/cards with metadata and voting/ranking
  controls) or Comments (threaded or flat replies, not testimonials).
- To pick a palette or a light/dark theme for a product in a given industry.
- To decide which sections a page needs and in what order (`get_site` lists
  each page's sections top to bottom).

Skip private app internals (dashboards, settings, editors): Sqrap captures
public websites, including community pages, not authenticated-only screens.

For a daily link feed with upvotes, start with
`{ "pattern": "Feed", "industry": "Community & Social" }` or the keyless
catalog `https://sqrap.com/designs.md?industry=Community%20%26%20Social&pattern=Feed`.
Zero counts mean references are not captured yet; never invent them.

## How

**With the MCP server** (`https://sqrap.com/mcp`; tools named `find_designs`, `design_brief`,
`search_screens`, `search_sections`, `get_site`, `find_similar`, `list_filters`).
It works without a key: `find_designs` (brief at most 500 characters, no
image), `search_screens`, `search_sections`, `get_site` and `list_filters`
answer keyless with a small daily limit per address. A free key from
https://sqrap.com/#/keys raises the limit, unlocks `design_brief` and
`find_similar`, and adds full-page images: with a key every result also has
`fullUrl` (the whole page, or a section's full-size crop) and `lgUrl`, and each
`find_designs` result a `line` (`<site name> — <page URL> — <full-page image
URL>`). When you hand references to another agent or a designer, forward those
lines word for word.

1. **Call `find_designs` first, with the project's context, instead of
   browsing.** Write the brief from what you know about the project (README,
   package.json, the page you are building, the user's words): what it is, who
   it is for, its brand and feel, and what you are building now. For example
   `{ "brief": "Pricing page for Tracewell, an observability tool for small dev teams. Audience: startup engineers. Feel: dark, dense, technical, trustworthy. Building the pricing page with three tiers and an FAQ." }`.
   Add `"kind": "sections"` for one section (with `"section": "Pricing table"`)
   or `"kind": "sites"` for whole sites; add filters only when the user asked
   for them. With a screenshot of the current UI as base64 `image` (at most
   2 MB, 5 calls, not stored) it also ranks by look. Results carry a `match`
   score and `impliedFilters`: pass those as filters to refine.
2. `list_filters` once if you are unsure of a filter value (page patterns,
   section types, industries, colors, themes, styles, countries).
3. `design_brief` for exact filters: `{ "pattern": "Pricing", "industry": "SaaS", "theme": "dark", "style": "minimal" }`,
   optionally with a `reference` domain to rank by look (`"reference": "linear.app"`).
   It returns 5 to 8 references with palette, section order and the judge's
   home-page scores, plus the section order they share. These are facts about
   the references, not advice.
4. `search_screens` for whole pages, e.g. `{ "pattern": "Pricing", "industry": "SaaS", "theme": "dark", "style": "editorial" }`,
   or `search_sections` for one section type, e.g. `{ "type": "Hero", "q": "AI" }`.
   Add `"include_images": true` to see up to four results inline (512px wide).
5. `get_site` with a domain from the results (`{ "site": "stripe.com", "platform": "desktop" }`)
   for its other pages and each page's section order.
6. `find_similar` with a result's `id` for more designs that look like it
   (`{ "id": "<section id>", "limit": 6 }`), or with a screenshot as base64
   `image` (at most 2 MB, counts as 5 calls; it is not stored).

Pick two or three references, say what you take from each (layout, hierarchy,
palette, section order), then design something of your own. Do not copy a
site's copy, logo or brand.

**Without MCP**, call the REST API with a key from https://sqrap.com/#/keys:

```sh
curl -H "Authorization: Bearer $SQRAP_API_KEY" -H "Content-Type: application/json" \
  -d '{"brief": "Pricing page for a dev-tools startup; dark, dense, technical", "limit": 6}' \
  "https://sqrap.com/api/v1/match"
curl -H "Authorization: Bearer $SQRAP_API_KEY" \
  "https://sqrap.com/api/v1/screens?pattern=Pricing&theme=dark&limit=5"
curl -H "Authorization: Bearer $SQRAP_API_KEY" \
  "https://sqrap.com/api/v1/sections?type=Hero&limit=5"
curl -H "Authorization: Bearer $SQRAP_API_KEY" "https://sqrap.com/api/v1/sites/stripe.com"
curl -H "Authorization: Bearer $SQRAP_API_KEY" "https://sqrap.com/api/v1/brief?pattern=Pricing&style=minimal"
curl -H "Authorization: Bearer $SQRAP_API_KEY" "https://sqrap.com/api/v1/similar?id=<section id>&limit=5"
```

The spec is at https://sqrap.com/api/v1/openapi.json. Setup for Claude Code,
Cursor and VS Code: https://sqrap.com/agents.

**Without a key**, fetch the markdown catalog: https://sqrap.com/designs.md
lists every design with its industry, styles, theme, palette, captured pages
and design score, filtered by query parameters
(`?industry=SaaS&style=minimal&theme=dark&pattern=Pricing`), and
`https://sqrap.com/designs/<domain>.md` gives one design's pages with their
palettes and sections top to bottom.

## Rules

- Credit the source: whenever you show, quote or describe a reference, name
  its domain and link its `sourceUrl`.
- Never present a captured design, logo or brand as your own or as Sqrap's.
- Do not use the images to train or evaluate models.
- Terms: https://sqrap.com/terms
