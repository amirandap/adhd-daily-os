/**
 * WaliChat Service
 * Sends WhatsApp messages via the Wali.chat REST API.
 *
 * API docs: https://app.wali.chat/docs/#tag/Messages/operation/createMessage
 *
 * Auth:  Token header  →  process.env.WALI_CHAT_API_KEY
 * Send to group:  { "group": "000000000000000000@g.us", "message": "..." }
 * Send to phone:  { "phone": "+1234567890", "message": "..." }
 */

import { pool } from './mysql.js';

import { logger } from '../utils/logger.js';
import { TZ } from '../utils/tz.js';
const WALI_API_URL = 'https://api.wali.chat/v1/messages';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface SendMessagePayload {
  message: string;
  /** Phone in E.164 format, e.g. "+1234567890". Required if group/channel are empty. */
  phone?: string;
  /** Group WID, e.g. "000000000000000000@g.us". Required if phone/channel are empty. */
  group?: string;
}

// ─────────────────────────────────────────────────────────────
// Core: send one message
// ─────────────────────────────────────────────────────────────

export async function sendWaliMessage(payload: SendMessagePayload): Promise<boolean> {
  const envAsRecord = process.env as Record<string, string | undefined>;
  const apiKey = process.env.WALI_CHAT_API_KEY ?? envAsRecord['wali_chat']?.replace(/^'|'$/g, '');

  if (!apiKey) {
    logger.warn('[WaliChat] No API key configured (WALI_CHAT_API_KEY / wali_chat). Skipping.');
    return false;
  }

  try {
    const response = await fetch(WALI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Token': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const text = await response.text();
      logger.error(`[WaliChat] Failed to send message. Status ${response.status}: ${text}`);
      return false;
    }

    const data = await response.json() as { id?: string };
    logger.warn(`[WaliChat] Message sent. id=${data?.id} recipient=${payload.phone ?? payload.group}`);
    return true;
  } catch (err) {
    logger.error('[WaliChat] Network error:', err);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────
// Helpers: build payload for a recipient string
// ─────────────────────────────────────────────────────────────

function buildPayload(recipient: string, message: string): SendMessagePayload {
  // Group WIDs contain "@g.us"
  if (recipient.includes('@g.us')) {
    return { group: recipient, message };
  }
  // Everything else treated as phone number
  return { phone: recipient, message };
}

// ─────────────────────────────────────────────────────────────
// Stage loader (shared with scheduler)
// ─────────────────────────────────────────────────────────────

interface Stage {
  name: string;
  display_name: string;
  whatsapp_group_id: string;
  phone_tag: string;
  announce_message: string | null;
  snooze_message: string | null;
  active: number;
}

async function getStage(name: string, organizationId: string): Promise<Stage | null> {
  const [rows] = await pool.execute(
    `SELECT name, display_name, whatsapp_group_id, phone_tag, announce_message, snooze_message, active
     FROM supermercado_stages WHERE name = ? AND organization_id = ? AND active = 1 LIMIT 1`,
    [name, organizationId]
  );
  const list = rows as Stage[];
  return list.length > 0 ? list[0] : null;
}

function phoneToTag(phoneTag: string): string {
  return '@' + phoneTag.replace(/^\+/, '');
}

// Enlace público a la vista de supermercado que se incluye en los mensajes.
// Base configurable con PUBLIC_APP_URL (sin barra final); ver backend/.env.example.
export const SUPERMERCADO_LINK = `${(process.env.PUBLIC_APP_URL?.trim() || 'http://localhost:4010').replace(/\/+$/, '')}/supermercado`;

// ─────────────────────────────────────────────────────────────
// Public: notify state change (reads announce_message from supermercado_stages)
// ─────────────────────────────────────────────────────────────

/**
 * Send a WhatsApp announcement when the cycle transitions to a new state.
 * The message template and WhatsApp group come from `supermercado_stages`.
 *
 * @param newState       - The new cycle state (PENDING_ORDER, RECEIVING, CLOSED, …)
 * @param organizationId - Org whose supermercado_stages config/WhatsApp group to use.
 * @param cycleId        - Optional. If provided and state is PENDING_ORDER, appends
 *                         the list of items to buy.
 */
export async function notifyStateChange(
  newState: string,
  organizationId: string,
  cycleId?: number
): Promise<void> {
  try {
    const stage = await getStage(newState, organizationId);
    if (!stage || !stage.announce_message) return; // DRAFT has null announce_message

    // Build items list suffix only for PENDING_ORDER
    let itemsList = '';
    if (newState === 'PENDING_ORDER' && cycleId !== undefined) {
      itemsList = await fetchCycleItemsList(cycleId);
    }

    let message = stage.announce_message
      .replace(/\{tag\}/g, phoneToTag(stage.phone_tag))
      .replace(/\{link\}/g, SUPERMERCADO_LINK);

    if (itemsList) {
      message = message.replace(/\{items\}/g, itemsList)
                       .replace(/\n\n\{items\}/g, `\n\n${itemsList}`);
    } else {
      message = message.replace(/\n\n\{items\}/g, '').replace(/\{items\}/g, '');
    }

    const payload = buildPayload(stage.whatsapp_group_id, message);
    await sendWaliMessage(payload);
  } catch (err) {
    logger.error('[WaliChat] Error sending state change notification:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Public: notify pending (non-received) items after receipt confirmation
// ─────────────────────────────────────────────────────────────

/**
 * If any items were not received (received_quantity = 0), send a WhatsApp
 * notification to all active 'notify' recipients for PENDING_ORDER state
 * listing what is still missing.
 */
export async function notifyPendingItems(
  pendingProductNames: string[],
  organizationId: string
): Promise<void> {
  if (pendingProductNames.length === 0) return;

  const list = pendingProductNames.map(n => `\u2022 ${n}`).join('\n');
  const message = [
    '\u26A0\uFE0F *Art\u00EDculos pendientes*',
    `Los siguientes ${pendingProductNames.length} art\u00EDculo(s) no llegaron en este pedido y quedan pendientes para el siguiente ciclo:`,
    '',
    list,
  ].join('\n');

  try {
    const stage = await getStage('PENDING_ORDER', organizationId);
    if (!stage) return;

    await sendWaliMessage(buildPayload(stage.whatsapp_group_id, message));
  } catch (err) {
    logger.error('[WaliChat] Error sending pending items notification:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Public: notify snooze applied
// ─────────────────────────────────────────────────────────────

/**
 * Send a WhatsApp message when reminders for a cycle are snoozed.
 * Uses the group from the stage matching the cycle's current status.
 *
 * @param cycleStatus    - Current cycle status (used to pick the group)
 * @param organizationId - Org whose supermercado_stages config/WhatsApp group to use.
 * @param cycleId        - Cycle ID for reference
 * @param snoozedUntil   - UTC Date when the snooze expires
 */
export async function notifySnooze(
  cycleStatus: string,
  organizationId: string,
  cycleId: number,
  snoozedUntil: Date
): Promise<void> {
  try {
    const stage = await getStage(cycleStatus, organizationId) ?? await getStage('PENDING_ORDER', organizationId);
    if (!stage || !stage.whatsapp_group_id) return;

    const localTime = snoozedUntil.toLocaleString('es-DO', {
      timeZone: TZ,
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    // Use DB template if available, otherwise minimal fallback
    const template = stage.snooze_message
      ?? '😴 *Recordatorios pausados* — Pedido #{id}\n\nLista ({display_name}) postponida.\n\n⏰ Se reanudarán el *{until}*';

    const message = template
      .replace(/\{id\}/g,           String(cycleId))
      .replace(/\{display_name\}/g, stage.display_name || cycleStatus)
      .replace(/\{until\}/g,        localTime)
      .replace(/\{tag\}/g,          phoneToTag(stage.phone_tag));

    await sendWaliMessage(buildPayload(stage.whatsapp_group_id, message));
  } catch (err) {
    logger.error('[WaliChat] Error sending snooze notification:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Internal: fetch items to buy for a cycle
// ─────────────────────────────────────────────────────────────

async function fetchCycleItemsList(cycleId: number): Promise<string> {
  const [rows] = await pool.execute(
    `SELECT p.name AS product_name
     FROM supermercado_cycle_items ci
     JOIN supermercado_products p ON ci.product_id = p.id
     WHERE ci.cycle_id = ? AND ci.to_buy = 1
     ORDER BY p.name`,
    [cycleId]
  );
  const items = (rows as Array<{ product_name: string }>).map(r => r.product_name);
  if (items.length === 0) return '';
  return `\u{1F4CB} *Art\u00EDculos a pedir (${items.length}):*\n` + items.map(i => `\u2022 ${i}`).join('\n');
}
