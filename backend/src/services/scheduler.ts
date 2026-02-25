/**
 * Supermercado Reminder Scheduler
 *
 * Reminder rules:
 *  ALL states   → Only between 8:00 AM – 7:00 PM (Santo Domingo, UTC-4)
 *  DRAFT        → Daily at 8:45 AM, then every 15 min
 *  PENDING_ORDER → Grace 30 min, then remind every 15 min until ordered
 *  RECEIVING     → Grace 60 min, then remind every 30 min until closed
 *
 * Messages rotate between variants to reduce WhatsApp spam detection.
 * Each message includes a short identifier [R-HHMM] for traceability.
 *
 * Uses node-cron. Registered once at server startup via startSupermercadoScheduler().
 */

import cron from 'node-cron';
import { pool } from './mysql.js';
import { sendWaliMessage } from './waliChat.js';
import {
  buildDraftMessage,
  buildPendingOrderMessage,
  buildReceivingMessage,
  FALLBACK_REMINDER,
  makeReminderId,
} from '../config/reminderMessages.js';

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

/** Hours during which reminders may be sent (inclusive start, exclusive end) */
const SEND_HOUR_START = 8;   // 8:00 AM
const SEND_HOUR_END   = 19;  // 7:00 PM (19:00)

const GRACE: Record<string, number> = {
  DRAFT:         0,           // No grace for daily nudge
  PENDING_ORDER: 30 * 60,     // 30 min in seconds
  RECEIVING:     60 * 60,     // 60 min in seconds
};

const INTERVAL: Record<string, number> = {
  DRAFT:         15 * 60,     // 15 min
  PENDING_ORDER: 15 * 60,     // 15 min
  RECEIVING:     30 * 60,     // 30 min
};

// ─────────────────────────────────────────────────────────────
// Time window helper
// ─────────────────────────────────────────────────────────────

/** Returns true if current Santo Domingo time is within the allowed send window */
function isWithinSendWindow(): boolean {
  const hourStr = new Date().toLocaleString('en-US', {
    timeZone: 'America/Santo_Domingo',
    hour: 'numeric',
    hour12: false,
  });
  const hour = parseInt(hourStr, 10);
  return hour >= SEND_HOUR_START && hour < SEND_HOUR_END;
}

// ─────────────────────────────────────────────────────────────
// Message builders  (templates live in config/reminderMessages.ts)
// ─────────────────────────────────────────────────────────────

function minutesAgo(dt: Date): number {
  return Math.floor((Date.now() - dt.getTime()) / 60_000);
}

/**
 * Build a reminder message for the given state.
 * variantIndex rotates across templates so repeated messages look different.
 */
function buildReminderMessage(
  state: string,
  since: Date,
  variantIndex: number,
  itemNames?: string[]
): string {
  const id   = makeReminderId();
  const mins = minutesAgo(since);

  if (state === 'DRAFT')         return buildDraftMessage(itemNames ?? [], variantIndex, id);
  if (state === 'PENDING_ORDER') return buildPendingOrderMessage(mins, variantIndex, id);
  if (state === 'RECEIVING')     return buildReceivingMessage(mins, variantIndex, id);

  return FALLBACK_REMINDER(state, id);
}

// ─────────────────────────────────────────────────────────────
// DB helpers
// ─────────────────────────────────────────────────────────────

async function getActiveCycle(): Promise<ActiveCycle | null> {
  const [rows] = await pool.execute(
    `SELECT id, status, status_changed_at, last_reminder_at
     FROM supermercado_cycles
     WHERE status NOT IN ('CLOSED')
     ORDER BY id DESC LIMIT 1`
  );
  const list = rows as ActiveCycle[];
  return list.length > 0 ? list[0] : null;
}

async function stampLastReminder(cycleId: number): Promise<void> {
  await pool.execute(
    `UPDATE supermercado_cycles SET last_reminder_at = NOW() WHERE id = ?`,
    [cycleId]
  );
}

async function getNotifyRecipients(state: string): Promise<string[]> {
  const [rows] = await pool.execute(
    `SELECT recipient FROM supermercado_notification_config
     WHERE state = ? AND type = 'notify' AND active = 1`,
    [state]
  );
  return (rows as Array<{ recipient: string }>).map(r => r.recipient);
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

async function runReminderCheck(): Promise<void> {
  try {
    const cycle = await getActiveCycle();
    if (!cycle) return;

    const { id, status, status_changed_at, last_reminder_at } = cycle;

    // Only act on states that need chasing
    if (!['DRAFT', 'PENDING_ORDER', 'RECEIVING'].includes(status)) return;

    // All reminders respect the 8 AM – 7 PM Santo Domingo send window
    if (!isWithinSendWindow()) return;

    const changedAt     = status_changed_at ? new Date(status_changed_at) : new Date();
    const lastRemindAt  = last_reminder_at  ? new Date(last_reminder_at)  : null;
    const nowSec        = Date.now() / 1000;
    const elapsed       = nowSec - changedAt.getTime() / 1000;        // seconds since state change
    const sinceReminder = lastRemindAt
      ? nowSec - lastRemindAt.getTime() / 1000
      : Infinity;

    const grace    = GRACE[status]    ?? 0;
    const interval = INTERVAL[status] ?? 15 * 60;

    // Not yet past grace period
    if (elapsed < grace) return;

    // Haven't waited long enough since the last reminder
    if (sinceReminder < interval) return;

    // Rotate variant: how many reminders have been sent so far (approx)
    const remindersSent = lastRemindAt
      ? Math.floor((lastRemindAt.getTime() / 1000 - changedAt.getTime() / 1000) / interval) + 1
      : 0;

    // Build message
    let itemNames: string[] | undefined;
    if (status === 'DRAFT') {
      itemNames = await fetchDraftItemNames(id);
    }
    const message = buildReminderMessage(status, changedAt, remindersSent, itemNames);

    // Determine recipients: use the PENDING_ORDER group for DRAFT (same group)
    const configState = status === 'DRAFT' ? 'PENDING_ORDER' : status;
    const recipients = await getNotifyRecipients(configState);
    if (recipients.length === 0) return;

    await Promise.allSettled(
      recipients.map(r => sendWaliMessage(buildPayload(r, message)))
    );
    await stampLastReminder(id);
  } catch (err) {
    console.error('[Scheduler] Error in reminder check:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface ActiveCycle {
  id: number;
  status: string;
  status_changed_at: string | null;
  last_reminder_at: string | null;
}

// ─────────────────────────────────────────────────────────────
// Register cron jobs
// ─────────────────────────────────────────────────────────────

export function startSupermercadoScheduler(): void {
  // ── Daily 8:45 AM: send shopping list if cycle is still DRAFT ──
  cron.schedule('45 8 * * *', async () => {
    try {
      const cycle = await getActiveCycle();
      if (!cycle || cycle.status !== 'DRAFT') return;

      const itemNames = await fetchDraftItemNames(cycle.id);
      const message   = buildReminderMessage('DRAFT', new Date(cycle.status_changed_at ?? cycle.id), 0, itemNames);
      const recipients = await getNotifyRecipients('PENDING_ORDER');
      if (recipients.length === 0) return;

      await Promise.allSettled(
        recipients.map(r => sendWaliMessage(buildPayload(r, message)))
      );
      await stampLastReminder(cycle.id);
    } catch (err) {
      console.error('[Scheduler] Daily 8:45 AM job error:', err);
    }
  }, { timezone: 'America/Santo_Domingo' });

  // ── Every 5 minutes: chase PENDING_ORDER and RECEIVING ──
  cron.schedule('*/5 * * * *', () => {
    runReminderCheck().catch(err =>
      console.error('[Scheduler] Every-5-min job error:', err)
    );
  });

  console.warn('[Scheduler] Supermercado reminders started.');
}
