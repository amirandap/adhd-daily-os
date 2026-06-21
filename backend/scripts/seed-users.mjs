/**
 * Script para crear usuarios iniciales en la tabla `users`.
 * Uso: node scripts/seed-users.mjs
 *
 * Requiere que la migración 001_add_punishments_and_auth.sql ya se haya ejecutado.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'chichirutinas_db',
});

// ============================================================
// CONFIGURA TUS USUARIOS AQUÍ
// ============================================================
const USERS = [
  {
    child_id: 1,       // FK a children.id  (null para padres)
    name: 'Chichi',    // Nombre del niño
    role: 'child',
    pin: '1234',       // PIN de 4 dígitos
    avatar_emoji: '🦁',
  },
  {
    child_id: null,    // null → padre
    name: 'Papá',
    role: 'parent',
    pin: '9999',
    avatar_emoji: '👨',
  },
  // Agrega más usuarios según necesites:
  // { child_id: 2, name: 'Hermano', role: 'child', pin: '5678', avatar_emoji: '🐯' },
];
// ============================================================

const SALT_ROUNDS = 10;

async function seedUsers() {
  const conn = await pool.getConnection();
  try {
    for (const u of USERS) {
      const hash = await bcrypt.hash(String(u.pin), SALT_ROUNDS);
      await conn.execute(
        `INSERT INTO users (child_id, name, role, pin_hash, avatar_emoji)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE pin_hash = VALUES(pin_hash), avatar_emoji = VALUES(avatar_emoji)`,
        [u.child_id, u.name, u.role, hash, u.avatar_emoji]
      );
      console.log(`✅  ${u.role === 'parent' ? '👑' : '🌟'} ${u.name} (PIN: ${u.pin}) → creado/actualizado`);
    }
    console.log('\n🎉 Seed completado. Corre la app y ve a /login para probar.');
  } finally {
    conn.release();
    await pool.end();
  }
}

seedUsers().catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
