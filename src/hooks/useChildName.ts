import { useAuth } from '../context/AuthContext';
import { useOnboardingStatus } from './queries/useOnboarding';

const FALLBACK_CHILD_NAME = 'tu peque';

/**
 * Nombre del niño o la niña para los textos del panel de adultos. Solo consulta
 * con sesión de padre: sin ella el endpoint responde 401 y cerraría la sesión.
 */
export function useChildName(): string {
  const { betterAuthSession } = useAuth();
  const { data } = useOnboardingStatus(!!betterAuthSession);
  return data?.childName ?? FALLBACK_CHILD_NAME;
}
