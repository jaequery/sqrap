# Sqrap style guide

Sqrap is a quiet, white library UI with lots of space, warm grey chips and
large, tightly tracked type. A slim top bar carries the brand, search and About,
and everything else sits in the page below it.

The look is Sqrap's own. Do not borrow another product's signature pieces
(for example an outlined pill drawn around the wordmark).

The tokens below are the source of truth, and `app/styles.css` implements them
as custom properties on `:root`. Do not hard-code new colors or radii.

---

## 1. Color

Every neutral sits in one warm family: greys lean slightly yellow, never blue.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#FFFFFF` | Page background, active segment, popovers |
| `--ink` | `#141414` | Primary text, the mark, primary button fill, the active page-pattern chip on the site page |
| `--ink-2` | `#3D3C39` | Secondary body text (dialogs, fact chips) |
| `--mute` | `#8A8A87` | Top-bar links, placeholders, inactive segments and pills, card captions after the name |
| `--faint` | `#B4B3AE` | Tertiary text: counts in menus, trailing icons |
| `--chip` | `#F0EFEC` | Fill of chips, segmented-control tracks, the search field, and card frames behind phone shots, section crops and skeletons |
| `--surface` | `#F7F6F3` | Hover fill |
| `--surface-2` | `#EFEEE9` | Pressed or set state, chip hover |
| `--line` | `#E8E7E3` | Hairline borders on pills, menus, dialogs and card frames |
| `--line-2` | `#DCDBD6` | Borders on active or selected items, outlined chips, hovered card frames |
| `--accent` | `#F2622E` | The only accent. It colors the **icon** of an active item or pill and the focus ring. It is never a surface fill. |
| `--scrim` | `rgba(12,12,12,.9)` | Lightbox backdrop |
| `--chip-dark` | `rgba(240,239,236,.14)` | `--chip` on the dark scrim: the lightbox's domain chip and round buttons |
| `--chip-dark-2` | `rgba(240,239,236,.24)` | Their hover fill |

Emoji may appear inside filter chips as content (for example "💳 Pricing").
They are data, not an accent, and they never replace `--accent` for state.

Cards have no backdrop color: a screenshot sits in a white frame with a
`--line` hairline, and phone shots, section crops and skeletons sit on `--chip`.

## 2. Typography

Font: **Inter Tight** (Google Fonts, weights 400/500/600/700, loaded in
`app/layout.jsx`), falling back to `ui-sans-serif, -apple-system, Segoe UI`.
Antialiasing is `antialiased`.

Tracking tokens:

| Token | Value | Use |
|---|---|---|
| `--track` | `-0.02em` | Default for all UI text |
| `--track-tight` | `-0.03em` | Card names, section titles |
| `--track-display` | `-0.04em` | Display type: the wordmark, page headlines, empty-state and dialog titles |

Display headings are weight **500**, never bold. Only the wordmark uses 600.

| Role | Size | Weight | Color | Notes |
|---|---|---|---|---|
| Wordmark | 24px | 600 | `--ink` | `--track-display`, line-height 1 |
| Top-bar link ("About") | 17px | 400 | `--mute` → `--ink` on hover | |
| Search input | 16px | 400 | `--ink` (placeholder `--mute`) | |
| Chip, segment, pill label | 15px | 400 | `--ink` / `--mute` | Inactive segments and pills are `--mute` |
| Card caption | 15px | 400 | `--mute` | One line with ellipsis; the lead name is 500 in `--ink` |
| Tagline, caption | 14.5px | 400 | `--mute` | |
| Site name (site page) | 48px | 500 | `--ink` | `--track-display`; 36px at ≤640px |
| Group title ("Sections"), dialog title | 28px | 500 | `--ink` | `--track-display`; group title 24px at ≤640px |
| Menu item | 14.5px | 400 | `--ink` | 500 when selected; count at 12.5px in `--faint`, tabular numerals |

## 3. Spacing and layout

| Token / rule | Value | Use |
|---|---|---|
| `--gutter` | 48px | Page side padding, shared by the top bar and the content. 24px at ≤1100px, 16px at ≤640px |
| Top bar padding | 24px × `--gutter` | 16px tall padding on phones |
| Top-bar end gap | 40px | Between search and the links; 24px at ≤1100px, 18px at ≤760px, 14px on phones, with at least 12px between the mark and search |
| Brand gap | 10px | Between the mark and the wordmark |
| Sentence filter | max-width 1100px, centred, ~70px above it (the agent note takes the top of that space) | 56px from the sentence's count line to the grid |
| Site page | Back link, then the header 40px below, controls 48px below it, attribution 20px below, grid 40px below | Header max-width 900px, centred |
| Browse grid (sites, pages, sections) | 4 columns, 22px column gap, 36px row gap | 3 columns below 1280px, 2 below 960px, 1 below 560px |

White space is the main ornament: prefer more room over more dividers.

## 4. Radius, borders and elevation

| Token | Value | Use |
|---|---|---|
| `--r-sm` | 8px | Phone screenshot inside a card, menu items |
| `--r-md` | 10px | Admin buttons |
| `--r-lg` | 14px | Card frames, menus, lightbox shot, dialog textarea |
| `--r-card` | 24px | Dialogs, the phone bottom sheet |
| `--r-pill` | 999px | Search, chips, segmented controls, dialog inputs and buttons |

The top bar has no border. Chips, segments and the search field have no border
either; their `--chip` fill is the edge. Other borders are 1px hairlines
(`--line` / `--line-2`). The only shadows are:

- the active segment: `0 1px 3px rgba(0,0,0,.1)`
- popovers and the film hero's play button: `--shadow-pop` = `0 12px 32px rgba(0,0,0,.1), 0 2px 6px rgba(0,0,0,.05)`

## 5. Iconography

Line icons are drawn on a 24px grid, displayed at 20px (18px inside the search
field), with 1.6 stroke width and round caps and joins, stroked in
`currentColor`. An icon turns `--accent` only when its item or pill is active.
Chevrons and clear buttons are 14px in `--mute`.

## 6. Components

### Top bar (`.topbar`)
- **Left**: the brand link (`.brand`, to `#/apps`): Sqrap's 32px "Saved page"
  mark (`app/Mark.jsx`: a solid rounded page with a bookmark ribbon cut out of
  it, filled in `currentColor`, `--ink`, never the accent) next to the
  **"Sqrap" wordmark** (`.wordmark`). The wordmark is plain type, with no
  outline or pill around it.
- **Right** (`.topbar-end`): the search field, then an "About" text link
  (`.top-link`) that opens the About dialog, then a "Liked" `.top-link` to
  `#/liked` and a "Boards" one to `#/boards` (`--ink` while that view is open,
  `aria-current="page"`).
- **Connect your agent** (`.connect-btn`, to `#/connect`) follows Boards: the
  bar's one filled item, a 40px `--ink` pill with a white 20px plug icon and 15px
  label, 20px side padding, `#2a2a2a` on hover. `/agents` uses it without the icon.
- **≤1100px**: the gap shrinks to 24px. **≤900px**: search hides behind its icon.
- **≤760px**: the wordmark is hidden and the mark stands alone (the link keeps
  its "Sqrap home" label), and the gap is 18px.
- **≤640px**: the pill takes its own full-width row under the bar, so search,
  About, Liked, Boards and Sign in all fit above it. `.top-link` drops to 15px.
- Signed out, a "Sign in" `.top-link` ends the bar. Signed in, a 32px round
  avatar (`.avatar`, the initial on `--chip`, `--surface-2` on hover or while
  open) opens the account menu: a `.menu` right-aligned under it with the email
  as a `--faint` group label, then "Liked", "Boards", "API keys" and "Sign out".
- No border, no fill, no shadow.

### Search (`.search`)
A borderless pill with the `--chip` fill, 40px tall and 320px wide, that widens
to 440px on focus (0.2s). A leading 18px search icon sits in `--mute`; a clear
(×) button appears while a query is present. `#q` is a combobox: suggestions
open in a `.suggest` popover (styled like a menu) under the field, at least
360px wide and right-aligned to it. Pressing `/` focuses it.

**≤900px**: the field hides behind a 40px search icon button
(`.search-toggle`). Tapping it (or pressing `/`) adds `.search-open` to the top
bar and the field covers the bar at 44px tall. It closes on blur once the query
is empty, and stays open while a query is set.

### Chip (`.chip`)
An inline pill: `--chip` fill, `--r-pill`, no border, 36px tall, 14px side
padding, 15px `--ink` text. An optional emoji or 20px icon sits on the left with
an 8px gap. As a `<button>` it takes `--surface-2` on hover.

### Segmented control (`.seg`)
A `--chip` track with 4px padding and `--r-pill`. Segments are 30px tall
buttons with 14px side padding and `--mute` labels. The active segment
(`aria-pressed="true"`) is `--bg` white with `--ink` text and
`0 1px 3px rgba(0,0,0,.1)`.

### Film hero (`.film-hero`)
On the unfiltered home view only (`#/apps` with no search or filter), the
Sqrap film sits above the agent note as one `<button>` around its poster.
- **Frame**: centred, at most 960px wide, 16:9, `--r-card`, a 1px `--line`
  hairline (`--line-2` on hover), 32px under the top of the content. At ≤640px
  it takes the full content width with `--r-lg` and 20px above.
- **Play button** (`.film-play`): a 72px circle in the centre (56px at ≤640px),
  `--bg` fill (`--surface` on hover), a solid `--ink` triangle, `--shadow-pop`.
- **Length** (`.film-time`): a `0:43` pill 14px from the bottom right corner,
  `--scrim` fill, `--bg` text at 12.5px, tabular numerals.
- The poster has fixed dimensions and WebP sizes in `public/film/`, next to the
  film (`sqrap-film-1080-v3.mp4`, `sqrap-film-720-v3.mp4` at ≤640px). There is no
  `<video>` on the page until the button is pressed; the film then opens in the
  lightbox. Never put text over the poster beyond the length.

### Agent note (`.agent-note`)
On the browse views only, one centred 14.5px `--mute` line above the sentence
states Sqrap's claim to agents: the claim in 500 `--ink`, then links in `--ink`,
underlined. It sits 24px under the top of the content (16px on phones) and the
sentence's top padding shrinks to 38px (20px on phones), so the sentence moves
down only by the line's height. It is server-rendered so agents that fetch the
page without JavaScript read it.

### Sentence filter (`.sentence`)
On the browse views the headline is the filter, a centred sentence whose chips
are the facets: "Show me [💳 Pricing ▾] [pages ▾] from [🤖 AI ▾] sites, on
[🖥️ desktop ▾]". Sites lead with Industry ("Show me [AI ▾] [sites ▾] on
[any device ▾]"); sections lead with Section type.
- Type: 52px / 500, `--track-display`, line-height 1.45, `--ink`; 30px at
  ≤640px. It wraps naturally, and a connecting word never wraps away from its chip.
- Chips are `.chip` at the sentence's size, ending in a `▾` in `--faint`. An
  unset facet reads "all", "any" or "any device" in `--faint`; a set one reads in
  `--ink` with its emoji (from `lib/taxonomy-emoji.js`, never hard-coded in the
  render code), a country flag, or a color swatch dot.
- The view noun (sites / pages / sections) is a chip too.
- Secondary facets (page type or section where they are not the lead, color,
  theme, country) wait on a centred row under the sentence (about 16px of
  visible space above it, 12px on phones) as `+ color` add-chips at UI size: plain `.chip`s (36px, 15px,
  `--chip` fill, no border) with a `--mute` label that turns `--ink` on hover;
  32px and 14.5px at ≤640px. Once set they join the
  sentence ("in [● blue ×]", "in [🌙 dark ×] mode", "from [🇯🇵 Japan ×]") with a
  clear (×) in place of the caret. A search query reads "matching [“pricing” ×]".
- Under the sentence and its add-chip row, one 17px `--mute` line: the count and the source promise ("214
  pages · every screenshot links back to its source"), plus an underlined
  "Clear" (`.clear-link`) while any filter or query is set.
- The sentence is a `role="group"` with an `aria-label`; each chip's accessible
  name is "Facet: value" (e.g. "Industry: AI").
- Menus keep the UI type, open centred under their chip and are nudged inside
  the window; at ≤640px they open as a full-width bottom sheet.

### Infinite scroll (`.sentinel`)
Browse lists load in batches: the first replaces the skeleton cards, then an
empty `.sentinel` below the grid (36px above, 80px below) triggers the next batch
when it comes within 1200px of the viewport. A loading batch shows skeleton
cards at the end of the grid. A failed batch shows a `.chip` "Couldn’t load
more — try again" in the sentinel. Once the list ends the sentinel is removed.
There is no page number in the URL.

### Menus
The **menu** is a white popover with a `--line` border, `--r-lg`,
`--shadow-pop` and 8px padding, 6px below its chip.
- **Items** are 38px tall (44px in the phone bottom sheet), `--r-sm`, padded
  0 12px 0 10px, with at least 24px between the label and the count. Counts are
  12.5px `--faint` with tabular numerals, right-aligned.
- **Icon slot** (`.ico`): filter menus give every item a fixed 20px slot with
  the emoji (16px), flag or color swatch centred in it, then 10px to the label,
  so all labels start at the same x. The "Any …" row has an empty slot and is
  followed by a 1px `--line` hairline (`.menu-sep`). Group headings
  (`.menu-group`, e.g. regions in the country menu) indent to the label column.
- **States**: hover and keyboard focus fill `--surface`, and focus adds the
  `--accent` ring inset. The selected item has no fill: its label turns 500 and
  a 16px `--accent` check replaces its count.

### Cards (`.card`)
Site, page and section cards share one shape: a **frame** and a **caption**.
- **Frame** (`.frame`): 16:10, `--r-lg`, a 1px `--line` hairline,
  `overflow: hidden`, no shadow and no backdrop. A desktop shot fills it edge
  to edge, cropped from the top. A phone shot (`.is-mobile`) sits centred on
  `--chip` at 86% of the frame height with `--r-sm`. A section crop
  (`.is-section`) is full width on `--chip`, centred when short and cropped from
  the top when tall. Skeletons are the same frame on `--chip`.
- **Caption** (`.cap`): one 15px line with ellipsis, 12px below the frame. The
  lead is 500 `--ink`, then ` · `-separated details in `--mute`:
  - site card: **Name** · industry · domain (desktop shot only; phone shot when
    the site has no desktop one)
  - page card: **Site** · pattern · domain
  - section card: **Site** · section type
  - on a site's own page: **Pattern** · path, or **Section type** · path
- No logo tile on cards, and never the site's own logo. The source domain is
  shown on every site and page card.
- **Domain link** (`.cap-out`): on browse site and page cards the domain links
  out to the real site in a new tab, with the 14px external icon. It stays
  `--mute` and turns `--ink` and underlined on hover. The rest of the card is
  one main link or button (`.card-main`) stretched over it.
- **Hover**: the frame border goes to `--line-2` and the image scales to 1.015
  over 0.2s. `prefers-reduced-motion` turns the scale off.
- **Save** (`.like`): site and page cards carry a 36px round heart button over
  the frame's top-right corner, 10px in: `--bg` with a `--line` hairline,
  `--surface` on hover, the 20px heart in `--ink`. It fades in (0.2s) on card
  hover or focus and stays visible once saved and on touch screens. Saved
  (`aria-pressed="true"`), the heart icon fills with `--accent`; the button
  itself never does. Section cards have none.
- **Add to board** (`.board-btn`): the same 36px round button, left of the
  heart (54px from the right edge), with a square-plus icon. It shows like the
  heart and opens the board menu (`.menu.board-menu`, fixed under the button,
  above the lightbox): a `--faint` "Add to board" label, the boards with an
  `--accent` check on those holding the design (the count otherwise), then "New
  board…", which turns into a `--chip` pill input and a small `--ink` pill
  button. While the menu is open the button's icon is `--accent`.
- **More like this** (`.more-like`): the same 36px round button, left of the
  heart (and of the board button when there is one), with a sparkle icon, on
  sections and home-page screens. Unlike the heart it is always visible so it
  can be found: the icon is `--mute` at rest and `--ink` on card hover or focus
  (and on touch screens).
- **Similar sites**: at the bottom of a site page, a `.group-title` "Similar
  sites" over the sites grid (`.app-grid`). The row is left out entirely when
  there is nothing to show.

### Boards (`#/boards`, `#/board/<id>`, `#/b/<share id>`)
- `#/boards`: the `.site-head` headline "Boards", an inline form (`.inline-form`:
  a `--chip` pill input and an `--ink` pill button) to create one, then the
  board cards in the sites grid: the cover in a card frame (the board icon in
  `--faint` on `--chip` when empty) and a caption with the name and count.
- `#/board/<id>`: "← All boards", the name as display type, a `--mute` line
  with the counts and whether it is public, then outlined chips (Rename, Make
  public/private, Copy link, Delete). Rename and the delete confirm open as an
  `.inline-form` under them. Each card gets a 36px round remove button
  (`.board-remove`, an ✕) in its frame's top-left corner.
- `#/b/<share id>`: the same header without the chips, the browse cards, each
  with its source domain link.

### Site page (`#/app/<id>`)
- **Back link** (`.back`): "← All sites", 14.5px `--mute` text, top-left under
  the top bar.
- **Header** (`.site-head`), centred: the site name as display type (48px/500,
  `--track-display`), the tagline in `--mute` (17px) below it, then two centred
  rows. No logo tile, ours or the site's.
  - **Actions** (`.site-actions`), 24px below, 8px apart: "Visit domain.com ↗"
    (`.visit-btn`), the primary action, a 44px full pill in `--ink` with `--bg`
    text (16px/500, 22px side padding), `--ink-2` on hover, linking to the source;
    then Save (heart, `--accent` once saved) and Board as 44px round icon-only
    buttons (`.round-btn`: no fill, a `--line-2` border, a 20px icon, `--surface`
    on hover) with a `title` tooltip. On phones the row wraps and a long domain
    ends in an ellipsis.
  - **Facts** (`.site-facts`), 20px below: a wrapping row of `.chip` in `--ink-2`:
    the industry with its emoji, the styles, the country with its flag, and
    "N pages".
- **Controls** (`.site-controls`), centred: a `.seg` platform switch
  (Desktop | Mobile, only the platforms the site has), then a wrapping row of
  `.chip` buttons for the page patterns present on that platform, led by "All
  pages", each with its pattern emoji. The active chip is an `--ink` fill with
  white text.
- **Attribution** (`.attribution`): "Screenshots captured … from domain", 14.5px
  `--mute`, centred, the domain underlined in `--ink-2`.
- The Pages and Sections grids are the browse grids and cards. "Sections" is a
  `.group-title`: 28px/500, centred, 72px above the grid it heads.

### Lightbox
A full-screen `--scrim` with Esc / ← / → and a focus trap; focus returns to the
card that opened it. The bar: the site name at 500 over a `--mute` caption
(type · path · platform · "2 of 9", one line with ellipsis), then, for a page,
a "Save" `.chip` (`.lb-like`, the heart `--accent` once saved), a "Board" `.chip`
(`.lb-board`, opens the board menu) and the domain as a
`.chip` link, both on `--chip-dark` with white text, and a round 40px close button.
The round prev / next buttons share the `--chip-dark` fill (`--chip-dark-2` on
hover). The shot sits in a white `--r-lg` frame and scrolls inside it.

**Film** (`.lb-film`): the home page film uses the same scrim, bar and close
button, with no prev / next. The player keeps its native controls, fills the
stage at 16:9 up to 1280px wide on `--ink` with `--r-lg`, and starts with sound.
Closing stops and removes it, and focus returns to the film hero.

### Dialogs (About, Request removal, Sign in, API keys, Connect your agent)
`--r-card` (24px), a `--line` hairline, `--shadow-pop`, 32px padding (24px on
phones), at most 460px wide. The title is display type (28px/500,
`--track-display`), the body `--ink-2`. Inputs are 44px `--r-pill` fields on
`--chip` with no border (the textarea uses `--r-lg`); placeholders are `--mute`
and the focus ring stays `--accent`. An invalid field gets a 1px inset `--ink`
ring. The primary button is a 40px full pill in `--ink` with white text;
secondary actions ("Close") are `.chip` buttons.

**Sign in** (`#auth`: sign in, sign up, and the emailed-link steps) is the same
dialog at 420px, everything left-aligned but the footer. Top to bottom:
- A 36px round `--chip` close button (`.dialog-close`, 16px X), 20px from the
  top right, instead of a "Close" chip.
- The title, then a 16px `--mute` lead.
- "Continue with Google" (`.google-btn`): a full-width 48px pill, white with a
  `--line-2` hairline, 16px/500 `--ink`, `--surface` on hover. Google's "G" sits
  at 20px, 12px left of the label. Its four brand colours are the one exception
  to the token rule: never recolour the logo, and never use them elsewhere.
- An "or" divider (`.auth-or`): 14px `--mute` between two `--line` hairlines,
  hidden whenever the Google button is.
- The fields, with "Forgot password?" in 14.5px `--mute` at the right end of the
  Password label row.
- The submit button, a full-width 48px `--ink` pill, 16px/500.
- A centred 13.5px `--mute` footer: the mode switch (link underlined in
  `--ink-2`), then "Privacy · Terms".

**API keys** (`#/keys`) is a dialog of the same kind: a list of keys
(`.key-list`), one per row between `--line` hairlines, the name at 500 over a
14.5px `--mute` line (prefix · created date) with a `.chip` "Revoke" on the
right ("Confirm revoke" on the first press). A new key appears once in a box
with a `--line-2` hairline and `--r-lg`, in monospace on `--chip`, with a `.chip`
"Copy" beside it.

**Connect your agent** (`#/connect`) is the same dialog, centred, top to bottom:
- **Close** (`.connect-close`): a 36px round `--chip` button with a 16px X, 20px
  from the top right corner, instead of a "Close" chip.
- **Link-up row** (`.connect-link`, decorative): a 60px `--ink` tile with the
  white mark, a 36px dashed `--line-2` line, the plug icon in `--accent`, another
  line, and a 60px white tile with a `--line-2` hairline and a 28px terminal
  prompt icon. Tiles are `--r-lg`, gaps 10px. Never a third-party logo.
- The title, then a 16px `--mute` lead.
- **Prompt card** (`.connect-card`): `--surface`, a `--line` hairline, `--r-lg`,
  left-aligned 14.5px `--ink-2` in the UI font, 134px tall. It scrolls inside and
  fades out at the bottom until scrolled to the end. The key, masked until it is
  copied, sits in a small white pill with a `--line` hairline (`.connect-key`).
- The status line, centred, only while it has something to say.
- **Copy prompt**: a full-width 48px `--ink` pill, 16px/500, with an 18px copy
  icon that turns into a check while it reads "Copied".
- A 13.5px `--mute` footnote: a 16px lock icon and a "Manage keys" link.

**Document pages** (`/terms`, `/agents`) use `.doc`: a 680px column, a 48px
display headline, 24px section titles and 17px/500 `h3`s. A copyable snippet
(`.code-block`) is a muted label with a small outlined `.chip` "Copy" on the
right, over monospace on `--chip` with `--r-lg` that scrolls sideways inside
its box rather than widening the page.

### Liked (`#/liked`)
The site-page header (`.site-head`) reads "Liked" over a `--mute` count line
("2 sites · 5 pages"), then a "Sites" and a "Pages" `.group-title`, each over the
browse grid and cards of what was saved. Nothing saved, and signed out, show an
empty state ("Nothing saved yet" with a "Browse sites" chip; "Sign in to see
what you saved" with a "Sign in" chip).

### Empty and error states
Centred: a display title (28px/500, `--track-display`), a muted line, and a
`.chip` button with an icon ("Clear filters", "Try again"). "No sites yet" has
no button. The "Couldn't load more" retry under a list is a `.chip` too.

## 7. Motion
Short and quiet. Card hover (border and 1.015 image scale) takes 0.2s ease,
fills 0.2s, the search field's width 0.2s. No entrance animation, and no scale
under `prefers-reduced-motion`.

## 8. Responsive
- **≤1100px**: the gutter shrinks to 24px.
- **<1280px / <960px / <560px**: the browse grids go to 3, 2 and 1 columns.
- **≤900px**: the search field hides behind its icon.
- **≤640px**: the gutter is 16px, Connect your agent takes its own row, the
  site name drops to 36px and dialogs pad 24px. The top bar must fit at 360px.
- There is never any horizontal page scroll.
