import { describe, expect, it } from 'vitest';
import { planAgendaLayout, gapKey } from '../src/utils/agendaSegments';

const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const shape = (layout: ReturnType<typeof planAgendaLayout>) => layout.pieces.map(piece => `${piece.type}:${piece.from}-${piece.to}`);

describe('planAgendaLayout', () => {
  it('un día sin actividades se muestra completo', () => {
    expect(shape(planAgendaLayout([]))).toEqual([`segment:${h(5)}-${h(23)}`]);
  });

  it('colapsa las horas vacías de antes, entre y después de las actividades', () => {
    const layout = planAgendaLayout([{ start: h(6, 45), end: h(8, 30) }, { start: h(15, 30), end: h(17, 45) }]);

    expect(shape(layout)).toEqual([
      `gap:${h(5)}-${h(6, 15)}`,
      `segment:${h(6, 15)}-${h(9)}`,
      `gap:${h(9)}-${h(15)}`,
      `segment:${h(15)}-${h(18, 15)}`,
      `gap:${h(18, 15)}-${h(23)}`,
    ]);
  });

  it('no colapsa huecos cortos: dos actividades cercanas forman un solo tramo', () => {
    const layout = planAgendaLayout([{ start: h(9), end: h(10) }, { start: h(11), end: h(12) }]);

    expect(layout.pieces.filter(piece => piece.type === 'segment')).toHaveLength(1);
  });

  it('un hueco expandido se une a los tramos vecinos y se puede volver a ocultar', () => {
    const busy = [{ start: h(7), end: h(8) }, { start: h(16), end: h(17) }];
    const collapsed = planAgendaLayout(busy);
    const middle = collapsed.pieces.find(piece => piece.type === 'gap' && piece.from === h(8, 30));
    expect(middle).toBeDefined();

    const expanded = planAgendaLayout(busy, { expanded: new Set([gapKey(h(8, 30), h(15, 30))]) });

    expect(expanded.pieces.some(piece => piece.type === 'gap' && piece.from === h(8, 30))).toBe(false);
    expect(expanded.expandedGaps.map(gap => gap.key)).toEqual([gapKey(h(8, 30), h(15, 30))]);
  });

  it('alinea los límites a la cuadrícula y recorta al día', () => {
    const layout = planAgendaLayout([{ start: h(5, 10), end: h(5, 40) }]);
    const [first] = layout.pieces;

    expect(first).toEqual({ type: 'segment', from: h(5), to: h(6, 15) });
  });
});
