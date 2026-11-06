import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickVariant } from '../src/utils/abTest';
import { faqJsonLd, faqs } from '../src/components/landing/faqs';

function stubBrowser(search: string, initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  vi.stubGlobal('window', { location: { search }, localStorage });
  return store;
}

describe('pickVariant', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('usa la variante de la URL y la guarda', () => {
    const store = stubBrowser('?ab_headline=B');
    expect(pickVariant('headline')).toBe('B');
    expect(store.get('ab:headline')).toBe('B');
  });

  it('respeta la variante ya guardada si la URL no la fuerza', () => {
    stubBrowser('', { 'ab:cta': 'B' });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(pickVariant('cta')).toBe('B');
  });

  it('sortea 50/50 y persiste cuando no hay nada guardado', () => {
    const store = stubBrowser('');
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(pickVariant('cta')).toBe('B');
    expect(store.get('ab:cta')).toBe('B');
  });

  it('ignora valores inválidos en la URL', () => {
    stubBrowser('?ab_cta=Z');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(pickVariant('cta')).toBe('A');
  });

  it('no falla si localStorage está bloqueado', () => {
    vi.stubGlobal('window', {
      location: { search: '' },
      get localStorage(): Storage {
        throw new Error('blocked');
      },
    });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(pickVariant('cta')).toBe('A');
  });
});

describe('faqJsonLd', () => {
  it('genera un FAQPage con una pregunta por cada FAQ visible', () => {
    const ld = faqJsonLd() as { '@type': string; mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }> };
    expect(ld['@type']).toBe('FAQPage');
    expect(ld.mainEntity).toHaveLength(faqs.length);
    expect(ld.mainEntity[0].name).toBe(faqs[0].q);
    expect(ld.mainEntity[0].acceptedAnswer.text).toBe(faqs[0].a);
  });
});
