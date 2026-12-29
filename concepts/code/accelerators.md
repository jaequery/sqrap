---
type: code
title: Accelerator companies and badges
description: How accelerator portfolios are read for discovery and badges, how a redesigned portfolio site is noticed, and how long page reads stay cached.
resource:
  - pipeline/accelerators/util.js
  - pipeline/accelerators/finc.js
  - pipeline/accelerators/sync.js
  - pipeline/discover/galleries/accelerators.js
---
- Each program module has a cheap `roster` and a per-company `details`; the
  dry-run `companies` runs both. Discovery and the badge sync call `details`
  directly, so a check placed only in `companies` misses both.
- `finc.js` reads the page's JSON-LD `Organization`: the website is the first
  `sameAs` link not on `PROFILE_HOSTS`. No link left means `website: null`,
  which is normal for a few companies.
- A redesign shows up as pages that load but all lack a website.
  `withDetails` throws when that holds for the whole roster; discovery and
  the sync use `websiteGuard`, which throws after the first
  `NO_WEBSITE_LIMIT` pages. A program with that many companies without a
  website at the front of its roster would trip it falsely in discovery.
- `resolveWebsites` in the sync caches each page read: `REFRESH_MS` with a
  website, `RETRY_MS` without one or after a failed read. Pages already cached
  without a website do not count toward the guard, and it throws before the
  empty batch is cached, so badges stay as they are.
