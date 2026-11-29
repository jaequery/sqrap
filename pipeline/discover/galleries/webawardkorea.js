// Web Award Korea (웹어워드코리아, i-award.or.kr), the Korea Internet Professionals
// Association's (KIPFA) yearly website award since 2004: a panel of several
// thousand registered evaluators scores each candidate on visual design, UI,
// technology, content, service and marketing, and the association names a
// 대상 (grand prize) and a 최우수상 (excellence prize) in each of some 150 fields
// (conglomerates, construction, banks and insurers, universities, hospitals,
// shopping malls, hotels, public agencies, web agencies, campaigns): about 210
// winners a year, mostly Korean corporate, public and brand sites (SsangYong E&C,
// KG Mobility, Lotte World Tower Mall, Hyundai Glovis, Sejong University). The
// winners pages, one per prize and year (Awarded01 grand, Awarded02 excellence;
// Awarded03 still shows a 2011 list and is not read), list every winner with a
// link to its evaluation page, whose 등록정보 table gives the site's URL, its
// registration type (데스크탑웹 or 모바일웹) and its field ("부문 > 분야", mapped
// to industry), so one page is fetched per new winner. Years come from the
// year menu on the newest winners page (the landing page links it), newest first,
// the latest five read. Mobile-web entries are skipped (most repeat a PC entry
// and point at an m. host; a PC entry's m. host loses its m.), and so are
// recruiting sites (채용), dev servers on a port and picks deep inside a larger
// site (a campaign page under a corporate domain). Language roots (/kr, /ko-kr)
// are kept, and so is a home page reached through the CMS's start file
// (/kr/index, /main/main.html, /svc/main/index.do), read as the site's root. The award scores far more than design (like
// the WebAwards), so it keeps the normal quality bar. robots.txt allows
// everything but login, member and admin paths (it turns away AI-training
// crawlers such as GPTBot, not SqrapBot).
import * as cheerio from "cheerio";
import { knownSourceRefs } from "../../../lib/db.js";
import { fetchHtml } from "../http.js";

const BASE = "https://www.i-award.or.kr";
const MAX_YEARS = 5;
const PRIZES = ["Awarded01", "Awarded02"];
const OWN = /(^|\.)(i-award|kipfa)\.or\.kr$/i;
// A site's home page or a language root: up to two language segments (/kr,
// /ko-kr, /eng, /kor/en).
const LANG_ROOT = /^(?:\/[a-z]{2,3}(?:[-_][a-z]{2})?){0,2}\/?$/i;
// A home page reached through its start file, at most three segments deep:
// /index.html, /kr/index, /main/main.html, /user/main/mainView.do.
const START_FILE = /^(?:\/[\w-]+){0,2}\/(?:index|main|home|mainview|default)(?:\.[a-z]{2,5})?$/i;
const SKIP = /채용/;

export const name = "webawardkorea";

// Field keywords (the 분야 after "부문 >") → lib/taxonomy.js INDUSTRIES, first
// match wins. Broad fields (conglomerates, manufacturing, public agencies, IT
// solutions, marketing) carry no hint.
const INDUSTRY = [
  [/NFT|가상자산|블록체인/, "Crypto"],
  [/AI/, "AI"],
  [/에이전시|디자인정보/, "Agency & Portfolio"],
  [/은행|금융|보험|증권|자산관리|신용카드|투자/, "Finance"],
  [/의료|병원|제약|헬스케어|피부과|안과|치과|건강|바이오|보건/, "Health"],
  [/대학|교육|학교|어학|학습/, "Education"],
  [/패션|의류|화장품|뷰티|코스메틱/, "Fashion"],
  [/식음료|식품|음료|주류|식자재|외식|레스토랑/, "Food & Drink"],
  [/쇼핑|몰$|커머스/, "E-commerce"],
  [/호텔|리조트|여행|관광|항공/, "Travel"],
  [/부동산|하우징|주택/, "Real estate"],
  [/건설|인테리어|가구|건축/, "Architecture & Interior"],
  [/웹진|방송|신문|미디어|출판|매거진/, "Media & Publishing"],
  [/음악/, "Music"],
  [/영화|예술|게임|엔터테인먼트|전시|체험|레포츠|레저|스포츠|공원|문화/, "Entertainment"],
  [/자동차|차량|모빌리티/, "Automotive"],
  [/비영리|사회공헌|사회복지|종교|국제기관|재단/, "Nonprofit"],
  [/커뮤니티/, "Community & Social"],
];

const text = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

export function industryOf(field) {
  const area = text(field).split(">").pop().trim();
  return INDUSTRY.find(([re]) => re.test(area))?.[1] ?? null;
}

// Award years a page links to (the landing page's newest-year link, a winners
// page's year menu), newest first.
export function years(html) {
  const $ = cheerio.load(html);
  const found = $("option[value], a[href]")
    .map((_, el) => Number(String($(el).attr("value") ?? $(el).attr("href")).match(/\/web\/prize\/(\d{4})\/Awarded01\.aspx$/i)?.[1]))
    .get()
    .filter((y) => y > 2000);
  return [...new Set(found)].sort((a, b) => b - a);
}

// A winners page to [{ ref, award, title }], in page order, mobile and
// recruiting awards left out. `ref` is the evaluation page, the site's sourceRef.
export function winners(html) {
  const $ = cheerio.load(html);
  const seen = new Set();
  return $("table tbody tr")
    .get()
    .flatMap((tr) => {
      const cells = $(tr).children("td");
      const href = $(tr).find("a[href*='REG_SEQNO=']").attr("href");
      const seq = String(href ?? "").match(/[?&]REG_SEQNO=(\d+)/)?.[1];
      if (!seq || seen.has(seq)) return [];
      seen.add(seq);
      const award = text(cells.eq(0).text());
      if (/모바일/.test(award) || SKIP.test(award)) return [];
      return [{ ref: `${BASE}/Web/Assess/FinalCandidateView.aspx?REG_SEQNO=${seq}`, award, title: text(cells.eq(1).text()) || null }];
    });
}

// An evaluation page to { url, name, industry }, or null when it is a mobile-web
// entry, a recruiting site, or names no home page of a site of its own.
export function entry(html) {
  const $ = cheerio.load(html);
  // Each 등록정보 row's value without its buttons (사이트보기, 등록분야 목록보기).
  const info = {};
  const links = {};
  $("th").each((_, th) => {
    const key = text($(th).text());
    if (!key || key in info) return;
    const td = $(th).nextAll("td").first().clone();
    links[key] = td.find("a[href]").first().attr("href") ?? "";
    td.find("a").remove();
    info[key] = text(td.text());
  });
  if (/모바일/.test(info["등록구분"] ?? "")) return null;
  const field = info["후보등록분야"] ?? "";
  if (SKIP.test(field) || SKIP.test(info["타이틀"] ?? "")) return null;
  let raw = text(info["URL"] || links["URL"]).split(" ")[0];
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.port || !url.hostname.includes(".") || OWN.test(url.hostname)) return null;
  if (/^\d+(\.\d+){3}$/.test(url.hostname) || /^(dev|test|stg|staging)[.-]/i.test(url.hostname)) return null;
  if (START_FILE.test(url.pathname)) url.pathname = "/";
  else if (!LANG_ROOT.test(url.pathname)) return null;
  url.hostname = url.hostname.replace(/^m\./i, "");
  url.search = "";
  url.hash = "";
  return { url: url.href, name: info["타이틀"] || null, industry: industryOf(field) };
}

export async function* listing({ limit }) {
  let all;
  try {
    const [newest] = years(await fetchHtml(`${BASE}/Web/Prize/`));
    all = newest ? years(await fetchHtml(`${BASE}/Web/Prize/${newest}/Awarded01.aspx`)).slice(0, MAX_YEARS) : [];
  } catch (err) {
    console.warn(`[${name}] skipping: ${err.message}`);
    return;
  }
  if (!all.length) {
    console.warn(`[${name}] no award years in the winners page's year menu; its format may have changed`);
    return;
  }
  const seen = new Set();
  let yielded = 0;
  for (const year of all) {
    for (const prize of PRIZES) {
      let list;
      try {
        list = winners(await fetchHtml(`${BASE}/Web/Prize/${year}/${prize}.aspx`));
      } catch (err) {
        console.warn(`[${name}] skipping ${year} ${prize}: ${err.message}`);
        continue;
      }
      if (!list.length && year === all[0]) console.warn(`[${name}] no winners on ${year} ${prize}; its format may have changed`);
      const known = list.length ? await knownSourceRefs(list.map((w) => w.ref)) : new Set();
      for (const { ref, title } of list) {
        if (yielded >= limit) return;
        if (seen.has(ref) || known.has(ref)) continue;
        seen.add(ref);
        let e;
        try {
          e = entry(await fetchHtml(ref));
        } catch (err) {
          console.warn(`[${name}] skipping ${ref}: ${err.message}`);
          continue;
        }
        if (!e) continue;
        yielded++;
        yield { url: e.url, name: e.name || title, industryHint: e.industry, countryHint: "KR", sourceRef: ref };
      }
    }
  }
}
