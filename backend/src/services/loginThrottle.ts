/**
 * PIN brute-force throttle for POST /api/child-auth/login.
 *
 * PINs are 4 digits (10,000 combos), and the only other limiter is a shared
 * per-API-key bucket, so each account/IP needs its own failed-attempt counter.
 *
 * Storage is an in-memory Map ON PURPOSE: PM2 runs the backend as a single
 * fork process (instances: 1, see CLAUDE.md), so one process sees every
 * attempt. A restart clears the counters (acceptable: it costs an attacker
 * nothing more than the backoff already served, and avoids a migration that
 * would break login if deployed out of order). If the backend ever scales to
 * several instances this MUST move to the DB/Redis.
 *
 * Policy (exponential backoff after a free allowance):
 *   - per user id: first 5 failures free, then lock 30s, 60s, 120s ... cap 15min
 *   - per IP:      first 20 failures free, then the same backoff (cap 15min)
 *   - a successful login clears the user's counter (not the IP's, so one
 *     good login cannot be used to launder guesses against other accounts).
 * Trade-off: an attacker can lock a specific kid out for up to 15 min by
 * failing on purpose; the parent can still log in with email/password.
 */

interface Entry {
  failures: number;
  lockedUntil: number;
  lastFailure: number;
}

const USER_FREE = 5;
const IP_FREE = 20;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;
const STALE_MS = 60 * 60_000;
const MAX_ENTRIES = 10_000;

const users = new Map<string, Entry>();
const ips = new Map<string, Entry>();

const lockFor = (failures: number, free: number): number => {
  if (failures <= free) return 0;
  return Math.min(BASE_LOCK_MS * 2 ** (failures - free - 1), MAX_LOCK_MS);
};

const prune = (map: Map<string, Entry>, now: number) => {
  if (map.size < MAX_ENTRIES) return;
  for (const [k, e] of map) {
    if (now - e.lastFailure > STALE_MS && e.lockedUntil < now) map.delete(k);
  }
  // Hard cap if everything is still fresh: drop oldest insertions.
  while (map.size >= MAX_ENTRIES) {
    const first = map.keys().next().value;
    if (first === undefined) break;
    map.delete(first);
  }
};

/** Seconds the caller must wait, or 0 if the attempt may proceed. */
export const getLoginLockSeconds = (userId: number | string, ip: string, now = Date.now()): number => {
  const u = users.get(String(userId));
  const i = ips.get(ip);
  const until = Math.max(u?.lockedUntil ?? 0, i?.lockedUntil ?? 0);
  return until > now ? Math.ceil((until - now) / 1000) : 0;
};

export const recordLoginFailure = (userId: number | string, ip: string, now = Date.now()): void => {
  const bump = (map: Map<string, Entry>, key: string, free: number) => {
    prune(map, now);
    const prev = map.get(key);
    // Counters decay after an hour of quiet.
    const failures = prev && now - prev.lastFailure < STALE_MS ? prev.failures + 1 : 1;
    map.set(key, { failures, lastFailure: now, lockedUntil: now + lockFor(failures, free) });
  };
  bump(users, String(userId), USER_FREE);
  bump(ips, ip, IP_FREE);
};

export const recordLoginSuccess = (userId: number | string): void => {
  users.delete(String(userId));
};

/** Test helper. */
export const resetLoginThrottle = (): void => {
  users.clear();
  ips.clear();
};
