/**
 * Onboarding de una familia nueva sin SQL a mano: crear al niño/a dentro de la
 * organización del padre/madre, sembrar categorías base, etapas de supermercado
 * y (opcional) una plantilla de rutina, y gestionar los PIN de los perfiles.
 *
 * Todo está acotado por `organizationId` (viene de la sesión better-auth vía
 * requireParentOrg, nunca del body) y todo lo que llega por id se verifica
 * contra esa organización antes de tocarlo.
 */
import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { pool } from './database.js';
import {
  STARTER_CATEGORIES,
  STARTER_TASK_TYPE_KEY,
  STARTER_TEMPLATES,
  SUPERMERCADO_STAGES,
  type StarterTemplateId,
} from '../data/starterTemplates.js';

export const MAX_CHILDREN_PER_ORG = 5;
export const DEFAULT_PARENT_PROFILE_NAME = 'Padre/Madre';

export class OnboardingError extends Error {
  constructor(
    readonly status: number,
    readonly code: 'CHILD_NOT_FOUND' | 'CHILD_LIMIT_REACHED' | 'PIN_CONFLICT' | 'FAMILY_NOT_FOUND',
    message: string,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'OnboardingError';
  }
}

export interface OnboardingStatus {
  hasChild: boolean;
  hasKidPin: boolean;
  hasParentPin: boolean;
  hasTasks: boolean;
  hasRewards: boolean;
  /** Falta algo imprescindible para usar la app: niño/a y los dos PIN. */
  complete: boolean;
  /** Primer niño/a activo de la familia (para ir a su vista al terminar). */
  childId: number | null;
  childName: string | null;
  childEmoji: string | null;
}

export async function getOnboardingStatus(organizationId: string): Promise<OnboardingStatus> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM children WHERE organization_id = ? AND active = 1) AS children_count,
       (SELECT COUNT(*) FROM users u JOIN children c ON c.id = u.child_id
         WHERE u.organization_id = ? AND c.organization_id = ? AND c.active = 1
           AND u.role = 'child' AND u.active = 1 AND u.pin_hash IS NOT NULL AND u.pin_hash <> '') AS kid_pins,
       (SELECT COUNT(*) FROM users WHERE organization_id = ? AND role = 'parent' AND active = 1
           AND pin_hash IS NOT NULL AND pin_hash <> '') AS parent_pins,
       (SELECT COUNT(*) FROM tasks t JOIN children c ON c.id = t.child_id
         WHERE c.organization_id = ? AND c.active = 1) AS tasks_count,
       (SELECT COUNT(*) FROM rewards r JOIN children c ON c.id = r.child_id
         WHERE c.organization_id = ? AND c.active = 1) AS rewards_count`,
    [organizationId, organizationId, organizationId, organizationId, organizationId, organizationId]
  );
  const r = rows[0] ?? {};
  const [first] = await pool.execute<RowDataPacket[]>(
    `SELECT id, name, avatar_emoji FROM children WHERE organization_id = ? AND active = 1 ORDER BY id ASC LIMIT 1`,
    [organizationId]
  );
  const hasChild = Number(r.children_count) > 0;
  const hasKidPin = Number(r.kid_pins) > 0;
  const hasParentPin = Number(r.parent_pins) > 0;
  return {
    hasChild,
    hasKidPin,
    hasParentPin,
    hasTasks: Number(r.tasks_count) > 0,
    hasRewards: Number(r.rewards_count) > 0,
    complete: hasChild && hasKidPin && hasParentPin,
    childId: first[0] ? Number(first[0].id) : null,
    childName: first[0]?.name ?? null,
    childEmoji: first[0]?.avatar_emoji ?? null,
  };
}

function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return s || 'nino';
}

/**
 * categories es una tabla global (sin organización). Para no duplicar nombres
 * ni tocar las categorías de otra familia: se reutiliza una categoría con el
 * mismo (type, name); si no existe se inserta con el id propuesto (IGNORE).
 * Devuelve key -> id real.
 */
async function ensureCategories(conn: PoolConnection): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const c of STARTER_CATEGORIES) {
    const [existing] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM categories WHERE type = ? AND name = ? ORDER BY order_index ASC LIMIT 1`,
      [c.type, c.name]
    );
    if (existing[0]) {
      map[c.key] = existing[0].id;
      continue;
    }
    await conn.execute(
      `INSERT IGNORE INTO categories (id, name, emoji, type, applicable_to, order_index) VALUES (?, ?, ?, ?, ?, ?)`,
      [c.id, c.name, c.emoji, c.type, c.applicableTo, c.orderIndex]
    );
    map[c.key] = c.id;
  }
  return map;
}

async function ensureSupermercadoStages(conn: PoolConnection, organizationId: string): Promise<void> {
  for (const s of SUPERMERCADO_STAGES) {
    await conn.execute(
      `INSERT IGNORE INTO supermercado_stages (organization_id, name, display_name, active) VALUES (?, ?, ?, 1)`,
      [organizationId, s.name, s.displayName]
    );
  }
}

async function seedTemplate(
  conn: PoolConnection,
  childId: number,
  templateId: StarterTemplateId,
  cats: Record<string, string>
): Promise<{ tasks: number; rewards: number }> {
  const tpl = STARTER_TEMPLATES[templateId];
  let order = 0;
  for (const t of tpl.tasks) {
    order += 1;
    await conn.execute(
      `INSERT IGNORE INTO tasks
         (id, child_id, name, description, skill_id, task_type_id, display_order, time_slot_id,
          coins, base_coins, emoji, start_time, end_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `c${childId}-${t.slug}`, childId, t.name, t.description ?? null,
        cats[t.skill] ?? null, cats[STARTER_TASK_TYPE_KEY] ?? null, order, cats[t.slot] ?? null,
        t.coins, t.coins, t.emoji, t.window?.[0] ?? null, t.window?.[1] ?? null,
      ]
    );
  }
  for (const r of tpl.rewards) {
    await conn.execute(
      `INSERT IGNORE INTO rewards (id, child_id, name, reward_type_id, cost, base_cost, emoji, daily_redeem_limit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [`c${childId}-${r.slug}`, childId, r.name, cats[r.type] ?? null, r.cost, r.cost, r.emoji, r.dailyRedeemLimit ?? null]
    );
  }
  return { tasks: tpl.tasks.length, rewards: tpl.rewards.length };
}

export interface CreatedChild {
  id: number;
  name: string;
  avatarEmoji: string;
  template: StarterTemplateId;
  seeded: { tasks: number; rewards: number };
}

export async function createChild(
  organizationId: string,
  input: { name: string; avatarEmoji: string; template: StarterTemplateId }
): Promise<CreatedChild> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Serializa creaciones concurrentes de la misma familia para que el tope
    // de niños no se sobrepase con dos peticiones simultáneas.
    const [orgRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM \`organization\` WHERE id = ? FOR UPDATE`,
      [organizationId]
    );
    if (orgRows.length === 0) {
      throw new OnboardingError(404, 'FAMILY_NOT_FOUND', 'No encontramos tu familia.');
    }

    const [countRows] = await conn.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM children WHERE organization_id = ? AND active = 1`,
      [organizationId]
    );
    if (Number(countRows[0].n) >= MAX_CHILDREN_PER_ORG) {
      throw new OnboardingError(
        409, 'CHILD_LIMIT_REACHED',
        `Una familia puede tener hasta ${MAX_CHILDREN_PER_ORG} niños o niñas.`,
        { max: MAX_CHILDREN_PER_ORG }
      );
    }

    const [ins] = await conn.execute<ResultSetHeader>(
      `INSERT INTO children (name, nickname, avatar_emoji, active, organization_id, slug) VALUES (?, ?, ?, 1, ?, ?)`,
      [input.name, input.name, input.avatarEmoji, organizationId, slugify(input.name)]
    );
    const childId = ins.insertId;

    // Valores seguros por defecto: sin ajuste automático de precios hasta que el padre lo active.
    await conn.execute(`INSERT IGNORE INTO task_settings (child_id) VALUES (?)`, [childId]);
    await conn.execute(
      `INSERT IGNORE INTO dynamic_pricing_config (child_id, enabled, rewards_enabled, tasks_enabled) VALUES (?, 0, 0, 0)`,
      [childId]
    );

    const cats = await ensureCategories(conn);
    await ensureSupermercadoStages(conn, organizationId);
    const seeded = await seedTemplate(conn, childId, input.template, cats);

    await conn.commit();
    return { id: childId, name: input.name, avatarEmoji: input.avatarEmoji, template: input.template, seeded };
  } catch (err) {
    await conn.rollback().catch(() => { /* conexión perdida */ });
    throw err;
  } finally {
    conn.release();
  }
}

/** ¿Alguno de los hashes coincide con este PIN? (≤ unos pocos perfiles por familia.) */
async function pinMatchesAny(pin: string, hashes: Array<string | null>): Promise<boolean> {
  for (const h of hashes) {
    if (typeof h === 'string' && h.length > 0 && await bcrypt.compare(pin, h)) return true;
  }
  return false;
}

export interface ProfileResult {
  userId: number;
  role: 'child' | 'parent';
  created: boolean;
  revokedSessions: number;
}

/**
 * Crea o rota el PIN del perfil. `childId` debe pertenecer a la organización
 * (siempre se verifica, también para el perfil de padre/madre, que es un perfil
 * de la familia con child_id NULL). Un PIN de niño/a no puede coincidir con un
 * PIN de padre/madre de la misma familia (y viceversa): si no, el niño/a
 * podría autorizar cambios con su propio PIN en la tablet.
 */
export async function setProfilePin(
  organizationId: string,
  childId: number,
  input: { role: 'child' | 'parent'; pin: string; name?: string }
): Promise<ProfileResult> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [childRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, name, avatar_emoji FROM children WHERE id = ? AND organization_id = ? AND active = 1 FOR UPDATE`,
      [childId, organizationId]
    );
    const child = childRows[0];
    if (!child) throw new OnboardingError(404, 'CHILD_NOT_FOUND', 'Niño o niña no encontrado en tu familia.');

    // Perfil existente (clave: niño -> child_id; padre/madre -> nombre dentro de la familia).
    const profileName = input.role === 'child' ? child.name : (input.name ?? DEFAULT_PARENT_PROFILE_NAME);
    const [existingRows] = input.role === 'child'
      ? await conn.execute<RowDataPacket[]>(
          `SELECT id FROM users WHERE child_id = ? AND role = 'child' AND organization_id = ? LIMIT 1 FOR UPDATE`,
          [childId, organizationId]
        )
      : await conn.execute<RowDataPacket[]>(
          `SELECT id FROM users WHERE child_id IS NULL AND role = 'parent' AND organization_id = ? AND name = ? LIMIT 1 FOR UPDATE`,
          [organizationId, profileName]
        );
    const existingId: number | null = existingRows[0]?.id ?? null;

    const otherRole = input.role === 'child' ? 'parent' : 'child';
    const [otherRows] = await conn.execute<RowDataPacket[]>(
      `SELECT pin_hash FROM users WHERE organization_id = ? AND role = ? AND active = 1 AND pin_hash IS NOT NULL`,
      [organizationId, otherRole]
    );
    if (await pinMatchesAny(input.pin, otherRows.map(r => r.pin_hash))) {
      throw new OnboardingError(
        409, 'PIN_CONFLICT',
        'Ese PIN ya lo usa otro perfil de tu familia. Elige uno diferente.'
      );
    }

    const pinHash = await bcrypt.hash(input.pin, 10);
    let userId: number;
    let revoked = 0;
    if (existingId !== null) {
      userId = existingId;
      await conn.execute(`UPDATE users SET pin_hash = ?, active = 1, updated_at = NOW() WHERE id = ?`, [pinHash, userId]);
      const [rev] = await conn.execute<ResultSetHeader>(
        `UPDATE child_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`,
        [userId]
      );
      revoked = rev.affectedRows ?? 0;
    } else {
      const [ins] = await conn.execute<ResultSetHeader>(
        `INSERT INTO users (child_id, organization_id, name, role, pin_hash, avatar_emoji) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          input.role === 'child' ? childId : null,
          organizationId,
          profileName,
          input.role,
          pinHash,
          input.role === 'child' ? (child.avatar_emoji || '🙂') : '👪',
        ]
      );
      userId = ins.insertId;
    }

    await conn.commit();
    return { userId, role: input.role, created: existingId === null, revokedSessions: revoked };
  } catch (err) {
    await conn.rollback().catch(() => { /* conexión perdida */ });
    throw err;
  } finally {
    conn.release();
  }
}
