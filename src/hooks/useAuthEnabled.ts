/**
 * useAuthEnabled
 *
 * Gate for server-state queries. Child-scoped endpoints (/api/tasks, /api/rewards,
 * /api/progress, /api/stats, /api/timeline, /api/roulette) are guarded by
 * `requireChild` on the backend and 401 without a valid session.
 *
 * The data providers (TaskProvider / RewardProvider) are mounted ABOVE the router
 * in App.tsx, so their React Query hooks would otherwise fire on EVERY load —
 * including the landing/login page and brand-new browsers with no token — which
 * produced a burst of 401s on every unauthenticated visit (and, via
 * refetchInterval, kept firing every few minutes). Passing `enabled` from this
 * hook makes those queries wait until a child/parent session actually exists.
 *
 * Returns true for both a child PIN session and a parent better-auth session, so
 * a parent viewing the child dashboard still loads data (requireChild resolves
 * the child from the parent's org).
 */
import { useAuth } from '../context/AuthContext';

export function useAuthEnabled(): boolean {
  return useAuth().isAuthenticated;
}
