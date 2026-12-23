-- Migration: WhatsApp notification configuration per supermercado state
-- Each state has a "notify" recipient (immediate on state change)
-- and a "remind" recipient (for scheduled reminders)
-- Recipient format: phone number in E.164 (e.g. +1234567890)
--                   or group WID (e.g. 000000000000000000@g.us)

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

-- Sin datos semilla: cada instalación configura sus destinatarios.
