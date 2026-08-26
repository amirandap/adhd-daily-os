/**
 * Tests de `src/services/dynamicPricing.ts` — lógica PURA, sin mocks.
 *
 * Por qué importa: estas funciones deciden cuántas monedas 🪙 vale una tarea
 * y cuánto cuesta un premio. Un error acá no rompe nada visiblemente — solo
 * hace que Chichi cobre de menos o pague de más, en silencio, para siempre.
 */

import { describe, it, expect } from 'vitest';
import {
  completionSignal,
  redemptionSignal,
  calculateNewPrice,
  calculateNewRewardPrice,
  priceTrendOf,
  DEFAULT_CONFIG,
} from '../src/services/dynamicPricing.js';

const LOW = DEFAULT_CONFIG.completionThresholdLow;   // 0.30
const HIGH = DEFAULT_CONFIG.completionThresholdHigh; // 0.80

describe('completionSignal(r, low, high)', () => {
  it('devuelve +1 cuando la tarea nunca se completó (r = 0)', () => {
    // r=0 → (low - 0) / low = 1 → señal máxima de "subí el precio".
    expect(completionSignal(0, LOW, HIGH)).toBe(1);
  });

  it('devuelve -1 cuando la tarea se completó siempre (r = 1)', () => {
    // r=1 → (high - 1) / (1 - high) = -1 → "bajá el precio".
    expect(completionSignal(1, LOW, HIGH)).toBeCloseTo(-1, 10);
  });

  it('devuelve 0 exactamente en el umbral bajo (r === low, borde cerrado)', () => {
    // El borde es estricto (`r < low`), no `<=`: en el umbral no hay señal.
    expect(completionSignal(LOW, LOW, HIGH)).toBe(0);
  });

  it('devuelve 0 exactamente en el umbral alto (r === high, borde cerrado)', () => {
    expect(completionSignal(HIGH, LOW, HIGH)).toBe(0);
  });

  it('devuelve 0 en toda la zona neutra entre los umbrales', () => {
    expect(completionSignal(0.5, LOW, HIGH)).toBe(0);
    expect(completionSignal(0.31, LOW, HIGH)).toBe(0);
    expect(completionSignal(0.79, LOW, HIGH)).toBe(0);
  });

  it('escala linealmente dentro de la zona baja', () => {
    // A mitad de camino entre 0 y low → media señal.
    expect(completionSignal(0.15, LOW, HIGH)).toBeCloseTo(0.5, 10);
  });

  it('escala linealmente dentro de la zona alta', () => {
    expect(completionSignal(0.9, LOW, HIGH)).toBeCloseTo(-0.5, 10);
  });

  it('no divide por cero cuando low = 0', () => {
    // Math.max(low, 1e-6) protege la división; r nunca es < 0 tras el clamp.
    expect(Number.isFinite(completionSignal(0, 0, HIGH))).toBe(true);
    expect(completionSignal(0, 0, HIGH)).toBe(0);
  });

  it('no divide por cero cuando high = 1', () => {
    // r=1 no es > high=1, así que cae en la zona neutra sin dividir por 0.
    expect(completionSignal(1, LOW, 1)).toBe(0);
  });
});

describe('redemptionSignal(rate, low, high)', () => {
  const RLOW = DEFAULT_CONFIG.rewardThresholdLow;   // 0.10
  const RHIGH = DEFAULT_CONFIG.rewardThresholdHigh; // 0.50

  it('devuelve -1 cuando el premio nunca se canjea (rate = 0)', () => {
    // Poca redención → abaratar (señal negativa).
    expect(redemptionSignal(0, RLOW, RHIGH)).toBe(-1);
  });

  it('devuelve 0 en ambos umbrales (bordes cerrados)', () => {
    expect(redemptionSignal(RLOW, RLOW, RHIGH)).toBe(0);
    expect(redemptionSignal(RHIGH, RLOW, RHIGH)).toBe(0);
  });

  it('sube (positivo) cuando se canjea por encima del umbral alto', () => {
    expect(redemptionSignal(0.6, RLOW, RHIGH)).toBeCloseTo(0.2, 10);
  });

  it('capea la señal en +1 aunque el premio se canjee compulsivamente', () => {
    // Sin el cap, un rate de 10/día divergería y explotaría el precio.
    expect(redemptionSignal(2, RLOW, RHIGH)).toBe(1);
    expect(redemptionSignal(50, RLOW, RHIGH)).toBe(1);
  });

  it('es la señal INVERSA a la de tareas: mucha redención encarece', () => {
    expect(redemptionSignal(5, RLOW, RHIGH)).toBeGreaterThan(0);
    expect(completionSignal(1, LOW, HIGH)).toBeLessThan(0);
  });
});

describe('calculateNewPrice — tareas', () => {
  const task = (over: Partial<Parameters<typeof calculateNewPrice>[0]> = {}) => ({
    taskId: 't1',
    baseCoins: 10,
    currentCoins: 10,
    completionRate7d: 0.5,
    avgDifficulty: null,
    ...over,
  });

  it('sube el precio cuando la tarea casi no se completa', () => {
    const r = calculateNewPrice(task({ completionRate7d: 0 }));
    // primary = 0.7 → capado por maxDailyChange (0.2) → 10 * 1.2 = 12
    expect(r.newCoins).toBe(12);
    expect(r.reason).toBe('low_completion');
    expect(r.changed).toBe(true);
  });

  it('baja el precio cuando la tarea se completa siempre', () => {
    const r = calculateNewPrice(task({ completionRate7d: 1 }));
    expect(r.newCoins).toBe(8);
    expect(r.reason).toBe('high_completion');
  });

  it('nunca cambia más que maxDailyChange en una corrida', () => {
    const r = calculateNewPrice(task({ completionRate7d: 0, currentCoins: 100, baseCoins: 100 }));
    expect(Math.abs(r.delta)).toBeLessThanOrEqual(DEFAULT_CONFIG.maxDailyChange + 1e-9);
    expect(r.newCoins).toBe(120);
  });

  it('sube el precio ante feedback "difícil" (avgDifficulty = -1)', () => {
    const r = calculateNewPrice(task({ avgDifficulty: -1 }));
    expect(r.newCoins).toBe(12);
    expect(r.reason).toBe('difficult_feedback');
  });

  it('baja el precio ante feedback "fácil" (avgDifficulty = +1)', () => {
    const r = calculateNewPrice(task({ avgDifficulty: 1 }));
    expect(r.newCoins).toBe(8);
    expect(r.reason).toBe('easy_feedback');
  });

  it('sanea entradas fuera de rango (rate > 1, difficulty < -1)', () => {
    // Datos corruptos no deben producir precios absurdos.
    const loco = calculateNewPrice(task({ completionRate7d: 99, avgDifficulty: -99 }));
    const sano = calculateNewPrice(task({ completionRate7d: 1, avgDifficulty: -1 }));
    expect(loco.newCoins).toBe(sano.newCoins);
  });

  it('respeta el piso base * minMultiplier', () => {
    // base 10 → piso 5. Desde 5 con señal a la baja, no puede bajar más.
    const r = calculateNewPrice(task({ currentCoins: 5, completionRate7d: 1 }));
    expect(r.newCoins).toBe(5);
    expect(r.changed).toBe(false);
    expect(r.reason).toBe('no_change');
  });

  it('respeta el techo base * maxMultiplier', () => {
    // base 10 → techo 20. Desde 19 con señal al alza, corta en 20.
    const r = calculateNewPrice(task({ currentCoins: 19, completionRate7d: 0 }));
    expect(r.newCoins).toBe(20);
  });

  it('marca "combined" cuando dos señales distintas empujan a la vez', () => {
    const r = calculateNewPrice(task({ completionRate7d: 0, avgDifficulty: -1 }));
    expect(r.reason).toBe('combined');
  });

  it('aplica idle boost cuando la tarea lleva días sin completarse', () => {
    const r = calculateNewPrice(
      task({ completionRate7d: 0.5, daysSinceLastCompletion: 5 })
    );
    // idle = 0.05 * log2(5/5 + 1) = 0.05 → round(10 * 1.05) = 11
    expect(r.newCoins).toBe(11);
    expect(r.reason).toBe('idle_boost');
  });

  it('el cooldown mueve al menos 1 moneda hacia base cuando el redondeo se lo come', () => {
    // base 10, actual 15, sin señales, 5 días sin cambio de precio.
    // delta ≈ -0.033 → round(15 * 0.9667) = 15 → la rama de rescate baja a 14.
    const r = calculateNewPrice(
      task({ currentCoins: 15, completionRate7d: 0.5, daysSinceLastPriceChange: 5 })
    );
    expect(r.newCoins).toBe(14);
    expect(r.reason).toBe('cooldown_to_base');
  });

  it('no aplica cooldown antes de cooldownDays', () => {
    const r = calculateNewPrice(
      task({ currentCoins: 15, completionRate7d: 0.5, daysSinceLastPriceChange: 1 })
    );
    expect(r.newCoins).toBe(15);
    expect(r.changed).toBe(false);
  });
});

describe('calculateNewRewardPrice — premios', () => {
  const reward = (over: Partial<Parameters<typeof calculateNewRewardPrice>[0]> = {}) => ({
    rewardId: 'r1',
    baseCost: 10,
    currentCost: 10,
    redemptionRate: 0.3, // zona neutra
    ...over,
  });

  it('encarece el premio cuando se canjea mucho (anti-binge)', () => {
    const r = calculateNewRewardPrice(reward({ redemptionRate: 2 }));
    // g = +1 → delta capado a +0.2 → 12
    expect(r.newCost).toBe(12);
    expect(r.reason).toBe('high_redemption');
  });

  it('abarata el premio cuando nunca se canjea', () => {
    const r = calculateNewRewardPrice(reward({ redemptionRate: 0 }));
    expect(r.newCost).toBe(8);
    expect(r.reason).toBe('low_redemption');
  });

  it('no cambia nada en la zona neutra', () => {
    const r = calculateNewRewardPrice(reward({ redemptionRate: 0.3 }));
    expect(r.newCost).toBe(10);
    expect(r.changed).toBe(false);
    expect(r.reason).toBe('no_change');
  });

  it('trata un redemptionRate negativo (dato corrupto) como 0', () => {
    const negativo = calculateNewRewardPrice(reward({ redemptionRate: -5 }));
    const cero = calculateNewRewardPrice(reward({ redemptionRate: 0 }));
    expect(negativo.newCost).toBe(cero.newCost);
  });

  it('respeta piso y techo relativos a base_cost', () => {
    expect(calculateNewRewardPrice(reward({ currentCost: 5, redemptionRate: 0 })).newCost).toBe(5);
    expect(calculateNewRewardPrice(reward({ currentCost: 19, redemptionRate: 5 })).newCost).toBe(20);
  });

  it('el piso nunca baja de 1 moneda, aunque base_cost sea diminuto', () => {
    const r = calculateNewRewardPrice(reward({ baseCost: 1, currentCost: 1, redemptionRate: 0 }));
    expect(r.newCost).toBeGreaterThanOrEqual(1);
  });
});

describe('priceTrendOf', () => {
  it('clasifica la tendencia para el badge del frontend', () => {
    expect(priceTrendOf(10, 12)).toBe('up');
    expect(priceTrendOf(12, 10)).toBe('down');
    expect(priceTrendOf(10, 10)).toBe('stable');
  });
});
