-- Gives back the capture attempts that production's pipeline cron spent while
-- its function was running out of memory (JETH-71C9PH). From the deploy that
-- put image embeddings into the cron (#263, 2026-12-02 09:12 UTC) until they
-- moved to their own function (#277, 2026-12-11 18:13 UTC), the embedding step
-- shared the 3 GB function with two Chromium captures. Captures then failed with
-- net::ERR_INSUFFICIENT_RESOURCES, "Target crashed", "browser has been closed" or
-- screenshot timeouts, and runs killed mid-capture counted a crash attempt on
-- every site in flight. Three of those fail a site for good, and in backlog mode
-- failed sites are never re-queued, so good sites were lost to an outage that
-- was not theirs.
--
-- Sites touched in that window that are still waiting for capture get their
-- attempts reset, and those it failed go back to discovered, except permanent
-- capture errors (redirected off-site, blocked, robots.txt), failures the judge
-- set (bad_capture, no_capture, judge_*) and opted-out domains. Data only, no
-- schema change: code from before this migration reads the same columns.
UPDATE sites SET
  status = 'discovered',
  attempts = 0,
  updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
WHERE status IN ('discovered', 'failed')
  AND coalesce(attempts, 0) > 0
  AND updated_at >= '2026-12-02T09:12:00.000Z'
  AND updated_at < '2026-12-11T18:13:00.000Z'
  AND coalesce(last_error, '') NOT IN ('redirected_offsite', 'blocked', 'robots_disallowed', 'bad_capture', 'no_capture')
  AND coalesce(last_error, '') NOT LIKE 'judge\_%'
  AND NOT EXISTS (
    SELECT 1 FROM optouts o
    WHERE o.domain = sites.domain AND coalesce(o.status, 'pending') <> 'dismissed'
  );
