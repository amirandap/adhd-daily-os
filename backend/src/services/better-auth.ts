import { betterAuth, type Auth } from 'better-auth';
import { organization } from 'better-auth/plugins/organization';
import { admin } from 'better-auth/plugins/admin';
import mysql from 'mysql2/promise';

// Dedicated connection pool for better-auth (separate from app pool to avoid contention)
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'chichirutinas_db',
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 5,
});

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
  secret: process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET || 'chichirutinas-dev-secret',
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3001',
});

export type Session = typeof auth.$Infer.Session;
