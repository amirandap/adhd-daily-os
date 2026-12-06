/**
 * Tests de `src/config/queryClient.ts`: las mutaciones NO se reintentan (canjear,
 * completar y la ruleta no son idempotentes) y el reintento de queries respeta
 * los 4xx. No hay DOM en este repo (sin jsdom/@testing-library), por eso se
 * ejercita el QueryClient directamente, sin montar componentes.
 */
import { describe, it, expect, vi } from 'vitest';
import { queryClient } from '../src/config/queryClient';
import { ApiError } from '../src/services/apiFetch';
import { mutationErrorToast } from '../src/services/mutationErrorToast.service';

const apiError = (status: number) => new ApiError('x', { status });

describe('queryClient defaults', () => {
  it('mutations: retry 0 por defecto', () => {
    expect(queryClient.getDefaultOptions().mutations?.retry).toBe(0);
  });

  it('una mutación que falla se ejecuta UNA sola vez (sin reintentos, ni con 500 ni con error de red)', async () => {
    for (const error of [apiError(500), new TypeError('Failed to fetch')]) {
      const mutationFn = vi.fn().mockRejectedValue(error);
      const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn });
      await expect(mutation.execute(undefined)).rejects.toBe(error);
      expect(mutationFn).toHaveBeenCalledTimes(1);
    }
  });

  it('el error de una mutación llega al toast global, salvo meta.silent', async () => {
    const seen: string[] = [];
    const off = mutationErrorToast.subscribe(m => seen.push(m));
    try {
      const loud = queryClient.getMutationCache().build(queryClient, { mutationFn: async () => { throw new Error('boom'); } });
      await loud.execute(undefined).catch(() => undefined);
      const quiet = queryClient.getMutationCache().build(queryClient, {
        mutationFn: async () => { throw new Error('callado'); }, meta: { silent: true },
      });
      await quiet.execute(undefined).catch(() => undefined);
    } finally {
      off();
    }
    expect(seen).toEqual(['boom']);
  });

  describe('queries: retry', () => {
    const retry = queryClient.getDefaultOptions().queries!.retry as (n: number, e: unknown) => boolean;

    it('no reintenta 4xx (incluido 401/404/409)', () => {
      for (const status of [400, 401, 403, 404, 409]) expect(retry(0, apiError(status))).toBe(false);
    });

    it('sí reintenta 408 y 429, y 5xx, hasta 2 veces', () => {
      for (const status of [408, 429, 500, 503]) {
        expect(retry(0, apiError(status))).toBe(true);
        expect(retry(1, apiError(status))).toBe(true);
        expect(retry(2, apiError(status))).toBe(false);
      }
    });

    it('errores de red (no ApiError) se reintentan hasta 2 veces', () => {
      expect(retry(1, new TypeError('Failed to fetch'))).toBe(true);
      expect(retry(2, new TypeError('Failed to fetch'))).toBe(false);
    });
  });
});
