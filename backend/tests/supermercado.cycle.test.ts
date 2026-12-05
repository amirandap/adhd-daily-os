import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/services/mysql.js', () => ({ pool: { execute: vi.fn(), getConnection: vi.fn() } }));

import { transitionCycleStage } from '../src/services/supermercado.service.js';

describe('transitionCycleStage', () => {
  it('devuelve false si otra request ya movió el ciclo (affectedRows = 0)', async () => {
    const conn = { execute: vi.fn().mockResolvedValue([{ affectedRows: 0 }]) };
    expect(await transitionCycleStage(conn, 'org', 1, ['RECEIVING'], 'CLOSED')).toBe(false);
    const sql = conn.execute.mock.calls[0][0] as string;
    expect(sql).toContain('stage_id IN');
  });

  it('devuelve true cuando la transición condicional aplica', async () => {
    const conn = { execute: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) };
    expect(await transitionCycleStage(conn, 'org', 1, ['DRAFT'], 'PENDING_ORDER', 'last_reminder_at = NULL')).toBe(true);
    expect(conn.execute.mock.calls[0][1]).toEqual(['PENDING_ORDER', 'org', 1, 'org', 'DRAFT', 'org']);
  });
});
