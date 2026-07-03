-- Migration: 006_reward_redeem_limits.sql
-- rewards.daily_redeem_limit / weekly_redeem_limit / global_redeem_limit are
-- used throughout the app (middleware/validation.ts, routes/rewards.ts POST/
-- PUT/redeem) but no migration file in this repo ever created them —
-- production almost certainly has them from an undocumented manual ALTER
-- TABLE. Adding them here so a fresh clone's schema matches what the code
-- actually expects.
ALTER TABLE rewards
  ADD COLUMN IF NOT EXISTS daily_redeem_limit SMALLINT UNSIGNED NULL
    COMMENT 'Max redeems per day. NULL = unlimited',
  ADD COLUMN IF NOT EXISTS weekly_redeem_limit SMALLINT UNSIGNED NULL
    COMMENT 'Max redeems per rolling 7-day window. NULL = unlimited',
  ADD COLUMN IF NOT EXISTS global_redeem_limit SMALLINT UNSIGNED NULL
    COMMENT 'Max redeems ever. NULL = unlimited';
