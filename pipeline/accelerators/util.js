// Helpers shared by the accelerator fetchers.

// "zeet.co" or "https://zeet.co/" -> "https://zeet.co/"; null for anything
// that is not an http(s) URL.
export function siteUrl(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  try {
    const u = new URL(/^[a-z][\w+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".")) return null;
    return u.href;
  } catch {
    return null;
  }
}

// Company pages in a row without a website that mean the program's pages have
// changed, not that those companies have none.
const NO_WEBSITE_LIMIT = 10;

const noWebsites = (name, pages) =>
  new Error(`[${name}] none of the ${pages} company pages read has a website; the page format may have changed`);

// For callers that read company pages one by one: call the result with each
// page's website. Throws once the first NO_WEBSITE_LIMIT pages all lack one.
export function websiteGuard(name) {
  let pages = 0;
  let found = false;
  return (website) => {
    pages++;
    if (website) found = true;
    if (!found && pages >= NO_WEBSITE_LIMIT) throw noWebsites(name, pages);
  };
}

// Runs details() over the rows one at a time (the fetchers' own pages are
// throttled to 1 request a second per host anyway). A page that fails is
// logged and keeps its roster row; throws when pages load but none of them has
// a website.
export async function withDetails(program, rows, log = () => {}) {
  const out = [];
  let loaded = 0;
  for (const row of rows) {
    try {
      out.push(await program.details(row));
      loaded++;
    } catch (err) {
      log(`[${program.name}] ${row.companyUrl}: ${err.message}`);
      out.push(row);
    }
  }
  if (loaded && !out.some((r) => r.website)) throw noWebsites(program.name, loaded);
  return out;
}
