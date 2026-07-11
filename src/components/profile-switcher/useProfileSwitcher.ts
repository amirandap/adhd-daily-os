import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ProfileRepository, type ProfilesResponse } from '../../core/services/api.service';
import { useAuth } from '../../context/AuthContext';
import { Logger } from '../../utils/logger';

/**
 * Data + actions for the profile switcher.
 *
 * - `load()` fetches the org's children + parent members (parent-only endpoint).
 * - `switchToChild()` mints a child session WITHOUT a PIN (the parent is
 *   already authenticated and controls the child), hands the token to
 *   AuthContext, and routes home — same handoff LoginView does after a PIN.
 * - Switching to another parent is a credentialed flow handled in the overlay
 *   (ParentPasswordPrompt), not here.
 */
export function useProfileSwitcher() {
  const navigate = useNavigate();
  const { user, betterAuthSession, login } = useAuth();

  const [profiles, setProfiles] = useState<ProfilesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [switchingId, setSwitchingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setProfiles(await ProfileRepository.getProfiles());
    } catch (err) {
      Logger.error('Failed to load profiles', err);
      setError('No se pudieron cargar los perfiles.');
    } finally {
      setLoading(false);
    }
  }, []);

  const switchToChild = useCallback(async (userId: number): Promise<boolean> => {
    setSwitchingId(userId);
    setError('');
    try {
      const { token, user: switched } = await ProfileRepository.switchToChild(userId);
      login(switched, token);
      navigate('/');
      return true;
    } catch (err) {
      Logger.error('Failed to switch to child profile', err);
      setError(err instanceof Error ? err.message : 'No se pudo cambiar de perfil');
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
    loading,
    error,
    switchingId,
    load,
    switchToChild,
    currentChildId,
    currentParentId,
  };
}
