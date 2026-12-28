import { jsonBody } from "../../../../lib/admin";
import { addSeeds, siteStatuses } from "../../../../lib/admin-data";
import { httpError, operatorRoute } from "../../../../lib/operator";
import { addSites } from "../../../../lib/operator-discovery";

export const dynamic = "force-dynamic";

// Operator API (lib/operator.js): Bearer $SQRAP_INGEST_TOKEN, else 404.

// Adds sites to the pipeline as `discovered`, the same way `npm run seed` does:
// opt-outs are refused here and robots.txt is checked at capture. The cron
// route then captures and judges them.
// Body: { urls: ["https://a.com", ...] } or { urls: "one URL per line" }, at most
// 100. Or, for sites found in a gallery, { sites: [{ url, source, sourceRef,
// name, industryHint, countryHint }] }, which keep their source.
// Returns { results: [{ url, result: "inserted" | "known" | <refusal reason> }] }.
export const POST = operatorRoute(async (request) => {
  const { urls, sites } = (await jsonBody(request)) ?? {};
  return sites ? addSites(sites) : addSeeds(urls, "operator");
});

// Where each site is in the pipeline: ?domains=a.com,b.com (at most 100).
// Returns [{ domain, site: { status, quality, reasons, scores, captureProblem, lastError, ... } | null,
// optout, home: [{ platform, sm, lg }] }]. The /shots URLs answer the same token.
export const GET = operatorRoute(async (request) => {
  const domains = (new URL(request.url).searchParams.get("domains") || "").split(",").map((d) => d.trim()).filter(Boolean);
  if (!domains.length) throw httpError(400, "Pass ?domains=a.com,b.com", { domains: "Comma-separated domains" });
  return siteStatuses(domains);
});
