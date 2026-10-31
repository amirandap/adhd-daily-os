import { betterAuth, type Auth } from 'better-auth';
import { organization } from 'better-auth/plugins/organization';
import { admin } from 'better-auth/plugins/admin';
import { pool } from './mysql.js';

// Reutiliza el pool singleton de la app: un segundo pool duplicaba conexiones
// contra una BD remota que limita conexiones nuevas por IP.

// No insecure fallback: a guessable secret lets anyone forge a session/org token.
const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET;
if (!BETTER_AUTH_SECRET) {
  throw new Error('BETTER_AUTH_SECRET (or JWT_SECRET) env var is not configured.');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const auth: Auth<any> = betterAuth({
  // mysql2 pool has `getConnection`, so better-auth detects it as MySQL automatically
  database: pool,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  plugins: [
    organization({
      allowUserToCreateOrganization: true,
    }),
    admin(),
  ],
  trustedOrigins: (process.env.ALLOWED_ORIGINS?.split(',') || [
    'http://localhost:4010',
    'http://localhost:4011',
  ]),
  secret: BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3001',
});

export type Session = typeof auth.$Infer.Session;
