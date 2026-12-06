/**
 * useSensoryProfile
 * Perfil sensorial por niña. Lectura: GET /api/settings/sensory (requireChild,
 * la app de la niña lo necesita); escritura: PUT (solo padres, pestaña
 * Sensorial). Mientras carga o sin red se usa el último perfil recordado en
 * localStorage, o los defaults ('normal').
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import {
  getStoredSensoryProfile,
  sanitizeSensoryProfile,
  setSensoryProfile,
  type SensoryProfile,
} from '../../utils/sensory';

export function useSensoryProfile() {
  const enabled = useAuthEnabled();
  const query = useQuery({
    queryKey: queryKeys.sensory,
    queryFn: async () => sanitizeSensoryProfile(await apiFetch<unknown>('/api/settings/sensory')),
    staleTime: 1000 * 60 * 5,
    enabled,
  });
  return { ...query, profile: query.data ?? getStoredSensoryProfile() };
}

export function useSetSensoryProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: SensoryProfile) =>
      apiFetch<unknown>('/api/settings/sensory', { method: 'PUT', body: JSON.stringify(profile) }),
    onSuccess: (data) => {
      const profile = sanitizeSensoryProfile(data);
      queryClient.setQueryData(queryKeys.sensory, profile);
      setSensoryProfile(profile);
    },
  });
}
