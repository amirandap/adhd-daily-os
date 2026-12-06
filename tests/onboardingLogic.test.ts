import { describe, it, expect } from 'vitest';
import {
  initialStep, isOnboardingComplete, isValidPin, nextStep, prevStep, sanitizePin, stepProgress,
  validateChildName, validatePin,
} from '../src/components/onboarding/onboardingLogic';

describe('PIN', () => {
  it('sanitizePin deja solo 4 dígitos', () => {
    expect(sanitizePin('12a3-45')).toBe('1234');
    expect(sanitizePin('')).toBe('');
  });
  it('isValidPin exige exactamente 4 dígitos', () => {
    expect(isValidPin('0000')).toBe(true);
    for (const p of ['123', '12345', 'abcd', '12 3', '']) expect(isValidPin(p)).toBe(false);
  });
  it('validatePin: formato, confirmación y PIN prohibido', () => {
    expect(validatePin('1234', '1234')).toBeNull();
    expect(validatePin('12', '12')).toMatch(/4 números/);
    expect(validatePin('1234', '1235')).toMatch(/no coinciden/);
    expect(validatePin('1234', '1234', '1234')).toMatch(/distinto/);
    expect(validatePin('1234', '1234', '9999')).toBeNull();
  });
});

describe('nombre', () => {
  it('valida vacío, largo y caracteres peligrosos', () => {
    expect(validateChildName('Ana')).toBeNull();
    expect(validateChildName('   ')).not.toBeNull();
    expect(validateChildName('x'.repeat(51))).not.toBeNull();
    expect(validateChildName('<b>')).not.toBeNull();
  });
});

describe('máquina de pasos', () => {
  const none = { hasChild: false, hasKidPin: false, hasParentPin: false };
  it('initialStep retoma en el primer paso pendiente', () => {
    expect(initialStep(none)).toBe('child');
    expect(initialStep({ ...none, hasChild: true })).toBe('kidPin');
    expect(initialStep({ hasChild: true, hasKidPin: true, hasParentPin: false })).toBe('parentPin');
    expect(initialStep({ hasChild: true, hasKidPin: true, hasParentPin: true })).toBe('done');
  });
  it('isOnboardingComplete', () => {
    expect(isOnboardingComplete(none)).toBe(false);
    expect(isOnboardingComplete({ hasChild: true, hasKidPin: true, hasParentPin: true })).toBe(true);
  });
  it('nextStep avanza y se detiene en done', () => {
    expect(nextStep('child')).toBe('template');
    expect(nextStep('template')).toBe('kidPin');
    expect(nextStep('kidPin')).toBe('parentPin');
    expect(nextStep('parentPin')).toBe('done');
    expect(nextStep('done')).toBe('done');
  });
  it('prevStep no deja volver a crear al niño/a ya creado', () => {
    expect(prevStep('child', false)).toBeNull();
    expect(prevStep('template', false)).toBe('child');
    expect(prevStep('kidPin', false)).toBe('template');
    expect(prevStep('kidPin', true)).toBeNull();
    expect(prevStep('parentPin', true)).toBe('kidPin');
    expect(prevStep('done', true)).toBeNull();
  });
  it('stepProgress: 4 pasos visibles', () => {
    expect(stepProgress('child')).toEqual({ current: 1, total: 4 });
    expect(stepProgress('parentPin')).toEqual({ current: 4, total: 4 });
    expect(stepProgress('done')).toEqual({ current: 4, total: 4 });
  });
});
