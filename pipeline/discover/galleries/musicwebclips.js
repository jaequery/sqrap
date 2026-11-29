// MUSIC WEB CLIPS (musicwebclips.net), "バンド・アーティスト・音楽関連のWEBデザイン
// ギャラリーサイト": a Japanese gallery of band, artist and music web design from
// Japan and abroad, kept since 2016, about 5,400 picks in late November 2026 (artist
// sites such as Sigur Rós, Mogwai, The Cure, Vampire Weekend and Parcels, festivals,
// labels, venues, instrument and audio makers such as Moog and TASCAM). Its home
// page lists the picks newest first, about 42 a page, paged with /page/<n>/ back to
// 2016 (page 130 today; the page past the last is a 404, which ends the listing).
// Every card carries the site's own link (VISIT) beside its /archives/<id>/ page,
// so no page per site is fetched and the archive page is the sourceRef. Many picks
// are release or tour pages deep inside a label's or artist's site
// (sp.universal-music.co.jp/<artist>/<album>/); those are skipped and home pages
// (or a language root like /en) kept. It states no selection criteria, so it keeps
// the normal quality bar. Every site is tagged Music. robots.txt disallows only
// /wp-admin/.
import { candidateDomain } from "../normalize.js";
import { paged } from "./paged.js";

const BASE = "https://musicwebclips.net";
const ARCHIVE = /^https:\/\/musicwebclips\.net\/archives\/\d+\/?$/;
// A site's home page, or one or two language segments like /en or /gb/en.
const LANG_ROOT = /^(?:\/[a-z]{2}(?:[-_][a-z]{2})?){0,2}\/?(?:index\.html?)?$/i;
const OWN = /(^|\.)musicwebclips\.net$/i;

export const name = "musicwebclips";

// A listing page (cheerio) to its cards [{ url, name, sourceRef, root }] in page
// order; `root` is false for a pick deep inside a larger site.
export function cards($) {
  return $("article.article__item")
    .map((_, el) => {
      const card = $(el);
      const visit = card.find("a.article__btn[target='_blank'][href]").first().attr("href");
      const ref = card.find("h2.article__title a[href]").first().attr("href")?.trim();
      let u;
      try {
        u = new URL(visit?.trim());
      } catch {
        return null;
      }
      if (!/^https?:$/.test(u.protocol) || OWN.test(u.hostname) || !ref || !ARCHIVE.test(ref)) return null;
      u.search = "";
      u.hash = "";
      return {
        url: u.href,
        // Titles run "<artist> | Official Site" or "<festival> | <dates> | <venue>".
        name: card.find("h2.article__title").first().text().split(/\s+[|｜]\s+|｜/)[0].trim() || null,
        sourceRef: ref.endsWith("/") ? ref : `${ref}/`,
        root: LANG_ROOT.test(u.pathname),
      };
    })
    .get()
    .filter(Boolean);
}

export async function* listing({ limit }) {
  const domains = new Set();
  let yielded = 0;
  // Deep picks are dropped here rather than in parse, so that a page of only
  // release pages does not read as the end of the listing; paged reads on lazily.
  const entries = paged({
    name,
    limit: Infinity,
    maxPages: 400,
    pageUrl: (n) => `${BASE}/${n > 1 ? `page/${n}/` : ""}`,
    parse: cards,
  });
  try {
    for await (const { root, ...entry } of entries) {
      if (!root) continue;
      const domain = candidateDomain(entry.url);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yield { ...entry, industryHint: "Music" };
      if (++yielded >= limit) return;
    }
  } catch (err) {
    if (!/^HTTP 404 for .*\/page\/\d+\/$/.test(err.message)) throw err;
  }
}
