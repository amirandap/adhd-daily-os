import { describe, expect, it } from 'vitest';
import ICAL from 'ical.js';
import { buildRoutineIcs, cancelledRoutineBlocks, resolveRoutine, routineTime } from '../src/services/routineSchedule';
import type { RoutineSchedule, RoutineBlock } from '../src/types/routine';
import type { ChichiCalendarEvent } from '../src/types/icsCalendar';

const task: RoutineBlock = { id: 'brush', kind: 'task', title: 'Cepilla tus dientes', taskId: 'teeth', daysOfWeek: [1,2,3,4,5,6,7], startTime: '08:00', endTime: '09:00' };
const shop: RoutineBlock = { id: 'shop', kind: 'shop', title: 'Mi tienda', categoryIds: ['games'], daysOfWeek: [1,2,3,4,5,6,7], startTime: '08:00', endTime: '10:00' };
const schedule: RoutineSchedule = { enabled: true, name: 'Mi día', timeZone: 'America/Santo_Domingo', revision: 4, blocks: [task, shop] };
const event: ChichiCalendarEvent = { id: 'school-1', name: 'Escuela', date: '2026-10-17', startTime: '11:00', endTime: '12:00', category: 'otro', originalEventId: 'school' };

describe('calendar-linked steps and cancellations', () => {
  const NOW = new Date('2026-10-17T12:30:00Z'); // sábado 08:30 en Santo Domingo
  const link = (extra = {}) => ({ uid: 'school', title: 'Escuela', anchor: 'start' as const, offsetMinutes: 0, ...extra });
  const linkedPlan = (extra = {}) => ({ ...schedule, blocks: [{ ...task, calendarLink: link(extra) }] });

  it('encuentra el evento por título cuando Google cambió el UID al partir la serie', () => {
    const split = { ...event, originalEventId: 'uid-nuevo-de-la-serie', name: ' ESCUELA ' };
    const [step] = resolveRoutine(linkedPlan(), [split], NOW, [], []);
    expect(step.calendarMissing).toBe(false);
    expect(step.start.toISOString()).toBe('2026-10-17T15:00:00.000Z'); // 11:00 locales, no el respaldo
  });
  it('ignora diferencias de acentos y mayúsculas en el título', () => {
    const accented = { ...event, originalEventId: 'otro', name: 'Revisión médica' };
    const plan = linkedPlan({ uid: 'x', title: 'revision medica' });
    expect(resolveRoutine(plan, [accented], NOW, [], [])[0].calendarMissing).toBe(false);
  });
  it('omite el paso si el evento se canceló (onMissing=skip) y el calendario cargó', () => {
    const plan = linkedPlan({ onMissing: 'skip' });
    expect(resolveRoutine(plan, [], NOW, [], [], true)).toEqual([]);
    expect(cancelledRoutineBlocks(plan, [], NOW, true).map(b => b.id)).toEqual(['brush']);
  });
  it('NO omite nada si el calendario no cargó: un calendario caído no borra pasos', () => {
    const plan = linkedPlan({ onMissing: 'skip' });
    expect(resolveRoutine(plan, [], NOW, [], [], false)).toHaveLength(1);
    expect(cancelledRoutineBlocks(plan, [], NOW, false)).toEqual([]);
  });
  it('con onMissing por defecto mantiene el paso en su horario de respaldo', () => {
    const [step] = resolveRoutine(linkedPlan(), [], NOW, [], [], true);
    expect(step.calendarMissing).toBe(true);
    expect(step.start.toISOString()).toBe('2026-10-17T12:00:00.000Z');
  });
  it('un evento de otro día cuenta como cancelado hoy', () => {
    const tomorrow = { ...event, date: '2026-10-18' };
    expect(resolveRoutine(linkedPlan({ onMissing: 'skip' }), [tomorrow], NOW, [], [], true)).toEqual([]);
  });
  it('un evento presente mantiene el paso aunque tenga onMissing=skip', () => {
    expect(resolveRoutine(linkedPlan({ onMissing: 'skip' }), [event], NOW, [], [], true)).toHaveLength(1);
  });
});

describe('linear routine resolution', () => {
  it('requires the preceding task before exposing an overlapping shop', () => {
    const now = new Date('2026-10-17T12:30:00Z');
    expect(resolveRoutine(schedule, [], now, [], []).map(item => item.status)).toEqual(['current', 'upcoming']);
    expect(resolveRoutine(schedule, [], now, ['teeth'], []).map(item => item.status)).toEqual(['completed', 'current']);
    expect(resolveRoutine(schedule, [], now, ['teeth'], ['shop']).map(item => item.status)).toEqual(['completed', 'completed']);
  });
  it('releases expired steps, and keeps a future first step waiting', () => {
    expect(resolveRoutine(schedule, [], new Date('2026-10-17T13:30:00Z'), [], []).map(item => item.status)).toEqual(['expired', 'current']);
    expect(resolveRoutine(schedule, [], new Date('2026-10-17T11:30:00Z'), [], []).map(item => item.status)).toEqual(['waiting', 'upcoming']);
  });
  it('applies calendar UID anchors and retains saved duration and explicit order', () => {
    const linked = { ...schedule, blocks: [{ ...task, calendarLink: { uid: 'school', title: 'Escuela', anchor: 'end' as const, offsetMinutes: 30 } }, shop] };
    const result = resolveRoutine(linked, [event], new Date('2026-10-17T16:45:00Z'), [], []);
    expect(result[0].start.toISOString()).toBe('2026-10-17T16:30:00.000Z');
    expect(result[0].end.toISOString()).toBe('2026-10-17T17:30:00.000Z');
    expect(result[0].status).toBe('current');
    expect(result[0].calendarMissing).toBe(false);
    expect(result[1].status).toBe('expired');
  });
  it('uses fallback when a linked event is absent or all-day', () => {
    const linked = { ...schedule, blocks: [{ ...task, calendarLink: { uid: 'school', title: 'Escuela', anchor: 'start' as const, offsetMinutes: 0 } }] };
    const result = resolveRoutine(linked, [], new Date('2026-10-17T12:30:00Z'), [], [])[0];
    expect(result.calendarMissing).toBe(true);
    expect(result.status).toBe('current');
    expect(result.start.toISOString()).toBe('2026-10-17T12:00:00.000Z');
  });
  it('uses the schedule day instead of the browser UTC day', () => {
    const friday = { ...schedule, blocks: [{ ...task, daysOfWeek: [5], startTime: '20:00', endTime: '23:59' }] };
    expect(resolveRoutine(friday, [], new Date('2026-10-17T02:00:00Z'), [], [])[0].status).toBe('current');
    expect(resolveRoutine(friday, [], new Date('2026-10-17T06:00:00Z'), [], [])).toHaveLength(0);
  });
  it('resolves DST folds, gaps and time zones with fractional offsets', () => {
    expect(routineTime('2026-03-08', '03:30', 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z');
    expect(routineTime('2026-11-01', '01:30', 'America/New_York').toISOString()).toBe('2026-11-01T05:30:00.000Z');
    expect(routineTime('2026-03-08', '02:30', 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z');
    expect(routineTime('2026-10-17', '08:00', 'Asia/Kathmandu').toISOString()).toBe('2026-10-17T02:15:00.000Z');
  });
});

describe('iCalendar export', () => {
  it('produces a parseable four-week snapshot with stable UIDs, escaped text and revision', () => {
    const custom = { ...schedule, blocks: [{ ...task, title: 'Lee, juega; sonríe 😊 '.repeat(12) }] };
    const content = buildRoutineIcs(custom, [], new Date('2026-10-17T12:00:00Z'));
    expect(content.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    const component = new ICAL.Component(ICAL.parse(content));
    const events = component.getAllSubcomponents('vevent');
    expect(events).toHaveLength(28);
    expect(events[0].getFirstPropertyValue('uid')).toBe('routine-brush-2026-10-17@chichirutinas');
    expect(events[0].getFirstPropertyValue('summary')).toBe(custom.blocks[0].title);
    expect(events[0].getFirstPropertyValue('sequence')).toBe(4);
    expect(new ICAL.Event(events[0]).startDate.toJSDate().toISOString()).toBe('2026-10-17T12:00:00.000Z');
  });
});

describe('bloques de incentivos', () => {
  const incentive: RoutineBlock = { id: 'inc', kind: 'incentive', title: 'Antes de dormir', categoryIds: ['antes-de-dormir'], daysOfWeek: [1,2,3,4,5,6,7], startTime: '20:00', endTime: '20:45' };
  const plan: RoutineSchedule = { ...schedule, blocks: [task, incentive, shop] };
  const NOW = new Date('2026-10-17T12:30:00Z');

  it('no son pasos de la rutina lineal', () => {
    expect(resolveRoutine(plan, [], NOW, [], []).map(step => step.block.id)).toEqual(['brush', 'shop']);
  });

  it('no se exportan al calendario', () => {
    expect(buildRoutineIcs(plan, [], NOW)).not.toContain('Antes de dormir');
  });
});
