import { describe, it, expect } from 'vitest';
import { computeSpikeCost } from '../src/services/redeemSpike.js';

describe('computeSpikeCost', () => {
  it('multiplica por 1.5: 10 -> 15', () => {
    expect(computeSpikeCost(10, 10)).toBe(15);
  });

  it('capea en 3x base_cost: 15 -> 23 -> 30, nunca 33.75', () => {
    expect(computeSpikeCost(15, 10)).toBe(23);
    expect(computeSpikeCost(23, 10)).toBe(30);
    expect(computeSpikeCost(30, 10)).toBeNull();
  });

  it('el cap escala con base_cost: base 20 -> tope 60', () => {
    expect(computeSpikeCost(45, 20)).toBe(60);
  });

  it('sin cambio si base_cost es 0 o negativo', () => {
    expect(computeSpikeCost(0, 0)).toBeNull();
    expect(computeSpikeCost(10, -5)).toBeNull();
  });

  it('un costo por encima del cap baja al cap', () => {
    expect(computeSpikeCost(40, 10)).toBe(30);
  });
});
