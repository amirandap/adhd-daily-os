import { useEffect, useRef, useState } from 'react';
import { ButtonLink, ErrorState, LoadingState } from '../ui';
import {
  useCreateChild, useOnboardingStatus, useOnboardingTemplates, useSetProfilePin,
} from '../../hooks/queries/useOnboarding';
import { ChildStep, PinStep, TemplateStep } from './OnboardingSteps';
import {
  EMOJI_CHOICES, initialStep, nextStep, prevStep, stepProgress, type OnboardingStep,
} from './onboardingLogic';

const TITLES: Record<OnboardingStep, string> = {
  child: 'Crea el perfil del niño o la niña',
  template: 'Elige una rutina para empezar',
  kidPin: 'PIN del niño o la niña',
  parentPin: 'Tu PIN de padre o madre',
  done: '¡Todo listo!',
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'No pudimos guardar. Inténtalo de nuevo.');

/** Asistente de bienvenida: crea el primer perfil y los PIN sin tocar la base de datos. */
export function OnboardingWizard() {
  const status = useOnboardingStatus();
  const templates = useOnboardingTemplates();
  const createChild = useCreateChild();
  const setPin = useSetProfilePin();

  const [step, setStep] = useState<OnboardingStep | null>(null);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>(EMOJI_CHOICES[0]);
  const [childId, setChildId] = useState<number | null>(null);
  const [kidPin, setKidPin] = useState<string>();
  const [serverError, setServerError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);

  // Retoma donde se quedó: el estado del servidor decide el primer paso (una sola vez).
  useEffect(() => {
    if (step === null && status.data) {
      setStep(initialStep(status.data));
      if (status.data.childId) setChildId(status.data.childId);
      if (status.data.childName) setName(status.data.childName);
    }
  }, [status.data, step]);

  // Foco al título del paso para lectores de pantalla y teclado.
  useEffect(() => { heading.current?.focus(); }, [step]);

  const go = (s: OnboardingStep) => { setServerError(undefined); setStep(s); };

  if (status.isLoading || (status.data && step === null)) {
    return <div className="min-h-dvh bg-slate-50 flex items-center justify-center"><LoadingState message="Preparando todo..." /></div>;
  }
  if (status.isError || !status.data || step === null) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6">
        <ErrorState message={errMsg(status.error)} onRetry={() => void status.refetch()} />
      </div>
    );
  }

  const childCreated = childId !== null;
  const back = prevStep(step, childCreated);
  const { current, total } = stepProgress(step);
  const busy = createChild.isPending || setPin.isPending;
  const onBack = back ? () => go(back) : undefined;

  const submitTemplate = (template: string) => {
    setServerError(undefined);
    createChild.mutate({ name, avatarEmoji: emoji, template }, {
      onSuccess: c => { setChildId(c.id); go(nextStep('template')); },
      onError: e => setServerError(errMsg(e)),
    });
  };
  const submitPin = (role: 'child' | 'parent') => (pin: string) => {
    if (childId === null) return;
    setServerError(undefined);
    setPin.mutate({ childId, role, pin }, {
      onSuccess: () => { if (role === 'child') setKidPin(pin); go(nextStep(role === 'child' ? 'kidPin' : 'parentPin')); },
      onError: e => setServerError(errMsg(e)),
    });
  };

  return (
    <main className="min-h-dvh bg-slate-50 flex items-start justify-center p-4 sm:items-center">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-lg sm:p-6">
        {step !== 'done' && (
          <p className="mb-2 text-sm font-semibold text-indigo-700">Paso {current} de {total}</p>
        )}
        <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-bold text-slate-900 focus:outline-hidden">
          {TITLES[step]}
        </h1>
        <div aria-live="polite" className="sr-only">{busy ? 'Guardando...' : ''}</div>
        {serverError && step === 'template' && (
          <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{serverError}</p>
        )}

        {step === 'child' && (
          <ChildStep initialName={name} initialEmoji={emoji} busy={busy}
            onSubmit={(n, e) => { setName(n); setEmoji(e); go('template'); }} />
        )}
        {step === 'template' && (
          <TemplateStep templates={templates.data ?? []} initial="rutina-manana" busy={busy}
            onBack={onBack} onSubmit={submitTemplate} />
        )}
        {step === 'kidPin' && (
          <PinStep secret={false} label={`PIN de ${name || 'tu hijo/a'}`} submitLabel="Guardar PIN"
            hint="Son 4 números que usará para entrar en la tablet. Elige algo fácil de recordar."
            busy={busy} serverError={serverError} onBack={onBack} onSubmit={submitPin('child')} />
        )}
        {step === 'parentPin' && (
          <PinStep secret label="Tu PIN de padre o madre" submitLabel="Guardar PIN" forbidden={kidPin}
            hint="Se usa para autorizar cambios en la tablet del niño o la niña (por ejemplo, completar una tarea fuera de horario). Debe ser distinto al suyo."
            busy={busy} serverError={serverError} onBack={onBack} onSubmit={submitPin('parent')} />
        )}
        {step === 'done' && (
          <div className="flex flex-col gap-4">
            <p className="text-slate-700">
              {status.data.childName ?? name} ya tiene su perfil. Puedes ajustar tareas y premios cuando quieras desde el panel.
            </p>
            <ButtonLink to="/horario" size="lg" fullWidth>
              Ir a la vista de {status.data.childName ?? name}
            </ButtonLink>
            <ButtonLink to="/admin" variant="secondary" fullWidth>Ir al panel de administración</ButtonLink>
          </div>
        )}
      </div>
    </main>
  );
}

export default OnboardingWizard;
