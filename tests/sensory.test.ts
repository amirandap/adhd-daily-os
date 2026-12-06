import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SENSORY_PROFILE,
  resolveSensory,
  sanitizeSensoryProfile,
  type SensoryProfile,
} from '../src/utils/sensory';

const p = (patch: Partial<SensoryProfile> = {}): SensoryProfile => ({ ...DEFAULT_SENSORY_PROFILE, ...patch });

describe('resolveSensory', () => {
  it('normal: todo activo salvo animaciones perpetuas', () => {
    expect(resolveSensory(p())).toEqual({
      sounds: true, confetti: true, celebration: 'full', haptics: true, loops: false, largeText: false,
    });
  });

  it('festivo activa los loops', () => {
    expect(resolveSensory(p({ level: 'festivo' })).loops).toBe(true);
  });

  it('calmo apaga todo aunque los interruptores estén encendidos; texto grande se respeta', () => {
    expect(resolveSensory(p({ level: 'calmo', largeText: true }))).toEqual({
      sounds: false, confetti: false, celebration: 'compact', haptics: false, loops: false, largeText: true,
    });
  });

  it('los interruptores apagan piezas sueltas', () => {
    const f = resolveSensory(p({ level: 'festivo', sounds: false, confetti: false, celebrations: false, haptics: false }));
    expect(f).toMatchObject({ sounds: false, confetti: false, celebration: 'compact', haptics: false, loops: true });
  });

  it('prefers-reduced-motion siempre pasa a lo más calmado (sin tocar sonidos)', () => {
    expect(resolveSensory(p({ level: 'festivo' }), true)).toEqual({
      sounds: true, confetti: false, celebration: 'compact', haptics: false, loops: false, largeText: false,
    });
  });
});

describe('sanitizeSensoryProfile', () => {
  it('basura -> defaults; parcial -> mezcla campo a campo', () => {
    expect(sanitizeSensoryProfile(null)).toEqual(DEFAULT_SENSORY_PROFILE);
    expect(sanitizeSensoryProfile({ level: 'x', sounds: 'no' })).toEqual(DEFAULT_SENSORY_PROFILE);
    expect(sanitizeSensoryProfile({ level: 'calmo', largeText: true }))
      .toEqual({ ...DEFAULT_SENSORY_PROFILE, level: 'calmo', largeText: true });
  });
});
