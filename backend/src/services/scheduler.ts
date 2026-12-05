/**
 * Supermercado Reminder Scheduler
 *
 * All timing, message templates, WhatsApp recipients and phone tags are now
 * loaded at runtime from the `supermercado_stages` database table. No rebuild
 * is required when changing configuration — just update the row and the next
 * scheduler tick will pick it up.
 *
 * Reminder rules (defaults stored in DB):
 *  ALL states    → Only between operating_hours_start – operating_hours_end (Santo Domingo)
 *  DRAFT         → Daily at 8:45 AM, then every remind_frequency_minutes
 *  PENDING_ORDER → grace_minutes, then remind every remind_frequency_minutes
 *  RECEIVING     → grace_minutes from window-open, then every remind_frequency_minutes
 *
 * Grace for RECEIVING is measured from the later of:
 *   a) status_changed_at, OR
 *   b) today's send-window open time (prevents firing when order placed before 8 AM)
 *
 * Messages rotate between remind_message / alt1 / alt2 / alt3 variants.
 * Each message includes [R-HHMM] for traceability.
 *
 * Template variables: {tag} {mins} {link} {items} {count} {id}
 *
 * Uses node-cron. Registered once at server startup via startSupermercadoScheduler().
 */

import cron from 'node-cron';
import { pool } from './mysql.js';
import { sendWaliMessage } from './waliChat.js';

import { logger } from '../utils/logger.js';
import { TZ } from '../utils/tz.js';
// ─────────────────────────────────────────────────────────────
// Per-organization toggle — starts DISABLED for a new org (`organization`.
// `whatsapp_enabled` default FALSE). Stored in the DB, not in memory, so
// one organization's on/off switch can never affect another's — unlike the
// old process-wide in-memory flag this replaced.
// ─────────────────────────────────────────────────────────────
export async function getWhatsappEnabledForOrg(organizationId: string): Promise<boolean> {
  const [rows] = await pool.execute(
    `SELECT whatsapp_enabled FROM \`organization\` WHERE id = ?`,
    [organizationId]
  );
  const row = (rows as Array<{ whatsapp_enabled: number }>)[0];
  return !!row?.whatsapp_enabled;
}

export async function setWhatsappEnabledForOrg(organizationId: string, val: boolean): Promise<void> {
  await pool.execute(
    `UPDATE \`organization\` SET whatsapp_enabled = ? WHERE id = ?`,
    [val, organizationId]
  );
  logger.warn(`[Scheduler] WhatsApp notifications ${val ? 'ENABLED ✅' : 'DISABLED 🔕'} for org ${organizationId}.`);
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface Stage {
  id: number;
  name: string;
  whatsapp_group_id: string;
  phone_tag: string;
  grace_minutes: number;
  remind_frequency_minutes: number;
  announce_message: string | null;
  remind_message: string;
  remind_message_alt1: string | null;
  remind_message_alt2: string | null;
  remind_message_alt3: string | null;
  operating_hours_start: number;
  operating_hours_end: number;
  active: number;
}

interface ActiveCycle {
  id: number;
  organization_id: string;
  status: string;
  status_changed_at: string | null;
  last_reminder_at: string | null;
  snoozed_until: string | null;
}

// ─────────────────────────────────────────────────────────────
// Constant
// ─────────────────────────────────────────────────────────────

const SUPERMERCADO_LINK = 'www.example.com/chichi/supermercado';

// ─────────────────────────────────────────────────────────────
// Stage loader (reads from DB every tick — stays fresh without restart)
// ─────────────────────────────────────────────────────────────

async function getStage(name: string, organizationId: string): Promise<Stage | null> {
  const [rows] = await pool.execute(
    `SELECT * FROM supermercado_stages WHERE name = ? AND organization_id = ? AND active = 1 LIMIT 1`,
    [name, organizationId]
  );
  const list = rows as Stage[];
  return list.length > 0 ? list[0] : null;
}

// ─────────────────────────────────────────────────────────────
// Template engine
// ─────────────────────────────────────────────────────────────

interface TemplateVars {
  tag?: string;
  mins?: number;
  link?: string;
  items?: string;
  count?: number;
  id?: string;
}

function applyTemplate(template: string, vars: TemplateVars): string {
  let result = template;
  if (vars.tag   !== undefined) result = result.replace(/\{tag\}/g,   vars.tag);
  if (vars.mins  !== undefined) result = result.replace(/\{mins\}/g,  String(vars.mins));
  if (vars.link  !== undefined) result = result.replace(/\{link\}/g,  vars.link);
  if (vars.count !== undefined) result = result.replace(/\{count\}/g, String(vars.count));
  if (vars.id    !== undefined) result = result.replace(/\{id\}/g,    vars.id);
  if (vars.items !== undefined) {
    if (vars.items === '') {
      result = result.replace(/\n\n\{items\}/g, '').replace(/\{items\}/g, '');
    } else {
      result = result.replace(/\{items\}/g, vars.items);
    }
  }
  return result;
}

/** Pick reminder variant by rotating through available non-null alternatives */
function pickVariant(stage: Stage, variantIndex: number): string {
  const variants = [
    stage.remind_message,
    stage.remind_message_alt1,
    stage.remind_message_alt2,
    stage.remind_message_alt3,
  ].filter((v): v is string => v !== null && v !== '');
  return variants[variantIndex % variants.length];
}

/** Identifier suffix like [R-0830] stamped on every reminder */
function makeReminderId(): string {
  const t = new Date().toLocaleString('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `[R-${t.replace(':', '')}]`;
}

/** Format tag from E.164 phone to @number (e.g. "+15555550101" → "@15555550101") */
function phoneToTag(phoneTag: string): string {
  return '@' + phoneTag.replace(/^\+/, '');
}

// ─────────────────────────────────────────────────────────────
// Time window helpers
// ─────────────────────────────────────────────────────────────

/** Returns true if current Santo Domingo time is within the stage's send window */
function isWithinSendWindow(hourStart: number, hourEnd: number): boolean {
  const hourStr = new Date().toLocaleString('en-US', {
    timeZone: TZ,
    hour: 'numeric',
    hour12: false,
  });
  const hour = parseInt(hourStr, 10);
  return hour >= hourStart && hour < hourEnd;
}

/** Returns today's window-open time as a Date (e.g. today at 8:00 AM Santo Domingo) */
function todayWindowOpen(hourStart: number): Date {
  const now   = new Date();
  const sdStr = now.toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
  return new Date(`${sdStr}T${String(hourStart).padStart(2, '0')}:00:00-04:00`);
}

function minutesAgo(dt: Date): number {
  return Math.floor((Date.now() - dt.getTime()) / 60_000);
}

// ─────────────────────────────────────────────────────────────
// DB helpers
// ─────────────────────────────────────────────────────────────

/**
 * Orgs with a currently-open cycle. The scheduler ticks for every org
 * independently — reminders/messages must never cross organization_id, or
 * one household's WhatsApp group gets another household's shopping list.
 */
async function getActiveOrganizationIds(): Promise<string[]> {
  const [rows] = await pool.execute(
    `SELECT DISTINCT c.organization_id AS organizationId
     FROM supermercado_cycles c
     JOIN supermercado_stages st ON c.stage_id = st.id
     JOIN \`organization\` o ON o.id = c.organization_id
     WHERE st.name NOT IN ('CLOSED') AND c.organization_id IS NOT NULL
       AND o.whatsapp_enabled = 1`
  );
  return (rows as Array<{ organizationId: string }>).map(r => r.organizationId);
}

async function getActiveCycle(organizationId: string): Promise<ActiveCycle | null> {
  const [rows] = await pool.execute(
    `SELECT c.id, c.organization_id, st.name AS status, c.status_changed_at, c.last_reminder_at, c.snoozed_until
     FROM supermercado_cycles c
     JOIN supermercado_stages st ON c.stage_id = st.id
     WHERE st.name NOT IN ('CLOSED') AND c.organization_id = ?
     ORDER BY c.id DESC LIMIT 1`,
    [organizationId]
  );
  const list = rows as ActiveCycle[];
  return list.length > 0 ? list[0] : null;
}

/**
 * Claim atómico del recordatorio: estampa last_reminder_at solo si pasó al menos
 * `minIntervalSec` desde el último. Devuelve true si este llamador ganó el claim
 * (y por tanto debe enviar). Evita doble envío entre los jobs de 08:45 y cada-5-min.
 */
async function claimReminder(cycleId: number, minIntervalSec: number): Promise<boolean> {
  const [res] = await pool.execute(
    `UPDATE supermercado_cycles SET last_reminder_at = UTC_TIMESTAMP()
     WHERE id = ? AND (last_reminder_at IS NULL OR last_reminder_at < UTC_TIMESTAMP() - INTERVAL ? SECOND)`,
    [cycleId, Math.max(1, Math.floor(minIntervalSec))]
  );
  return ((res as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

async function fetchDraftItemNames(cycleId: number): Promise<string[]> {
  const [rows] = await pool.execute(
    `SELECT p.name
     FROM supermercado_cycle_items ci
     JOIN supermercado_products p ON ci.product_id = p.id
     WHERE ci.cycle_id = ? AND ci.to_buy = 1
     ORDER BY p.name`,
    [cycleId]
  );
  return (rows as Array<{ name: string }>).map(r => r.name);
}

function buildPayload(recipient: string, message: string) {
  return recipient.includes('@g.us')
    ? { group: recipient, message }
    : { phone: recipient, message };
}

// ─────────────────────────────────────────────────────────────
// Core reminder logic (runs every 5 min)
// ─────────────────────────────────────────────────────────────

/**
 * Runs the reminder check for every organization with an open cycle,
 * independently — one org's grace/interval timing or missing stage config
 * must never block or leak into another org's check.
 */
async function runReminderCheck(): Promise<void> {
  // getActiveOrganizationIds already filters to orgs with whatsapp_enabled = 1
  const organizationIds = await getActiveOrganizationIds();
  for (const organizationId of organizationIds) {
    await runReminderCheckForOrg(organizationId);
  }
}

async function runReminderCheckForOrg(organizationId: string): Promise<void> {
  try {
    const cycle = await getActiveCycle(organizationId);
    if (!cycle) return;

    const { id, status, status_changed_at, last_reminder_at, snoozed_until } = cycle;
    if (!['DRAFT', 'PENDING_ORDER', 'RECEIVING'].includes(status)) return;

    // Skip reminders while snoozed
    if (snoozed_until && new Date(snoozed_until + 'Z') > new Date()) {
      logger.info(`[Scheduler] Cycle ${id} (org ${organizationId}) snoozed until ${snoozed_until} UTC — skipping.`);
      return;
    }

    // Load stage config from DB (fresh every tick)
    const stage = await getStage(status, organizationId);
    if (!stage) {
      logger.warn(`[Scheduler] No active stage config found for status: ${status} (org ${organizationId})`);
      return;
    }

    // Respect the stage's operating hours in Santo Domingo timezone
    if (!isWithinSendWindow(stage.operating_hours_start, stage.operating_hours_end)) return;

    const changedAt    = status_changed_at ? new Date(status_changed_at) : new Date();
    const lastRemindAt = last_reminder_at  ? new Date(last_reminder_at)  : null;
    const nowSec       = Date.now() / 1000;

    // Grace period is measured from the later of changedAt or today's window open.
    // Prevents RECEIVING from firing immediately when the order was placed before 8 AM.
    const windowOpen    = todayWindowOpen(stage.operating_hours_start);
    const effectiveFrom = changedAt > windowOpen ? changedAt : windowOpen;
    const elapsed       = nowSec - effectiveFrom.getTime() / 1000; // seconds

    const sinceReminder = lastRemindAt
      ? nowSec - lastRemindAt.getTime() / 1000
      : Infinity;

    const graceSec    = stage.grace_minutes    * 60;
    const intervalSec = stage.remind_frequency_minutes * 60;

    if (elapsed    < graceSec)    return; // still within grace period
    if (sinceReminder < intervalSec) return; // too soon since last reminder

    // Rotate variant index
    const remindersSent = lastRemindAt
      ? Math.floor((lastRemindAt.getTime() / 1000 - changedAt.getTime() / 1000) / intervalSec) + 1
      : 0;

    // Build items block (DRAFT only)
    let itemsBlock = '';
    if (status === 'DRAFT') {
      const names = await fetchDraftItemNames(id);
      if (names.length > 0) {
        itemsBlock = `📋 *Artículos a pedir (${names.length}):*\n` + names.map(n => `• ${n}`).join('\n');
      }
    }

    const remindId = makeReminderId();
    const template = pickVariant(stage, remindersSent);
    const message  = applyTemplate(template, {
      tag:   phoneToTag(stage.phone_tag),
      mins:  minutesAgo(changedAt),
      link:  SUPERMERCADO_LINK,
      items: itemsBlock,
      count: itemsBlock ? itemsBlock.split('\n').length - 1 : 0,
      id:    remindId,
    });

    const recipient = stage.whatsapp_group_id;
    if (!recipient) return;

    // Stamp-then-send: el claim atómico garantiza un solo envío por intervalo
    if (!(await claimReminder(id, intervalSec))) return;
    await sendWaliMessage(buildPayload(recipient, message));
  } catch (err) {
    logger.error(`[Scheduler] Error in reminder check (org ${organizationId}):`, err);
  }
}

// ─────────────────────────────────────────────────────────────
// Register cron jobs
// ─────────────────────────────────────────────────────────────

export function startSupermercadoScheduler(): void {
  // ── Daily 8:45 AM: send shopping list if cycle is still DRAFT (per org) ──
  cron.schedule('45 8 * * *', async () => {
    // getActiveOrganizationIds already filters to orgs with whatsapp_enabled = 1
    const organizationIds = await getActiveOrganizationIds().catch(err => {
      logger.error('[Scheduler] Daily 8:45 AM job — failed to list active orgs:', err);
      return [] as string[];
    });

    for (const organizationId of organizationIds) {
      try {
        const cycle = await getActiveCycle(organizationId);
        if (!cycle || cycle.status !== 'DRAFT') continue;

        const stage = await getStage('DRAFT', organizationId);
        if (!stage) continue;

        const names = await fetchDraftItemNames(cycle.id);
        const itemsBlock = names.length > 0
          ? `📋 *Artículos a pedir (${names.length}):*\n` + names.map(n => `• ${n}`).join('\n')
          : '';

        const remindId = makeReminderId();
        const message  = applyTemplate(stage.remind_message, {
          tag:   phoneToTag(stage.phone_tag),
          link:  SUPERMERCADO_LINK,
          items: itemsBlock,
          count: names.length,
          id:    remindId,
        });

        // Mismo guard que el job */5 (que también dispara a las 08:45): 10 min mínimo entre envíos
        if (!(await claimReminder(cycle.id, 600))) continue;
        await sendWaliMessage(buildPayload(stage.whatsapp_group_id, message));
      } catch (err) {
        logger.error(`[Scheduler] Daily 8:45 AM job error (org ${organizationId}):`, err);
      }
    }
  }, { timezone: TZ });

  // ── Every 5 minutes: chase PENDING_ORDER and RECEIVING ──
  // Guard anti-solapamiento: si la BD está lenta/bloqueada, no apilar corridas
  // que abran más conexiones nuevas.
  let reminderCheckRunning = false;
  cron.schedule('*/5 * * * *', () => {
    if (reminderCheckRunning) return;
    reminderCheckRunning = true;
    runReminderCheck()
      .catch(err => logger.error('[Scheduler] Every-5-min job error:', err))
      .finally(() => { reminderCheckRunning = false; });
  }, { timezone: TZ });

  logger.warn('[Scheduler] Supermercado reminders started (DB-driven config).');
}
