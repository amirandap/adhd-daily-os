import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

describe('servidor de pruebas de supertest', () => {
  it('escucha en 127.0.0.1, la misma dirección a la que se conecta', async () => {
    const app = express();
    app.get('/', (req, res) => {
      res.send((req.socket as unknown as { server: { address(): { address: string } } }).server.address().address);
    });

    const res = await request(app).get('/');

    expect(res.text).toBe('127.0.0.1');
  });
});
