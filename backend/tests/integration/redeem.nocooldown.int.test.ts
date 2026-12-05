/**
 * Integración REAL (MariaDB): canjes concurrentes con el cooldown de 5 min APAGADO
 * (COOLDOWN_MS = 0, tanto el mapa en memoria como el fallback en BD), para que
 * solo trabajen el lock `children FOR UPDATE`, el saldo y los límites.
 *
 * Correr:  INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' npm run test:integration
 * (desde backend/; base local terminada en `_test`). Sin la variable se saltan.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { addLedger, addReward, balance, buildApp, closePool, count, hasDb, resetData } from './helpers.js';

vi.mock('../../src/routes/rewards-shared.js', async importOriginal => ({
  ...(await importOriginal<typeof import('../../src/routes/rewards-shared.js')>()),
  COOLDOWN_MS: 0,
}));

describe.skipIf(!hasDb)('canje concurrente sin cooldown contra MariaDB real', () => {
  let app: Express;
  beforeAll(async () => { app = await buildApp(); });
  afterAll(async () => { await closePool(); });
  beforeEach(resetData);

  const redeem = (id: string) => request(app).post(`/api/rewards/${id}/redeem`).send({});
  const burst = (id: string, n = 10) => Promise.all(Array.from({ length: n }, () => redeem(id)));

  it('saldo para 3, 10 canjes: exactamente 3 pasan, el resto 400, saldo 0', async () => {
    await addReward('helado', 10);
    await addLedger(30);
    const res = await burst('helado');
    expect(res.filter(r => r.status === 200)).toHaveLength(3);
    expect(res.filter(r => r.status === 400)).toHaveLength(7);
    expect(await balance()).toBe(0);
    expect(await count(`SELECT 1 FROM activity_log WHERE reward_id='helado' AND action='redeem'`)).toBe(3);
  });

  it('saldo 25 y costo 10: 2 canjes, sobran 5, nunca negativo', async () => {
    await addReward('helado', 10);
    await addLedger(25);
    const res = await burst('helado');
    expect(res.filter(r => r.status === 200)).toHaveLength(2);
    expect(await balance()).toBe(5);
  });

  it('límite diario 2 con saldo de sobra: exactamente 2 pasan', async () => {
    await addReward('cine', 5, { daily: 2 });
    await addLedger(100);
    const res = await burst('cine');
    expect(res.filter(r => r.status === 200)).toHaveLength(2);
    expect(res.filter(r => r.status === 429)).toHaveLength(8);
    expect(await balance()).toBe(90);
  });

  it('límite global 4: exactamente 4 pasan', async () => {
    await addReward('cine', 5, { global: 4 });
    await addLedger(100);
    const res = await burst('cine');
    expect(res.filter(r => r.status === 200)).toHaveLength(4);
    expect(await balance()).toBe(80);
  });

  it('dos premios distintos compitiendo por el mismo saldo: nunca negativo', async () => {
    await addReward('a', 10);
    await addReward('b', 10);
    await addLedger(30);
    const res = await Promise.all([...Array(6)].flatMap(() => [redeem('a'), redeem('b')]));
    expect(res.filter(r => r.status === 200)).toHaveLength(3);
    expect(await balance()).toBe(0);
  });

  it('no filtra entre niños: el saldo de otro niño no sirve ni se toca', async () => {
    await addReward('helado', 10);
    await addLedger(1000, { childId: 3 });
    await addLedger(10);
    const res = await burst('helado');
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect(await balance(3)).toBe(1000);
  });
});
