/**
 * Tests de `src/services/consistency.ts` — bonus por constancia.
 *
 * CONTEXTO (por qué existe este módulo):
 * El modelo anterior (`services/dynamicPricing.ts` → `completionSignal` +
 * idle boost) subía el precio de una tarea cuanto MENOS se hacía, hasta 2×
 * el valor base, y lo bajaba hasta 0.5× cuando se hacía siempre. Es decir:
 * pagaba más por evitar. Ese algoritmo quedó apagado para tareas y este
 * módulo lo reemplaza con la contingencia inversa — hacer una tarea de
 * forma consistente paga un extra, evitarla nunca paga más.
 *
 * El test que NO se puede borrar es `monotonía`: garantiza que el bonus
 * jamás decrezca al aumentar los días completados. Ese es exactamente el
 * bug que este módulo existe para no repetir.
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CONSISTENCY_TIERS,
  MIN_SCHEDULED_DAYS_FOR_BONUS,
  consistencyBonus,
  consistencyRatio,
} from '../src/services/consistency.js';

describe('consistencyRatio', () => {
  it('7 de 7 días programados es constancia total', () => {
    expect(consistencyRatio({ completedDays: 7, scheduledDays: 7 })).toBe(1);
  });

  it('0 de 7 es cero', () => {
    expect(consistencyRatio({ completedDays: 0, scheduledDays: 7 })).toBe(0);
  });

  it('es relativo a los días PROGRAMADOS, no al tamaño de la ventana', () => {
    // Fútbol (mar/jue) hecho las 2 veces = constancia perfecta. Medirlo
    // contra 7 días lo castigaría por días en que nunca estuvo programado.
    expect(consistencyRatio({ completedDays: 2, scheduledDays: 2 })).toBe(1);
  });

  it('sin días programados devuelve 0 en vez de dividir por cero', () => {
    expect(consistencyRatio({ completedDays: 0, scheduledDays: 0 })).toBe(0);
    expect(Number.isFinite(consistencyRatio({ completedDays: 3, scheduledDays: 0 }))).toBe(true);
  });

  it('nunca pasa de 1 aunque los datos vengan corruptos', () => {
    // Puede pasar si days_of_week cambia después de completar la tarea.
    expect(consistencyRatio({ completedDays: 9, scheduledDays: 7 })).toBe(1);
  });

  it('nunca es negativo', () => {
    expect(consistencyRatio({ completedDays: -3, scheduledDays: 7 })).toBe(0);
  });
});

describe('consistencyBonus', () => {
  const w = (completedDays: number, scheduledDays = 7) => ({ completedDays, scheduledDays });

  it('semana perfecta (7/7) paga el bonus máximo', () => {
    expect(consistencyBonus(w(7)).bonusCoins).toBe(3);
  });

  it('6 de 7 paga el escalón intermedio', () => {
    expect(consistencyBonus(w(6)).bonusCoins).toBe(2);
  });

  it('4 de 7 paga el escalón mínimo', () => {
    expect(consistencyBonus(w(4)).bonusCoins).toBe(1);
  });

  it('2 de 7 todavía no alcanza para bonus', () => {
    expect(consistencyBonus(w(2)).bonusCoins).toBe(0);
  });

  it('el bonus NUNCA es negativo (no es un castigo encubierto)', () => {
    // Barkley: el costo de respuesta va por `punishments`, aplicado a mano
    // por el padre. Este mecanismo solo suma — jamás resta.
    for (let done = 0; done <= 7; done++) {
      expect(consistencyBonus(w(done)).bonusCoins).toBeGreaterThanOrEqual(0);
    }
  });

  it('MONOTONÍA: hacer la tarea más días nunca paga menos (el bug original)', () => {
    // Éste es el invariante central. El modelo viejo lo violaba: con
    // completion_rate > 0.80 bajaba el precio y con < 0.30 lo subía, así que
    // evitar la tarea pagaba más. Si alguien reintroduce esa lógica, este
    // test falla.
    for (let scheduled = 1; scheduled <= 7; scheduled++) {
      let previo = -1;
      for (let done = 0; done <= scheduled; done++) {
        const actual = consistencyBonus(w(done, scheduled)).bonusCoins;
        expect(actual).toBeGreaterThanOrEqual(previo);
        previo = actual;
      }
    }
  });

  it('no da bonus a tareas muy esporádicas (menos de 3 días programados)', () => {
    // Una tarea de 1 día/semana llegaría a "constancia perfecta" haciéndola
    // una sola vez, cobrando lo mismo que 7/7 de una rutina diaria.
    expect(MIN_SCHEDULED_DAYS_FOR_BONUS).toBe(3);
    expect(consistencyBonus(w(1, 1)).bonusCoins).toBe(0);
    expect(consistencyBonus(w(2, 2)).bonusCoins).toBe(0);
    expect(consistencyBonus(w(3, 3)).bonusCoins).toBe(3);
  });

  it('devuelve el ratio y la etiqueta para que la UI explique el bonus', () => {
    // Barkley: la regla tiene que ser visible, no solo aplicarse en silencio.
    const resultado = consistencyBonus(w(7));
    expect(resultado.ratio).toBe(1);
    expect(resultado.tier?.label).toBeTruthy();
  });

  it('sin bonus, tier es null (no hay etiqueta que mostrar)', () => {
    expect(consistencyBonus(w(0)).tier).toBeNull();
  });

  it('acepta escalones personalizados por niño', () => {
    const tiers = [{ minRatio: 0.5, bonusCoins: 10, label: 'Personalizado' }];
    expect(consistencyBonus(w(7), tiers).bonusCoins).toBe(10);
  });

  it('con la lista de escalones vacía no paga bonus y no revienta', () => {
    expect(consistencyBonus(w(7), []).bonusCoins).toBe(0);
  });

  it('los escalones por defecto están ordenados y son crecientes', () => {
    // Un orden invertido haría que un ratio alto matchee un escalón bajo.
    for (let i = 1; i < DEFAULT_CONSISTENCY_TIERS.length; i++) {
      expect(DEFAULT_CONSISTENCY_TIERS[i].minRatio)
        .toBeGreaterThan(DEFAULT_CONSISTENCY_TIERS[i - 1].minRatio);
      expect(DEFAULT_CONSISTENCY_TIERS[i].bonusCoins)
        .toBeGreaterThan(DEFAULT_CONSISTENCY_TIERS[i - 1].bonusCoins);
    }
  });
});
