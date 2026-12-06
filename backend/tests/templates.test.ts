import { describe, expect, it } from 'vitest';
import { nameKey, sanitizeText, templateSchema, MAX_TASKS } from '../src/services/templates.js';

const validTask = { name: 'Lavar dientes', emoji: '🪥', coins: 5 };

describe('templateSchema', () => {
  it('aplica defaults y normaliza', () => {
    const out = templateSchema.parse({
      version: 1,
      tasks: [{ ...validTask, startTime: '07:30', endTime: '08:00', daysOfWeek: '1,2,3' }],
    });
    expect(out.rewards).toEqual([]);
    expect(out.tasks[0]).toMatchObject({ startTime: '07:30:00', endTime: '08:00:00', description: null, isShared: false });
  });

  it('sanea texto: quita control y < >', () => {
    expect(sanitizeText('  <b>Hola</b>\u0000\n  mundo ')).toBe('b Hola /b mundo');
    const out = templateSchema.parse({ version: 1, tasks: [{ ...validTask, name: '<script>x</script>' }] });
    expect(out.tasks[0].name).not.toMatch(/[<>]/);
  });

  it('sanitizeText elimina \u0000, \u001f y \u007f', () => {
    expect(sanitizeText('a\u0000b')).toBe('a b');
    expect(sanitizeText('a\u001fb')).toBe('a b');
    expect(sanitizeText('a\u007fb')).toBe('a b');
  });

  it('rechaza versión, tipos y rangos inválidos', () => {
    expect(templateSchema.safeParse({ version: 2 }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, coins: 0 }] }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, coins: 'x' }] }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, daysOfWeek: '8' }] }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, name: '   ' }] }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, name: 'x'.repeat(400) }] }).success).toBe(false);
  });

  it('hora de inicio y fin van juntas y en orden', () => {
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, startTime: '07:00' }] }).success).toBe(false);
    expect(templateSchema.safeParse({ version: 1, tasks: [{ ...validTask, startTime: '08:00', endTime: '07:00' }] }).success).toBe(false);
  });

  it('límite de elementos', () => {
    const tasks = Array.from({ length: MAX_TASKS + 1 }, (_, i) => ({ ...validTask, name: `t${i}` }));
    expect(templateSchema.safeParse({ version: 1, tasks }).success).toBe(false);
  });

  it('ignora campos desconocidos (ids, child_id, saldos) en vez de propagarlos', () => {
    const out = templateSchema.parse({
      version: 1, child_id: 9, balance: 500,
      tasks: [{ ...validTask, id: 'abc', child_id: 9 }],
    }) as Record<string, unknown>;
    expect(out).not.toHaveProperty('child_id');
    expect(out).not.toHaveProperty('balance');
    expect(out.tasks as object[]).toEqual([expect.not.objectContaining({ id: 'abc' })]);
  });
});

describe('nameKey', () => {
  it('compara sin acentos ni mayúsculas', () => {
    expect(nameKey(' Música ')).toBe(nameKey('musica'));
  });
});
