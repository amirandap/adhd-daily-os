import { describe, it, expect } from 'vitest';
import { pickSpanishVoice, joinSpeechParts } from '../src/utils/speech';
import { findPictogram, normalizePictogramKey } from '../src/utils/pictograms';

describe('pickSpanishVoice', () => {
  it('prefiere es-DO, luego es-MX, es-US, es-ES', () => {
    const v = (lang: string) => ({ lang, name: lang });
    expect(pickSpanishVoice([v('en-US'), v('es-ES'), v('es-MX')])?.lang).toBe('es-MX');
    expect(pickSpanishVoice([v('es-ES'), v('es-US'), v('es-DO')])?.lang).toBe('es-DO');
    expect(pickSpanishVoice([v('es-AR')])?.lang).toBe('es-AR');
    expect(pickSpanishVoice([v('es_MX')])?.lang).toBe('es_MX');
  });
  it('devuelve null sin voces en español', () => {
    expect(pickSpanishVoice([{ lang: 'en-US', name: 'x' }])).toBeNull();
    expect(pickSpanishVoice([])).toBeNull();
  });
  it('une partes no vacías', () => {
    expect(joinSpeechParts('Lavar dientes', null, ' Con pasta ')).toBe('Lavar dientes. Con pasta');
  });
});

describe('findPictogram', () => {
  const m = { 'Lavar Dientes': '/pictograms/dientes.png', '🪥': '/pictograms/x.svg', mal: 'https://cdn.example/x.png' };
  it('normaliza tildes y mayúsculas', () => {
    expect(normalizePictogramKey('  Cepillar  DÍENTES ')).toBe('cepillar dientes');
    expect(findPictogram(['lavar dientes'], m)).toBe('/pictograms/dientes.png');
  });
  it('rechaza URLs externas y manifiesto vacío', () => {
    expect(findPictogram(['mal'], m)).toBeNull();
    expect(findPictogram(['lavar dientes'], {})).toBeNull();
    expect(findPictogram(['a'])).toBeNull();
  });
});
