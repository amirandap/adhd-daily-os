import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiKeyAuth } from '../src/middleware/auth.js';
import { logger } from '../src/utils/logger.js';

const app = express().use(apiKeyAuth).get('/x', (_req, res) => { res.send('ok'); });
const call = (key: string) => request(app).get('/x').set('X-API-Key', key);

describe('rotación de API_SECRET', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('acepta la clave nueva y, durante la transición, la anterior (dejando rastro)', async () => {
    vi.stubEnv('API_SECRET', 'clave-nueva');
    vi.stubEnv('API_SECRET_PREVIOUS', 'clave-anterior');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    expect((await call('clave-nueva')).status).toBe(200);
    expect(warn).not.toHaveBeenCalled();
    expect((await call('clave-anterior')).status).toBe(200);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('API_SECRET_PREVIOUS'), expect.anything());
    expect((await call('otra')).status).toBe(403);
  });

  it('sin API_SECRET_PREVIOUS la clave anterior se rechaza', async () => {
    vi.stubEnv('API_SECRET', 'clave-nueva');
    vi.stubEnv('API_SECRET_PREVIOUS', '');

    expect((await call('clave-anterior')).status).toBe(403);
  });
});
