import { describe, expect, it } from 'vitest';
import { absentLinkedTasks, parseCalendarDay } from '../src/services/taskApplicability.js';

const master = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:conexus-2026',
  'DTSTART:20261102T073000', 'DTEND:20261102T133000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  'EXDATE:20261109T073000',
  'SUMMARY:Conexus', 'END:VEVENT', 'END:VCALENDAR'
].join('\r\n');
const blocks = [
  { kind: 'task', taskId: 'quitarse-uniforme', daysOfWeek: [1,2,3,4,5],
    calendarLink: { uid: 'conexus-2026', title: 'Conexus', onMissing: 'skip' as const } },
  { kind: 'task', taskId: 'cepillarse', daysOfWeek: [1,2,3,4,5] }
];
describe('central calendar task applicability', () => {
  it('keeps the linked task on a class day', () => {
    const occurrences = parseCalendarDay(master, '2026-11-10');
    expect(occurrences.some(event => event.uid === 'conexus-2026')).toBe(true);
    expect(absentLinkedTasks(blocks, occurrences, 2).size).toBe(0);
  });
  it('omits only linked tasks on an EXDATE school holiday', () => {
    const occurrences = parseCalendarDay(master, '2026-11-09');
    expect(occurrences).toEqual([]);
    expect([...absentLinkedTasks(blocks, occurrences, 1)]).toEqual(['quitarse-uniforme']);
  });
  it('handles a new UID for a split recurring series by exact normalized title', () => {
    const occurrences = [{ uid: 'new-uid', title: ' CÓNEXUS ', date: '2026-11-10' }];
    expect(absentLinkedTasks(blocks, occurrences, 2).size).toBe(0);
  });
  it('never skips unlinked tasks or tasks outside the configured day', () => {
    expect(absentLinkedTasks(blocks, [], 7).size).toBe(0);
  });
});
