/**
 * WaliChat Service
 * Sends WhatsApp messages via the Wali.chat REST API.
 *
 * API docs: https://app.wali.chat/docs/#tag/Messages/operation/createMessage
 *
 * Auth:  Token header  →  process.env.WALI_CHAT_API_KEY
 * Send to group:  { "group": "000000000000000001@g.us", "message": "..." }
 * Send to phone:  { "phone": "+1234567890", "message": "..." }
 */

import { pool } from './mysql.js';

const WALI_API_URL = 'https://api.wali.chat/v1/messages';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface SendMessagePayload {
  message: string;
  /** Phone in E.164 format, e.g. "+1234567890". Required if group/channel are empty. */
  phone?: string;
  /** Group WID, e.g. "000000000000000001@g.us". Required if phone/channel are empty. */
  group?: string;
}

interface NotificationConfig {
  id: number;
  state: string;
  type: 'notify' | 'remind';
  recipient: string;
  message_template: string | null;
  active: number;
}

// ─────────────────────────────────────────────────────────────
// Core: send one message
// ─────────────────────────────────────────────────────────────

export async function sendWaliMessage(payload: SendMessagePayload): Promise<boolean> {
  const envAsRecord = process.env as Record<string, string | undefined>;
  const apiKey = process.env.WALI_CHAT_API_KEY ?? envAsRecord['wali_chat']?.replace(/^'|'$/g, '');

  if (!apiKey) {
    console.warn('[WaliChat] No API key configured (WALI_CHAT_API_KEY / wali_chat). Skipping.');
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
    });

    if (!response.ok) {
      const text = await response.text();
      console.error(`[WaliChat] Failed to send message. Status ${response.status}: ${text}`);
      return false;
    }

    const data = await response.json() as { id?: string };
    console.warn(`[WaliChat] Message sent. id=${data?.id} recipient=${payload.phone ?? payload.group}`);
    return true;
  } catch (err) {
    console.error('[WaliChat] Network error:', err);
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
// Public: notify state change (reads config from DB)
// ─────────────────────────────────────────────────────────────

/**
 * Send WhatsApp notifications for all active "notify" recipients
 * configured for the given state.
 * @param newState  - The new cycle state (PENDING_ORDER, RECEIVING, CLOSED, …)
 * @param cycleId   - Optional cycle ID; if provided and state is PENDING_ORDER,
 *                    the message will include the list of items to buy.
 */
export async function notifyStateChange(
  newState: string,
  cycleId?: number
): Promise<void> {
  try {
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_notification_config
       WHERE state = ? AND type = 'notify' AND active = 1`,
      [newState]
    );

    const configs = rows as NotificationConfig[];
    if (configs.length === 0) return;

    // Build items list suffix only for PENDING_ORDER
    let itemsList = '';
    if (newState === 'PENDING_ORDER' && cycleId !== undefined) {
      itemsList = await fetchCycleItemsList(cycleId);
    }
    // RECEIVING: no product list — message already includes link + reception reminder

    await Promise.allSettled(
      configs.map(cfg => {
        const message = buildMessage(cfg.message_template, newState, itemsList);
        const payload = buildPayload(cfg.recipient, message);
        return sendWaliMessage(payload);
      })
    );
  } catch (err) {
    console.error('[WaliChat] Error fetching notification config:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Public: send reminder (reads config from DB)
// ─────────────────────────────────────────────────────────────

/**
 * Send WhatsApp reminders for all active "remind" recipients
 * configured for the given state.
 */
export async function sendStateReminder(
  state: string
): Promise<void> {
  try {
    const [rows] = await pool.execute(
      `SELECT * FROM supermercado_notification_config
       WHERE state = ? AND type = 'remind' AND active = 1`,
      [state]
    );

    const configs = rows as NotificationConfig[];
    if (configs.length === 0) return;

    await Promise.allSettled(
      configs.map(cfg => {
        const message = buildMessage(cfg.message_template, state);
        const payload = buildPayload(cfg.recipient, message);
        return sendWaliMessage(payload);
      })
    );
  } catch (err) {
    console.error('[WaliChat] Error fetching reminder config:', err);
  }
}

// ─────────────────────────────────────────────────────────────
// Internal: default header messages per state
// ─────────────────────────────────────────────────────────────

const DEFAULT_MESSAGES: Record<string, string> = {
  // Note: template stored in DB is used if non-null; otherwise these defaults are used.
  // These strings are UTF-8 source — accents are preserved correctly.
  PENDING_ORDER: '\u{1F6D2} *Lista de compras lista*\nArt\u00EDculos a pedir (ver abajo). \u00A1Hora de hacer el pedido!',
  RECEIVING: [
    '\u{1F4E6} *\u00A1Pedido realizado!*',
    'El pedido fue realizado. Estate atenta a las aplicaciones del celular para cuando llegue la mercanc\u00EDa.',
    '',
    'Cuando llegue, recuerda llenar el formulario de recepci\u00F3n:',
    '\u{1F4F1} www.example.com/chichi/supermercado',
  ].join('\n'),
  CLOSED:        '\u2705 *Compras completadas*\nEl ciclo fue cerrado exitosamente.',
};

function buildMessage(
  template: string | null,
  state: string,
  itemsList?: string
): string {
  const base = template ?? DEFAULT_MESSAGES[state] ?? `Estado actualizado: ${state}`;
  if (!itemsList) return base;
  return `${base}\n\n${itemsList}`;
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
  pendingProductNames: string[]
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
    const [rows] = await pool.execute(
      `SELECT recipient FROM supermercado_notification_config
       WHERE state = 'PENDING_ORDER' AND type = 'notify' AND active = 1`
    );
    const recipients = (rows as Array<{ recipient: string }>).map(r => r.recipient);
    if (recipients.length === 0) return;

    await Promise.allSettled(
      recipients.map(recipient => sendWaliMessage(buildPayload(recipient, message)))
    );
  } catch (err) {
    console.error('[WaliChat] Error sending pending items notification:', err);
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
