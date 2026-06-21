/**
 * Seeds the better-auth database with defaults based on existing Chichi profile.
 * Creates:
 *   - Admin user (Alejandro Miranda)
 *   - "chichi" organization (the main family)
 *   - Links existing child_id=1 to the chichi organization
 *
 * Usage: node scripts/seed-better-auth.mjs
 * Run AFTER: migrations/002_better_auth.sql has been applied
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'chichirutinas_db',
  charset: 'utf8mb4',
});

function newId() {
  return crypto.randomUUID();
}

async function seed() {
  const conn = await pool.getConnection();
  try {
    // 1. Read existing children from DB
    const [children] = await conn.execute(`SELECT id, name FROM children WHERE active = TRUE ORDER BY id ASC`);
    console.log(`Found ${children.length} existing child(ren):`, children.map(c => `${c.id}: ${c.name}`));

    // 2. Create admin user
    const adminId = newId();
    const adminEmail = process.env.ADMIN_EMAIL || 'amp@example.com';
    const adminPassword = process.env.ADMIN_PASSWORD || '***REMOVED***';
    const adminPasswordHash = await bcrypt.hash(adminPassword, 10);

    await conn.execute(
      `INSERT INTO \`user\` (id, name, email, email_verified, role, created_at, updated_at)
       VALUES (?, 'Alejandro Miranda', ?, TRUE, 'admin', NOW(), NOW())
       ON DUPLICATE KEY UPDATE name = VALUES(name), role = 'admin'`,
      [adminId, adminEmail]
    );

    // Get the actual user id (in case it already existed from a previous seed)
    const [existingUsers] = await conn.execute(`SELECT id FROM \`user\` WHERE email = ?`, [adminEmail]);
    const actualUserId = existingUsers[0]?.id ?? adminId;

    // Create account record for email/password
    const accountId = newId();
    await conn.execute(
      `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
       VALUES (?, ?, 'credential', ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE password = VALUES(password)`,
      [accountId, adminEmail, actualUserId, adminPasswordHash]
    );
    console.log(`Admin user: ${adminEmail} (password: ${adminPassword})`);

    // 3. Create "chichi" organization (the main family)
    const orgId = newId();
    await conn.execute(
      `INSERT INTO organization (id, name, slug, created_at)
       VALUES (?, 'Familia Chichi', 'chichi', NOW())
       ON DUPLICATE KEY UPDATE id = id`,
      [orgId]
    );

    // Get the actual org id (in case it already existed)
    const [orgs] = await conn.execute(`SELECT id FROM organization WHERE slug = 'chichi'`);
    const actualOrgId = orgs[0].id;

    // Add admin as owner of the org
    const memberId = newId();
    await conn.execute(
      `INSERT INTO member (id, organization_id, user_id, role, created_at)
       VALUES (?, ?, ?, 'owner', NOW())
       ON DUPLICATE KEY UPDATE role = 'owner'`,
      [memberId, actualOrgId, actualUserId]
    );

    // 4. Link existing children to the chichi organization
    for (const child of children) {
      await conn.execute(
        `UPDATE children SET organization_id = ? WHERE id = ?`,
        [actualOrgId, child.id]
      );
      console.log(`Linked child "${child.name}" (id=${child.id}) to chichi organization`);
    }

    // 5. Set slug on first child
    if (children.length > 0) {
      await conn.execute(
        `UPDATE children SET slug = 'chichi' WHERE id = ?`,
        [children[0].id]
      );
    }

    console.log('\nSeed complete!');
    console.log(`   Family URL: /chichi`);
    console.log(`   Admin login: ${adminEmail} / ${adminPassword}`);
    console.log(`   Remember to run: backend/migrations/002_better_auth.sql first`);
  } finally {
    conn.release();
    await pool.end();
  }
}

seed().catch(err => {
  console.error('Seed error:', err.message);
  process.exit(1);
});
