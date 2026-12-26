import { betterAuth } from 'better-auth';
import { organization } from 'better-auth/plugins';
import { describe, expect, it } from 'vitest';
import { createSqlitePool } from '../src/services/db/sqlitePool.js';

describe('better-auth sobre SQLite', () => {
  it('registra, inicia sesión y lee la sesión', async () => {
    const pool = createSqlitePool(':memory:');
    const auth = betterAuth({
      database: pool as never,
      emailAndPassword: { enabled: true },
      plugins: [organization()],
      secret: 'secreto-de-prueba-con-32-caracteres!!',
      baseURL: 'http://localhost:3999',
    });
    const body = { name: 'Ana', email: 'ana@example.com', password: 'clave-de-prueba-123' };

    await auth.api.signUpEmail({ body });
    const signIn = await auth.api.signInEmail({ body, asResponse: true });
    const cookie = signIn.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });

    expect(session?.user.email).toBe('ana@example.com');
    expect(session?.session.expiresAt).toBeInstanceOf(Date);
    await pool.end();
  });
});
