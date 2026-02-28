/**
 * services/units.ts
 * Normalización y conversión de unidades de medida para productos de supermercado.
 *
 * Unidades base para almacenamiento en DB:
 *   - Masa   → gramos (g)
 *   - Volumen → mililitros (ml)
 *
 * Uso:
 *   import { normalizeUnit, toBaseValue, getMeasure } from './units.js';
 *
 *   const normalized = normalizeUnit('GR');          // → 'g'
 *   const base = toBaseValue(425, 'GR');             // → { value: 425, unit: 'g' }
 *   const base2 = toBaseValue(0.5, 'GL');            // → { value: 1892.706, unit: 'ml' }
 *   const base3 = toBaseValue(64, 'OZ');             // → { value: 1814.369, unit: 'g' }
 */

import convert from 'convert-units';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type MassUnit = 'mcg' | 'mg' | 'g' | 'kg' | 'oz' | 'lb' | 'mt' | 't';
export type VolumeUnit = 'mm3' | 'cm3' | 'ml' | 'cl' | 'dl' | 'l' | 'kl' | 'tsp' | 'Tbs' | 'fl-oz' | 'cup' | 'pnt' | 'qt' | 'gal';
export type CountUnit = 'unidad';  // Para items contables sin medida física
export type SupportedUnit = MassUnit | VolumeUnit | CountUnit;
export type Measure = 'mass' | 'volume' | 'count';

export interface BaseValue {
  value: number;          // valor en unidad base (g o ml)
  unit: 'g' | 'ml';      // unidad base canónica
  measure: Measure;       // tipo de medida
}

// ─── Mapa de alias ────────────────────────────────────────────────────────────
// Mapea strings crudos del PDF → clave oficial de convert-units

const ALIAS: Record<string, SupportedUnit> = {
  // Masa
  'gr':      'g',
  'grs':     'g',
  'gramo':   'g',
  'gramos':  'g',
  'g':       'g',
  'kg':      'kg',
  'kilo':    'kg',
  'kilos':   'kg',
  'kilogram':'kg',
  'oz':      'oz',
  'onza':    'oz',
  'onzas':   'oz',
  'lb':      'lb',
  'lbs':     'lb',
  'lib':     'lb',
  'libra':   'lb',
  'libras':  'lb',

  // Volumen
  'ml':      'ml',
  'mls':     'ml',
  'mililitro': 'ml',
  'cc':      'ml',   // 1 cc = 1 ml
  'l':       'l',
  'lt':      'l',
  'lts':     'l',
  'litro':   'l',
  'litros':  'l',
  'litre':   'l',
  'dl':      'dl',
  'cl':      'cl',
  'gl':      'gal',
  'gal':     'gal',
  'galon':   'gal',
  'galones': 'gal',
  'fl-oz':   'fl-oz',
  'floz':    'fl-oz',
  'cup':     'cup',
  'taza':    'cup',
  'tsp':     'tsp',
  'tbsp':    'Tbs',
  'tbs':     'Tbs',
  'qt':      'qt',
  'pnt':     'pnt',
  'pint':    'pnt',

  // Conteo (no conversión)
  'unidad':  'unidad',
  'unidades':'unidad',
  'uni':     'unidad',
  'und':     'unidad',
  'unit':    'unidad',
  'pza':     'unidad',
  'pieza':   'unidad',
  'piezas':  'unidad',
};

// Unidades que son de masa (para determinar medida)
const MASS_UNITS = new Set<string>(['mcg', 'mg', 'g', 'kg', 'oz', 'lb', 'mt', 't']);

// Unidades de conteo (no convertibles)
const COUNT_UNITS = new Set<string>(['unidad']);

// ─── Funciones públicas ───────────────────────────────────────────────────────

/**
 * Normaliza un string de unidad cruda al identificador de convert-units.
 * Retorna null si no se reconoce.
 *
 * @example
 *   normalizeUnit('GR')   → 'g'
 *   normalizeUnit('LT')   → 'l'
 *   normalizeUnit('GL')   → 'gal'
 *   normalizeUnit('UNI')  → 'unidad'
 *   normalizeUnit('xyz')  → null
 */
export function normalizeUnit(raw: string | null | undefined): SupportedUnit | null {
  if (!raw) return null;
  const key = raw.toLowerCase().trim();
  return ALIAS[key] ?? null;
}

/**
 * Determina si una unidad normalizada es de masa, volumen o conteo.
 * Retorna null si la unidad no está soportada.
 */
export function getMeasure(normalizedUnit: SupportedUnit | string): Measure | null {
  if (COUNT_UNITS.has(normalizedUnit)) return 'count';
  if (MASS_UNITS.has(normalizedUnit)) return 'mass';
  // Si está en alguno de los alias de volumen, es volume
  try {
    // Solo intentar convertir si no es de conteo
    if (COUNT_UNITS.has(normalizedUnit)) return null;
    // Intentar convertir asumiendo que es volumen (nos vale para detectar si la unidad existe)
    convert(1).from(normalizedUnit as VolumeUnit).to('ml');
    return 'volume';
  } catch {
    return null;
  }
}

/**
 * Convierte un valor con su unidad cruda a la unidad base canónica para DB:
 *   - Masa   → gramos (g)
 *   - Volumen → mililitros (ml)
 *   - Conteo → null (no hay conversión para unidades discretas)
 *
 * Retorna null si la unidad no se reconoce, es de conteo, o la conversión falla.
 *
 * @example
 *   toBaseValue(425, 'GR')     → { value: 425, unit: 'g', measure: 'mass' }
 *   toBaseValue(64, 'OZ')      → { value: 1814.369, unit: 'g', measure: 'mass' }
 *   toBaseValue(0.5, 'GL')     → { value: 1892.706, unit: 'ml', measure: 'volume' }
 *   toBaseValue(1, 'LT')       → { value: 1000, unit: 'ml', measure: 'volume' }
 *   toBaseValue(500, 'ML')     → { value: 500, unit: 'ml', measure: 'volume' }
 *   toBaseValue(4, 'unidad')   → null (conteo discreto, no hay base value)
 */
export function toBaseValue(size: number, rawUnit: string | null | undefined): BaseValue | null {
  const normalized = normalizeUnit(rawUnit);
  if (!normalized) return null;

  try {
    const measure = getMeasure(normalized);
    if (!measure) return null;
    
    // Unidades de conteo no tienen conversión a base
    if (measure === 'count') return null;

    if (measure === 'mass') {
      const valueInGrams = convert(size).from(normalized as MassUnit).to('g');
      return { value: +valueInGrams.toFixed(4), unit: 'g', measure: 'mass' };
    } else {
      const valueInMl = convert(size).from(normalized as VolumeUnit).to('ml');
      return { value: +valueInMl.toFixed(4), unit: 'ml', measure: 'volume' };
    }
  } catch {
    return null;
  }
}

/**
 * Formatea un valor base para display amigable.
 * Auto-selecciona la mejor unidad para mostrar.
 *
 * @example
 *   formatBaseValue(1814.369, 'g')   → "1.814 kg"
 *   formatBaseValue(425, 'g')        → "425 g"
 *   formatBaseValue(1892.706, 'ml')  → "1.893 l"
 *   formatBaseValue(500, 'ml')       → "500 ml"
 */
export function formatBaseValue(value: number, baseUnit: 'g' | 'ml'): string {
  try {
    const best = convert(value).from(baseUnit).toBest();
    const rounded = +best.val.toFixed(3);
    return `${rounded} ${best.unit}`;
  } catch {
    return `${value} ${baseUnit}`;
  }
}

/**
 * Retorna todas las unidades soportadas de masa y volumen.
 * Útil para validación en API endpoints.
 */
export function getSupportedUnits(): { mass: MassUnit[]; volume: VolumeUnit[] } {
  return {
    mass:   ['mcg', 'mg', 'g', 'kg', 'oz', 'lb', 'mt', 't'],
    volume: ['mm3', 'cm3', 'ml', 'cl', 'dl', 'l', 'kl', 'tsp', 'Tbs', 'fl-oz', 'cup', 'pnt', 'qt', 'gal'],
  };
}
