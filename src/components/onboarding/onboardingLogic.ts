/** Lógica pura del asistente de bienvenida (sin React): validación de PIN y máquina de pasos. */

export const PIN_LENGTH = 4;
export const MAX_CHILD_NAME = 50;

export const EMOJI_CHOICES = ['🦁', '🐯', '🐼', '🦊', '🐸', '🦄', '🐙', '🚀', '🌟', '🐶', '🐱', '🦋'] as const;

export type OnboardingStep = 'child' | 'template' | 'kidPin' | 'parentPin' | 'done';
export const STEP_ORDER: readonly OnboardingStep[] = ['child', 'template', 'kidPin', 'parentPin', 'done'];

export interface OnboardingStatusLike {
  hasChild: boolean;
  hasKidPin: boolean;
  hasParentPin: boolean;
}

/** Deja solo dígitos y recorta a 4 (para el onChange del input). */
export function sanitizePin(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, PIN_LENGTH);
}

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Devuelve el mensaje de error (en español) o null si el PIN y su confirmación son válidos. */
export function validatePin(pin: string, confirm: string, forbidden?: string): string | null {
  if (!isValidPin(pin)) return `El PIN debe tener ${PIN_LENGTH} números.`;
  if (pin !== confirm) return 'Los dos PIN no coinciden.';
  if (forbidden && pin === forbidden) return 'Elige un PIN distinto al del niño o niña.';
  return null;
}

export function validateChildName(name: string): string | null {
  const t = name.trim();
  if (t.length === 0) return 'Escribe un nombre.';
  if (t.length > MAX_CHILD_NAME) return `Usa ${MAX_CHILD_NAME} letras o menos.`;
  if (/[<>]/.test(t)) return 'El nombre tiene caracteres no permitidos.';
  return null;
}

export function isOnboardingComplete(s: OnboardingStatusLike): boolean {
  return s.hasChild && s.hasKidPin && s.hasParentPin;
}

/** Primer paso pendiente según lo que ya existe (permite retomar el asistente). */
export function initialStep(s: OnboardingStatusLike): OnboardingStep {
  if (!s.hasChild) return 'child';
  if (!s.hasKidPin) return 'kidPin';
  if (!s.hasParentPin) return 'parentPin';
  return 'done';
}

export function nextStep(step: OnboardingStep): OnboardingStep {
  const i = STEP_ORDER.indexOf(step);
  return STEP_ORDER[Math.min(i + 1, STEP_ORDER.length - 1)];
}

/** Paso anterior; null si no se puede volver (ya se creó el niño/a, o es el primero). */
export function prevStep(step: OnboardingStep, childCreated: boolean): OnboardingStep | null {
  const i = STEP_ORDER.indexOf(step);
  if (i <= 0 || step === 'done') return null;
  const prev = STEP_ORDER[i - 1];
  if (childCreated && (prev === 'child' || prev === 'template')) return null;
  return prev;
}

/** Pasos visibles en el indicador (sin "done"); número 1-based del actual. */
export function stepProgress(step: OnboardingStep): { current: number; total: number } {
  const total = STEP_ORDER.length - 1;
  return { current: Math.min(STEP_ORDER.indexOf(step) + 1, total), total };
}
