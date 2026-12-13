-- What the production cron spent on Claude (judge, styles, tags) per UTC day,
-- in USD as estimated from each call's usage (costOf in pipeline/judge). The
-- cron route stops judging for the day once SQRAP_AI_DAILY_USD is reached.
-- Expand-only: code from before this migration never reads it.
CREATE TABLE IF NOT EXISTS ai_spend (
  day TEXT PRIMARY KEY,
  usd DOUBLE PRECISION NOT NULL DEFAULT 0
);
