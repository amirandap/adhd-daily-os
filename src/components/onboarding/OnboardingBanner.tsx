import { useOnboardingStatus } from '../../hooks/queries/useOnboarding';
import { ButtonLink } from '../ui';

/** Aviso en el panel de administración mientras falte el niño/a o algún PIN. */
export function OnboardingBanner() {
  const { data } = useOnboardingStatus();
  if (!data || data.complete) return null;
  return (
    <div role="region" aria-label="Configuración inicial"
      className="flex flex-col gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-indigo-900">
        <strong>Falta terminar la configuración:</strong>{' '}
        {!data.hasChild ? 'crea el perfil del niño o la niña.' : !data.hasKidPin ? 'ponle un PIN.' : 'crea tu PIN de padre o madre.'}
      </p>
      <ButtonLink to="/bienvenida" size="sm">Continuar</ButtonLink>
    </div>
  );
}
