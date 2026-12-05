import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ProfileRepository, ApiError, type ProfilesResponse } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuth } from '../../context/AuthContext';
import { Logger } from '../../utils/logger';

/** Shared query options so the hook and the button's prefetch stay in sync. */
export const profilesQueryOptions = {
  queryKey: queryKeys.profiles,
  queryFn: () => ProfileRepository.getProfiles(),
  // The roster of children + parents changes rarely, so keep it fresh for a
  // while: reopening the switcher within this window is instant (no spinner).
  staleTime: 1000 * 60 * 5,
  gcTime: 1000 * 60 * 30,
} as const;

/**
 * Data + actions for the profile switcher.
 *
 * Profiles are loaded through TanStack Query (cached under queryKeys.profiles),
 * so the "¿Quién eres?" grid shows instantly on repeat opens and only
 * revalidates in the background — the button also prefetches this same query,
 * so even the first open is usually instant.
 *
 * - `switchToChild()` mints a child session WITHOUT a PIN and hands the token to
 *   AuthContext, mirroring the PIN-login handoff.
 * - Switching to another parent is a credentialed flow handled in the overlay.
 */
export function useProfileSwitcher() {
  const navigate = useNavigate();
  const { user, betterAuthSession, login } = useAuth();

  const {
    data: profiles = null,
    isLoading,
    isError,
    refetch,
  } = useQuery<ProfilesResponse>({
    ...profilesQueryOptions,
    // Show the previous roster while a background revalidation runs, so a stale
    // reopen never flashes a loading state.
    placeholderData: (prev) => prev,
    // A 401 won't fix itself by retrying (AuthContext already handles it).
    retry: (count, err) =>
      !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
  });

  const [switchError, setSwitchError] = useState('');
  const [switchingId, setSwitchingId] = useState<number | null>(null);

  // Kept as `load` so the overlay can `await load()` to refresh after an upload.
  const load = useCallback(async () => { await refetch(); }, [refetch]);

  const switchToChild = useCallback(async (userId: number): Promise<boolean> => {
    setSwitchingId(userId);
    setSwitchError('');
    try {
      const { token, user: switched } = await ProfileRepository.switchToChild(userId);
      login(switched, token);
      navigate('/');
      return true;
    } catch (err) {
      Logger.error('Failed to switch to child profile', err);
      setSwitchError(err instanceof Error ? err.message : 'No se pudo cambiar de perfil');
      return false;
    } finally {
      setSwitchingId(null);
    }
  }, [login, navigate]);

  // The active profile: a child if a child token is present, otherwise the
  // signed-in parent. Used to mark the current tile and drive the button avatar.
  const currentChildId = user?.role === 'child' ? user.id : null;
  const currentParentId = currentChildId === null
    ? (betterAuthSession?.user?.id ?? null)
    : null;

  return {
    profiles,
    // Only show the spinner on the very first load (no cached data yet).
    loading: isLoading && !profiles,
    error: switchError || (isError ? 'No se pudieron cargar los perfiles.' : ''),
    switchingId,
    load,
    switchToChild,
    currentChildId,
    currentParentId,
  };
}
