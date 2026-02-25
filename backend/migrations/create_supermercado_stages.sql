-- =====================================================
-- Migration: Tabla supermercado_stages
-- Centraliza toda la configuración de notificaciones
-- por estado: grupo WA, teléfono a tagear, frecuencia,
-- mensajes y ventana horaria.
-- =====================================================

CREATE TABLE IF NOT EXISTS supermercado_stages (
  id                        INT AUTO_INCREMENT PRIMARY KEY,
  name                      VARCHAR(50)   NOT NULL UNIQUE,   -- DRAFT | PENDING_ORDER | RECEIVING
  whatsapp_group_id         VARCHAR(100)  NULL,              -- e.g. "000000000000000002@g.us"
  phone_tag                 VARCHAR(20)   NULL,              -- e.g. "+15555550101"
  grace_minutes             INT           NOT NULL DEFAULT 0,
  remind_frequency_minutes  INT           NOT NULL DEFAULT 20,
  -- Message sent once when state changes (NULL = skip)
  announce_message          TEXT          NULL,
  -- Message sent on each reminder. Supports: {tag} {mins} {link} {items} {count} {id}
  remind_message            TEXT          NULL,
  -- Multiple remind variants separated by ||| (rotated to avoid WA spam detection)
  remind_message_alt1       TEXT          NULL,
  remind_message_alt2       TEXT          NULL,
  remind_message_alt3       TEXT          NULL,
  operating_hours_start     TINYINT       NOT NULL DEFAULT 8,
  operating_hours_end       TINYINT       NOT NULL DEFAULT 19,
  active                    TINYINT(1)    NOT NULL DEFAULT 1,
  updated_at                TIMESTAMP     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  INDEX idx_name (name),
  INDEX idx_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Seed data ────────────────────────────────────────────────

INSERT INTO supermercado_stages
  (name, whatsapp_group_id, phone_tag, grace_minutes, remind_frequency_minutes,
   announce_message,
   remind_message, remind_message_alt1, remind_message_alt2, remind_message_alt3,
   operating_hours_start, operating_hours_end)
VALUES

-- DRAFT: la nana selecciona produtos antes de enviar la lista
('DRAFT',
 '000000000000000002@g.us',
 '+15555550101',
 0,
 20,
 NULL,
 '📋 *Lista de compras pendiente* [{id}]\n{tag} Hay artículos seleccionados esperando ser enviados al proveedor.\n\n📱 {link}\n\n{items}',
 '🛒 *¿Ya enviaste el pedido?* [{id}]\n{tag} La lista del supermercado todavía no ha sido enviada al proveedor.\n\n📱 {link}\n\n{items}',
 '⏰ *Aviso: pedido pendiente* [{id}]\n{tag} La lista de compras está lista. Falta enviarla al suplidor.\n\n📱 {link}\n\n{items}',
 '🧾 *Lista lista, pedido no* [{id}]\n{tag} Los artículos ya están marcados. Solo falta enviarlo al proveedor.\n\n📱 {link}\n\n{items}',
 8, 19),

-- PENDING_ORDER: asistente hace el pedido al proveedor
('PENDING_ORDER',
 '000000000000000001@g.us',
 '+15555550101',
 30,
 20,
 '🛒 *Lista de compras lista*\n{tag} Artículos a pedir (ver abajo). ¡Recuerda hacer el pago del pedido!\n\n{items}',
 '⏰ *Pedido aún pendiente ({mins} min)* [{id}]\n{tag} La lista lleva un rato esperando. Recuerda hacer el pago del pedido.\n\n📱 {link}',
 '🛒 *Recuerda hacer el pago del pedido* [{id}]\n{tag} Han pasado {mins} minutos desde que se envió la lista. El pedido al proveedor sigue pendiente.\n\n📱 {link}',
 '⚠️ *Pedido sin confirmar ({mins} min)* [{id}]\n{tag} Recuerda hacer el pago del pedido. ¿Puedes gestionarlo ahora?\n\n📱 {link}',
 NULL,
 8, 19),

-- RECEIVING: la nana confirma recepción
('RECEIVING',
 '000000000000000001@g.us',
 '+15555550102',
 120,
 30,
 '📦 *¡Pedido realizado!*\nEl pedido fue realizado. {tag} estate atenta: cuando llegue la mercancía, debes llenar el formulario de recepción.\n\n📱 {link}',
 '📦 *Formulario de recepción pendiente ({mins} min)* [{id}]\n{tag} Cuando llegue la mercancía, recuerda llenar el formulario de recepción.\n\n📱 {link}',
 '⏰ *¿Ya llegó el pedido?* [{id}]\n{tag} El pedido fue realizado hace {mins} minutos. Cuando lo recibas, llena el formulario en la app.\n\n📱 {link}',
 '🧾 *Recepción sin confirmar ({mins} min)* [{id}]\n{tag} Favor confirmar los productos recibidos en el formulario de recepción.\n\n📱 {link}',
 '📋 *Pendiente: llenar formulario* [{id}]\n{tag} Aún no se ha registrado la recepción de la mercancía. ¿Puedes hacerlo ahora?\n\n📱 {link}',
 8, 19)

ON DUPLICATE KEY UPDATE
  updated_at = CURRENT_TIMESTAMP;
