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

  it('4 de 7 paga el escalón intermedio', () => {
    expect(consistencyBonus(w(4)).bonusCoins).toBe(2);
  });

  it('EL ESCALÓN DE ENTRADA SON 2 DÍAS, alcanzable desde una línea base baja', () => {
    // Ajuste 2026-08-26 tras medir el uso real: con 0–1 completaciones por
    // tarea por semana, un umbral de 50 % (4 de 7) no se alcanzaba NUNCA y el
    // bonus quedaba inerte — un refuerzo que jamás dispara no moldea nada.
    // Barkley: el criterio inicial se pone EN la línea base y se sube desde
    // ahí, no donde uno querría que estuviera.
    expect(consistencyBonus(w(2)).bonusCoins).toBe(1);
  });

  it('1 solo día todavía no alcanza: 2 días es el piso', () => {
    expect(consistencyBonus(w(1)).bonusCoins).toBe(0);
  });

  it('el escalón de entrada NO depende de cuántos días toque la tarea', () => {
    // 2 días son 2 días, sea una rutina diaria o una tarea de 3 días/semana.
    expect(consistencyBonus(w(2, 7)).bonusCoins).toBeGreaterThan(0);
    expect(consistencyBonus(w(2, 3)).bonusCoins).toBeGreaterThan(0);
  });

  it('una semana perfecta paga el máximo aunque la tarea toque pocos días', () => {
    // Fútbol martes/jueves hecho las 2 veces vale tanto como una diaria 7/7:
    // medir sólo por ratio ya lo hacía, y el piso de días no debe romperlo.
    expect(consistencyBonus(w(3, 3)).bonusCoins).toBe(3);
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

  it('una tarea de 1 día por semana no cobra bonus', () => {
    // Llegaría a "constancia perfecta" haciéndola una sola vez. Quien impide
    // eso ahora es el piso de 2 días del escalón de entrada, así que
    // MIN_SCHEDULED pudo bajar de 3 a 2 sin reabrir el agujero.
    expect(MIN_SCHEDULED_DAYS_FOR_BONUS).toBe(2);
    expect(consistencyBonus(w(1, 1)).bonusCoins).toBe(0);
  });

  it('una tarea de 2 días por semana hecha completa SÍ cobra', () => {
    // Fútbol martes y jueves: 2 días de esfuerzo real, no una completación
    // trivial. Antes quedaba excluida por el piso de 3 días programados.
    expect(consistencyBonus(w(2, 2)).bonusCoins).toBeGreaterThan(0);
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

  it('los escalones por defecto son crecientes en exigencia y en pago', () => {
    for (let i = 1; i < DEFAULT_CONSISTENCY_TIERS.length; i++) {
      const previo = DEFAULT_CONSISTENCY_TIERS[i - 1];
      const actual = DEFAULT_CONSISTENCY_TIERS[i];
      // Ninguna de las dos condiciones puede aflojarse al subir de escalón.
      expect(actual.minRatio).toBeGreaterThanOrEqual(previo.minRatio);
      expect(actual.minDays ?? 0).toBeGreaterThanOrEqual(previo.minDays ?? 0);
      expect(actual.bonusCoins).toBeGreaterThan(previo.bonusCoins);
    }
  });

  it('MONOTONÍA también en el eje de días programados', () => {
    // Con el mismo número de días hechos, que la tarea esté programada más
    // veces baja el ratio — pero nunca debe subir el bonus.
    for (let hechos = 0; hechos <= 3; hechos++) {
      let previo = Infinity;
      for (let prog = Math.max(hechos, 1); prog <= 7; prog++) {
        const actual = consistencyBonus(w(hechos, prog)).bonusCoins;
        expect(actual).toBeLessThanOrEqual(previo);
        previo = actual;
      }
    }
  });
});
