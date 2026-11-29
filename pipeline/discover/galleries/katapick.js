// Katapick (katapick.com), a Japanese gallery that picks three Web design
// references a day, each launched or redesigned within the last 18 months and
// checked in a real browser, with notes on its colors, fonts and layout: 184
// sites in late November 2026, about a third from abroad. Mostly Japanese
// corporate, brand, recruiting, shop and event sites (Tawaraya, Hoshino
// Resorts, AFURI Brewing, Kokuyo's recruiting site), anime, game and VTuber
// sites, and overseas studios and AI products. Its /llms.txt lists every site
// newest first, each linking its /sites/<slug>.md page, which names the site's
// URL, category and industry; one .md page is fetched per site whose
// /sites/<slug> page is not yet stored as a site's sourceRef. A pick deep
// inside a larger site (a campaign page under a corporate domain, an event
// page on nijisanji.jp) is skipped: Sqrap captures the host's home page, which
// is not what was picked. Its own campaign subdomains (2nd-anniv.18trip.jp)
// and language roots (/en, /ja/) are kept. The category (EC, portfolio,
// media), else the industry note, hints an industry. robots.txt allows these
// pages; /api/ is disallowed and not used. It keeps the normal quality bar.
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";
import { candidateDomain } from "../normalize.js";

const BASE = "https://katapick.com";
const MD = /^https:\/\/katapick\.com\/sites\/([a-z0-9-]+)\.md$/;
const OWN = /(^|\.)katapick\.com$/i;
const LANG_ROOT = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i;
const BATCH = 50;

export const name = "katapick";

// カテゴリ → lib/taxonomy.js INDUSTRIES. Corporate, recruiting, LP, brand,
// service and event say nothing about the industry.
const CATEGORY_INDUSTRY = [
  [/^EC$/, "E-commerce"],
  [/ポートフォリオ/, "Agency & Portfolio"],
  [/メディア/, "Media & Publishing"],
  [/VTuber/, "Entertainment"],
];

// 業種 (free text) → INDUSTRIES, first match wins.
const INDUSTRY_NOTE = [
  [/AI|人工知能/, "AI"],
  [/SaaS|ソフトウェア|クラウド/, "SaaS"],
  [/開発者|デベロッパー|API/, "Developer tools"],
  [/銀行|金融|証券|保険|決済|信用金庫|フィンテック/, "Finance"],
  [/暗号|クリプト|Web3|ブロックチェーン/, "Crypto"],
  [/医療|病院|クリニック|製薬|ヘルスケア|介護|健康/, "Health"],
  [/教育|学校|大学|スクール/, "Education"],
  [/ファッション|アパレル|ジュエリー|時計|鞄|バッグ|ランドセル/, "Fashion"],
  [/飲食|食品|カフェ|コーヒー|菓子|スイーツ|酒|ビール|醸造|ベーカリー|パン|レストラン|ラーメン|チョコレート|米/, "Food & Drink"],
  [/ホテル|旅館|宿泊|観光|旅行|リゾート|航空|鉄道/, "Travel"],
  [/不動産|住宅|マンション/, "Real estate"],
  [/建築|設計|インテリア|家具|建設/, "Architecture & Interior"],
  [/デザイン|制作会社|広告|クリエイティブ|エージェンシー/, "Agency & Portfolio"],
  [/出版|メディア|新聞|雑誌|書店/, "Media & Publishing"],
  [/音楽|レーベル|アーティスト|ライブ/, "Music"],
  [/アニメ|ゲーム|映画|VTuber|配信|エンタメ|テーマパーク|博物館|美術館/, "Entertainment"],
  [/自動車|車|バイク/, "Automotive"],
  [/NPO|自治体|財団|行政/, "Nonprofit"],
];

// /llms.txt to its sites' .md page URLs, newest first, each once.
export function mdPages(text) {
  const seen = new Set();
  const out = [];
  for (const [, url] of String(text).matchAll(/\]\((https:\/\/katapick\.com\/sites\/[a-z0-9-]+\.md)\)/g)) {
    if (MD.test(url) && !seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

// A /sites/<slug>.md page to { url, name, category, note }, null without a URL.
export function entry(md) {
  const field = (label) => md.match(new RegExp(`^- ${label}:\\s*(.+)$`, "m"))?.[1].trim() ?? null;
  const url = field("URL");
  if (!url) return null;
  const meta = field("カテゴリ") ?? "";
  const category = meta.split(/\s*\/\s*地域:/)[0].trim() || null;
  const note = meta.match(/業種:\s*(.+)$/)?.[1].trim() ?? null;
  const title = md.match(/^# (.+)$/m)?.[1] ?? "";
  // "<name>｜<category>のWebデザイン参考": the name is before the last "｜".
  const name = title.replace(/｜[^｜]*Webデザイン参考\s*$/, "").trim() || null;
  return { url, name, category, note };
}

export function industry(category, note) {
  for (const [re, label] of CATEGORY_INDUSTRY) if (category && re.test(category)) return label;
  for (const [re, label] of INDUSTRY_NOTE) if (note && re.test(note)) return label;
  return null;
}

// True when the pick is a host's home page (or a language root), the page Sqrap captures.
export const isHomePage = (u) => LANG_ROOT.test(u.pathname) && !u.search;

export async function* listing({ limit }) {
  const refs = mdPages(await fetchHtml(`${BASE}/llms.txt`));
  if (!refs.length) {
    console.warn(`[${name}] no /sites/ pages in /llms.txt; its format may have changed`);
    return;
  }
  const domains = new Set();
  let yielded = 0;
  for (let i = 0; i < refs.length && yielded < limit; i += BATCH) {
    const batch = refs.slice(i, i + BATCH);
    const pageOf = (md) => md.replace(/\.md$/, "");
    const known = await knownSourceRefs(batch.map(pageOf));
    for (const md of batch) {
      if (yielded >= limit) return;
      const sourceRef = pageOf(md);
      if (known.has(sourceRef)) continue;
      const e = entry(await fetchHtml(md));
      if (!e) continue;
      let u;
      try {
        u = new URL(e.url);
      } catch {
        continue;
      }
      if (OWN.test(u.hostname) || !isHomePage(u)) continue;
      const domain = candidateDomain(u.href);
      if (!domain || domains.has(domain)) continue;
      domains.add(domain);
      yielded++;
      yield { url: u.href, name: e.name, industryHint: industry(e.category, e.note), sourceRef };
    }
  }
}
