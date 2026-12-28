// Second chances for sites that failed because our side broke down (Chromium
// out of memory, a browser that died, a screenshot that never came back), not
// because of the site. Server only; behind GET and POST /api/operator/retries
// and `npm run retry:infra`.
//
// Bounded on purpose. A site gets one fresh set of attempts from here, ever:
// the 'infra_retry' event marks it, so a page that keeps crashing the browser
// fails again and stays failed. Only errors named in REASONS qualify; anything
// else (a bot check, robots.txt, an opt-out, a redirect, DNS, a slow site, a
// verdict of the judge) is left alone.
import { all, OPTOUT_BLOCKS, recordEvent, tx } from "./db.js";
import { lockClaims } from "./operator-leases.js";

const REASONS = [
  ["out_of_resources", "Chromium ran out of memory or files", /ERR_INSUFFICIENT_RESOURCES/],
  ["target_crashed", "the browser tab crashed", /Target crashed/],
  ["page_crashed", "the page crashed", /Page crashed/],
  ["crashed", "the run died 3 times while capturing", /^crashed$/],
  ["browser_closed", "the browser was gone", /(?:browser|context|page|target)[^\n]{0,40} (?:has been|was) closed|(?:Target|Browser) closed|browser has disconnected/i],
  ["screenshot_timeout", "the screenshot timed out", /screenshot: Timeout \d+ ?ms exceeded/i],
];

const DNS = /ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED|ENOTFOUND/;
// Every other failure, for the report.
const LEFT = [
  ["robots_disallowed", /^robots_disallowed$/], ["blocked", /^blocked$/], ["redirected_offsite", /^redirected_offsite$/],
  ["dns", DNS],
  ["bad_capture", /^(?:bad_capture|no_capture)$/], ["judge", /^judge_/], ["timeout", /^timeout$|Timeout \d+ ?ms exceeded/i],
  ["unreachable", /net::ERR_/],
];

// Which reason a stored last_error falls under; `ours` when it qualifies.
export function classify(lastError) {
  const text = lastError ?? "";
  // DNS wins over everything: no message naming it is ever retried.
  if (DNS.test(text)) return { reason: "dns", ours: false };
  const ours = REASONS.find(([, , re]) => re.test(text));
  if (ours) return { reason: ours[0], ours: true };
  return { reason: LEFT.find(([, re]) => re.test(text))?.[0] ?? "other", ours: false };
}

const failedSites = () => all(`
  SELECT s.id, s.domain, s.last_error, s.attempts,
    EXISTS (SELECT 1 FROM optouts o WHERE o.domain = s.domain AND ${OPTOUT_BLOCKS}) AS opted_out,
    EXISTS (SELECT 1 FROM events e WHERE e.site_id = s.id AND e.kind = 'infra_retry') AS retried
  FROM sites s WHERE s.status = 'failed' ORDER BY s.updated_at, s.id`);

const group = (list, keyOf, extra = () => ({})) => {
  const groups = new Map();
  for (const x of list) groups.set(keyOf(x), [...(groups.get(keyOf(x)) ?? []), x.domain]);
  return [...groups].map(([reason, domains]) => ({ reason, ...extra(reason), count: domains.length, domains: domains.sort() })).sort((a, b) => b.count - a.count);
};

const ourGroups = (list) => group(list, (r) => r.reason, (reason) => ({ what: REASONS.find(([id]) => id === reason)?.[1] }));

// What a retry would do now, without doing it: { failed, retry: [{ reason,
// what, count, domains }], left: [{ reason, count, domains }] }. `picked` are
// the rows behind `retry`, oldest failure first.
async function plan(limit) {
  const rows = (await failedSites()).map((s) => {
    const { reason, ours } = classify(s.last_error);
    const why = s.opted_out ? "optout" : ours && s.retried ? "already_retried" : reason;
    return { ...s, reason: why, ours: ours && why === reason };
  });
  const ours = rows.filter((r) => r.ours);
  const picked = ours.slice(0, limit);
  return {
    picked,
    report: {
      failed: rows.length, limit,
      retry: ourGroups(picked),
      waiting: ours.length - picked.length, // beyond `limit`
      left: group(rows.filter((r) => !r.ours), (r) => r.reason),
    },
  };
}

export const planRetries = async (limit) => (await plan(limit)).report;

// Does it: the picked sites go back to discovered with no attempts used.
// Returns the report, with `retried` the domains that were moved. `id` names
// the request: sent again (its answer got lost) it moves nothing more and
// returns what it did the first time.
export function applyRetries(limit, id) {
  return tx(async () => {
    await lockClaims();
    const done = await all(`SELECT s.domain, e.detail::jsonb->>'reason' AS reason FROM events e JOIN sites s ON s.id = e.site_id
      WHERE e.kind = 'infra_retry' AND e.detail::jsonb->>'request' = @id`, { id });
    const { picked, report } = await plan(done.length ? 0 : limit);
    if (done.length) return { ...report, limit, retry: ourGroups(done), retried: done.map((r) => r.domain).sort() };
    // Only while the site is still failed for the reason it was picked for.
    const moved = await all(`
      UPDATE sites SET status = 'discovered', attempts = 0, last_error = NULL, updated_at = @now
      FROM unnest(@ids::text[], @errors::text[]) AS p(id, error)
      WHERE sites.id = p.id AND sites.status = 'failed' AND sites.last_error = p.error
      RETURNING sites.id, sites.domain, p.error`,
    { ids: picked.map((r) => r.id), errors: picked.map((r) => r.last_error), now: new Date().toISOString() });
    for (const r of moved) await recordEvent(r.id, "infra_retry", { request: id, reason: classify(r.error).reason, was: r.error.slice(0, 300) });
    return { ...report, retried: moved.map((r) => r.domain).sort() };
  });
}
