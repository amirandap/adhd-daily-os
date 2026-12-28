import express from 'express';
import hpp from 'hpp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { express5Compat } from '../src/middleware/express5Compat.js';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(express5Compat);
  app.use(hpp());
  app.post('/echo', (req, res) => {
    res.json({ query: req.query, body: req.body });
  });
  return app;
}

describe('express5Compat', () => {
  it('permite que hpp deje un solo valor por parámetro repetido', async () => {
    const res = await request(buildApp()).post('/echo?a=1&a=2');

    expect(res.body.query).toEqual({ a: '2' });
  });

  it('deja req.body como objeto vacío cuando la petición no trae cuerpo', async () => {
    const res = await request(buildApp()).post('/echo');

    expect(res.body.body).toEqual({});
  });
});
