/**
 * Integración REAL (MariaDB): canjes concurrentes.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; la base debe ser local y terminar en `_test`; el globalSetup
 * la recrea). Sin la variable, estos tests se saltan. NO corren en el CI normal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addLedger, addReward, balance, buildApp, closePool, count, CHILD, hasDb, pool, resetData } from './helpers.js';
import { withChildTransaction } from '../../src/services/childBalance.js';

describe.skipIf(!hasDb)('canje concurrente contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(resetData);

  const redeem = (id: string) => request(app).post(`/api/rewards/${id}/redeem`).send({});

  it('10 canjes simultáneos con saldo para 3: el cooldown deja pasar exactamente 1, saldo nunca negativo', async () => {
    await addReward('helado', 10);
    await addLedger(30);
    const results = await Promise.all(Array.from({ length: 10 }, () => redeem('helado')));
    const statuses = results.map(r => r.status);
    expect(statuses.filter(s => s === 200)).toHaveLength(1);
    expect(statuses.filter(s => s === 429)).toHaveLength(9);
    expect(await balance()).toBe(20);
    expect(await count(`SELECT 1 FROM activity_log WHERE reward_id='helado' AND action='redeem'`)).toBe(1);
  });

  it('SIN cola en memoria ni cooldown: solo `children FOR UPDATE` protege el saldo (10 transacciones directas)', async () => {
    await addLedger(30);
    const debit = (n: number) => withChildTransaction(CHILD, async conn => {
      const [rows] = await conn.execute('SELECT COALESCE(SUM(coins_change),0) AS b FROM activity_log WHERE child_id=?', [CHILD]);
      const bal = Number((rows as Array<{ b: number }>)[0].b);
      if (bal < 10) return false;
      await new Promise(r => setTimeout(r, 15)); // ensancha la ventana de la carrera
      await conn.execute(
        `INSERT INTO activity_log (child_id, type, action, coins_change) VALUES (?, 'reward', 'redeem', -10)`, [CHILD]
      );
      return n >= 0;
    });
    const out = await Promise.all(Array.from({ length: 10 }, (_, i) => debit(i)));
    expect(out.filter(Boolean)).toHaveLength(3);
    expect(await balance()).toBe(0);
  });

  // En SQLite las transacciones van una a una: sin `FOR UPDATE` tampoco hay carrera.
  it.skipIf(process.env.DB_CLIENT === 'sqlite')('CONTROL: la misma carrera SIN `FOR UPDATE` los 10 creen tener saldo (el test anterior discrimina)', async () => {
    await addLedger(30);
    // Barrera: nadie escribe hasta que los 10 hayan leído. Con una espera fija, las
    // conexiones que aún se estaban abriendo leían después del primer commit.
    let pending = 10;
    let approved = 0;
    let open!: () => void;
    const allRead = new Promise<void>(resolve => { open = resolve; });
    const unsafeDebit = async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.execute('SELECT COALESCE(SUM(coins_change),0) AS b FROM activity_log WHERE child_id=?', [CHILD]);
        if (--pending === 0) open();
        await allRead;
        if (Number((rows as Array<{ b: number }>)[0].b) < 10) { await conn.rollback(); return false; }
        approved += 1;
        await conn.execute(`INSERT INTO activity_log (child_id, type, action, coins_change) VALUES (?, 'reward', 'redeem', -10)`, [CHILD]);
        await conn.commit();
        return true;
      } finally { conn.release(); }
    };
    const out = await Promise.allSettled(Array.from({ length: 10 }, unsafeDebit));
    expect(approved).toBe(10); // la comprobación en la app no protege nada
    // Qué pasa al escribir depende del motor: hasta MariaDB 11.5 se cobran los 10;
    // desde 11.6 (`innodb_snapshot_isolation`) aborta las escrituras en conflicto.
    const rejected = out.flatMap(r => (r.status === 'rejected' ? [String(r.reason)] : []));
    expect(rejected.filter(reason => !reason.includes('Record has changed'))).toEqual([]);
    expect(await balance()).toBe(30 - 10 * (10 - rejected.length));
  });

  it('límite diario 1: 10 canjes simultáneos del mismo premio, solo 1 pasa', async () => {
    await addReward('cine', 5, { daily: 1 });
    await addLedger(100);
    const results = await Promise.all(Array.from({ length: 10 }, () => redeem('cine')));
    expect(results.filter(r => r.status === 200)).toHaveLength(1);
    expect(await balance()).toBe(95);
  });
});
