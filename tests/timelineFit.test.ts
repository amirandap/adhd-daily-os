import { describe, expect, it } from 'vitest';
import {
  centeredScrollTop,
  computeFitScale,
  MAX_FIT_SCALE,
  MIN_FIT_SCALE,
  parseTimelineEmbedParams,
  pickScrollGroup,
} from '../src/utils/timelineFit';

const q = (search: string) => new URLSearchParams(search);

describe('parseTimelineEmbedParams', () => {
  it('sin params no activa nada y deja el padding de siempre', () => {
    expect(parseTimelineEmbedParams(q(''), true)).toEqual({ rows: null, fit: null, sidePadding: 16 });
    expect(parseTimelineEmbedParams(q(''), false)).toEqual({ rows: null, fit: null, sidePadding: 16 });
  });

  it('lee rows, fit y pad en modo embed', () => {
    expect(parseTimelineEmbedParams(q('rows=3&fit=height&pad=0'), true)).toEqual({ rows: 3, fit: 'height', sidePadding: 0 });
  });

  it('rows inválido (no entero, 0, fuera de rango, vacío) se ignora', () => {
    for (const bad of ['rows=0', 'rows=2.5', 'rows=abc', 'rows=', 'rows=99', 'rows=-1']) {
      expect(parseTimelineEmbedParams(q(bad), true).rows).toBeNull();
    }
  });

  it('fit height/contain necesitan rows; width funciona solo', () => {
    expect(parseTimelineEmbedParams(q('fit=height'), true).fit).toBeNull();
    expect(parseTimelineEmbedParams(q('fit=contain'), true).fit).toBeNull();
    expect(parseTimelineEmbedParams(q('fit=width'), true).fit).toBe('width');
    expect(parseTimelineEmbedParams(q('rows=3&fit=contain'), true).fit).toBe('contain');
  });

  it('fit desconocido se ignora', () => {
    expect(parseTimelineEmbedParams(q('rows=3&fit=cover'), true).fit).toBeNull();
  });

  it('fit y pad solo aplican al embed; rows aplica también a /timeline', () => {
    expect(parseTimelineEmbedParams(q('rows=3&fit=width&pad=0'), false)).toEqual({ rows: 3, fit: null, sidePadding: 16 });
  });

  it('pad se redondea, se limita y descarta valores inválidos', () => {
    expect(parseTimelineEmbedParams(q('pad=8.4'), true).sidePadding).toBe(8);
    expect(parseTimelineEmbedParams(q('pad=500'), true).sidePadding).toBe(48);
    expect(parseTimelineEmbedParams(q('pad=-4'), true).sidePadding).toBe(16);
    expect(parseTimelineEmbedParams(q('pad='), true).sidePadding).toBe(16);
    expect(parseTimelineEmbedParams(q('pad=x'), true).sidePadding).toBe(16);
  });
});

describe('pickScrollGroup', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('sin rows: el par clásico [anterior, próxima]', () => {
    expect(pickScrollGroup(ids, 2, null)).toEqual(['b', 'c']);
  });

  it('sin rows y sin anterior: solo la próxima', () => {
    expect(pickScrollGroup(ids, 0, null)).toEqual(['a']);
  });

  it('rows=2 es el par [anterior, próxima]', () => {
    expect(pickScrollGroup(ids, 3, 2)).toEqual(['c', 'd']);
  });

  it('rows=3 centra [anterior, próxima, siguiente]', () => {
    expect(pickScrollGroup(ids, 2, 3)).toEqual(['b', 'c', 'd']);
  });

  it('rows=3 en el primer destino corre la ventana en vez de achicarla', () => {
    expect(pickScrollGroup(ids, 0, 3)).toEqual(['a', 'b', 'c']);
  });

  it('rows=3 en el último destino conserva 3 filas', () => {
    expect(pickScrollGroup(ids, 4, 3)).toEqual(['c', 'd', 'e']);
  });

  it('rows mayor que la lista devuelve la lista entera', () => {
    expect(pickScrollGroup(['a', 'b'], 1, 5)).toEqual(['a', 'b']);
  });

  it('rows=1 es solo el destino', () => {
    expect(pickScrollGroup(ids, 3, 1)).toEqual(['d']);
  });

  it('destino fuera de rango o lista vacía no devuelve nada', () => {
    expect(pickScrollGroup(ids, -1, 3)).toEqual([]);
    expect(pickScrollGroup(ids, 9, 3)).toEqual([]);
    expect(pickScrollGroup([], 0, 3)).toEqual([]);
  });
});

describe('computeFitScale', () => {
  const base = { frameWidth: 468, frameHeight: 772, laneWidth: 400, barHeight: 80, rowsHeight: 564 };

  it('width: el carril llena el ancho', () => {
    expect(computeFitScale({ ...base, fit: 'width' })).toBe(1.17);
  });

  it('height: barra + filas llenan el alto', () => {
    expect(computeFitScale({ ...base, fit: 'height' })).toBeCloseTo(772 / 644, 3);
  });

  it('contain: el menor de los dos', () => {
    const wide = { ...base, frameWidth: 900 }; // ancho sobra → manda el alto
    expect(computeFitScale({ ...wide, fit: 'contain' })).toBeCloseTo(772 / 644, 3);
    const tall = { ...base, frameHeight: 2000 }; // alto sobra → manda el ancho
    expect(computeFitScale({ ...tall, fit: 'contain' })).toBe(1.17);
  });

  it('con el alto y las filas calculados, las filas + barra caben exactamente en el alto', () => {
    const scale = computeFitScale({ ...base, fit: 'height' });
    expect((base.barHeight + base.rowsHeight) * scale).toBeCloseTo(base.frameHeight, 0);
  });

  it('sin filas medidas, height/contain caen al ancho', () => {
    expect(computeFitScale({ ...base, rowsHeight: 0, fit: 'height' })).toBe(1.17);
    expect(computeFitScale({ ...base, rowsHeight: 0, fit: 'contain' })).toBe(1.17);
  });

  it('medidas inválidas devuelven 1', () => {
    expect(computeFitScale({ ...base, frameWidth: 0, fit: 'width' })).toBe(1);
    expect(computeFitScale({ ...base, frameHeight: NaN, fit: 'height' })).toBe(1);
    expect(computeFitScale({ ...base, laneWidth: 0, fit: 'width' })).toBe(1);
  });

  it('limita la escala a [MIN, MAX]', () => {
    expect(computeFitScale({ ...base, frameWidth: 20_000, fit: 'width' })).toBe(MAX_FIT_SCALE);
    expect(computeFitScale({ ...base, frameWidth: 10, fit: 'width' })).toBe(MIN_FIT_SCALE);
  });
});

describe('centeredScrollTop', () => {
  it('centra el grupo en el área de scroll', () => {
    // grupo de 564px que empieza en y=300, área de 692px → margen de 64 a cada lado
    expect(centeredScrollTop(300, 864, 692)).toBe(236);
  });

  it('con el área igual al grupo, el scroll deja el grupo pegado arriba', () => {
    expect(centeredScrollTop(300, 864, 564)).toBe(300);
  });

  it('nunca es negativo (grupo cerca del inicio de la lista)', () => {
    expect(centeredScrollTop(16, 580, 692)).toBe(0);
  });
});
