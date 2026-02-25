-- Migration: WhatsApp notification configuration per supermercado state
-- Each state has a "notify" recipient (immediate on state change)
-- and a "remind" recipient (for scheduled reminders)
-- Recipient format: phone number in E.164 (e.g. +1234567890)
--                   or group WID (e.g. 000000000000000001@g.us)

CREATE TABLE IF NOT EXISTS supermercado_notification_config (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  state           VARCHAR(30)  NOT NULL COMMENT 'Estado del ciclo: DRAFT, PENDING_ORDER, RECEIVING, CLOSED',
  type            ENUM('notify','remind') NOT NULL DEFAULT 'notify' COMMENT 'notify=inmediato al cambiar, remind=recordatorio',
  recipient       VARCHAR(60)  NOT NULL COMMENT 'phone E.164 o groupId@g.us',
  message_template TEXT        NULL COMMENT 'Plantilla de mensaje (NULL = mensaje por defecto)',
  active          TINYINT(1)   NOT NULL DEFAULT 1,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_state_type_recipient (state, type, recipient)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed: notify on every state transition → group 000000000000000001@g.us
INSERT IGNORE INTO supermercado_notification_config (state, type, recipient, message_template) VALUES
  ('PENDING_ORDER', 'notify', '000000000000000001@g.us', '🛒 *Lista de compras lista*\nEl ciclo pasó a PENDING_ORDER. Hora de hacer el pedido.'),
  ('RECEIVING',     'notify', '000000000000000001@g.us', '📦 *Pedido realizado*\nEl ciclo pasó a RECEIVING. Esperando mercancía.'),
  ('CLOSED',        'notify', '000000000000000001@g.us', '✅ *Compras completadas*\nEl ciclo fue cerrado exitosamente.'),
  -- Reminders (same group, can be updated to a different recipient later)
  ('PENDING_ORDER', 'remind', '000000000000000001@g.us', '⏰ *Recordatorio*\nTodavía hay una lista pendiente de ordenar.'),
  ('RECEIVING',     'remind', '000000000000000001@g.us', '⏰ *Recordatorio*\nHay mercancía pendiente de recibir.');
