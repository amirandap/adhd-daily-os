-- =============================================================================
-- ChichiRutinas - DEMO DATA  (*** DEMO ONLY - NEVER LOAD IN PRODUCTION ***)
--
-- Load AFTER backend/db/schema.sql:
--     mysql -u root -p chichirutinas_db < backend/db/seed-demo.sql
--
-- Creates a fictional family with no personal data:
--   * Parent (better-auth, email + password):  demo@example.com  /  demo-password
--   * Child profile "Demo" (PIN login):         PIN 1234
-- These credentials are public (they are in this repository). Change or delete
-- them before exposing the instance to any network you do not control.
--
-- Safe to re-run: every insert is IGNORE / ON DUPLICATE KEY.
-- =============================================================================

SET NAMES utf8mb4;
USE chichirutinas_db;

-- Organization (family) + parent account ---------------------------------------
INSERT IGNORE INTO `organization` (id, name, slug, whatsapp_enabled)
VALUES ('demo-org', 'Familia Demo', 'demo', 0);

INSERT IGNORE INTO `user` (id, name, email, emailVerified, role)
VALUES ('demo-parent', 'Demo Parent', 'demo@example.com', TRUE, 'user');

-- scrypt hash (better-auth format "salt:key") of the password `demo-password`
INSERT IGNORE INTO `account` (id, accountId, providerId, userId, password)
VALUES ('demo-parent-credential', 'demo-parent', 'credential', 'demo-parent',
        'fbf73e3db07d6fc86e49289b4356c9eb:40e1609efff90e562382bb1aeb6f3c6b2d036346341b04a91d4e9fec7c3345f86be8ee3b2a77ab54caa99a196a31e7f86a608dd30a436d1a265b074ea964cfc0');

INSERT IGNORE INTO `member` (id, organizationId, userId, role)
VALUES ('demo-member', 'demo-org', 'demo-parent', 'owner');

-- Child profile (id fixed so the rest of the seed can reference it) -------------
INSERT IGNORE INTO children (id, name, nickname, avatar_emoji, active, organization_id, slug)
VALUES (1, 'Demo', 'Demo', '🦁', TRUE, 'demo-org', 'demo');

-- PIN login row: PIN 1234 (bcrypt)
INSERT INTO users (id, child_id, organization_id, name, role, pin_hash, avatar_emoji)
VALUES (1, 1, 'demo-org', 'Demo', 'child',
        '$2b$10$72KmzE/hDjefuQq6IPlcXu.gx31wOTlYfy2TS0rKGFtuUEFp.1iQ6', '🦁')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT IGNORE INTO task_settings (child_id) VALUES (1);
INSERT IGNORE INTO dynamic_pricing_config (child_id, enabled, rewards_enabled, tasks_enabled)
VALUES (1, 0, 0, 0);

-- Categories ---------------------------------------------------------------------
INSERT IGNORE INTO categories (id, name, emoji, type, applicable_to, order_index) VALUES
  ('slot-morning',   'Mañana',    '🌅', 'time_slot',   'both',    1),
  ('slot-afternoon', 'Tarde',     '☀️', 'time_slot',   'both',    2),
  ('slot-evening',   'Noche',     '🌙', 'time_slot',   'both',    3),
  ('skill-self',     'Autocuidado','🪥', 'skill',      'tasks',   1),
  ('skill-home',     'Casa',      '🏠', 'skill',       'tasks',   2),
  ('skill-school',   'Escuela',   '📚', 'skill',       'tasks',   3),
  ('type-routine',   'Rutina',    '🔁', 'task_type',   'tasks',   1),
  ('rtype-screen',   'Pantallas', '📺', 'reward_type', 'rewards', 1),
  ('rtype-treat',    'Premios',   '🍦', 'reward_type', 'rewards', 2),
  ('rtype-play',     'Juego',     '🎲', 'reward_type', 'rewards', 3);

-- Tasks ----------------------------------------------------------------------------
INSERT IGNORE INTO tasks
  (id, child_id, name, description, skill_id, task_type_id, display_order, time_slot_id, coins, base_coins, emoji, start_time, end_time) VALUES
  ('demo-brush-teeth', 1, 'Cepillarse los dientes', 'Dos minutos, arriba y abajo', 'skill-self',   'type-routine', 1, 'slot-morning',   5, 5, '🪥', '07:00:00', '08:00:00'),
  ('demo-make-bed',    1, 'Tender la cama',         NULL,                          'skill-home',   'type-routine', 2, 'slot-morning',   5, 5, '🛏️', '07:00:00', '08:30:00'),
  ('demo-homework',    1, 'Hacer la tarea',         'Un paso a la vez',            'skill-school', 'type-routine', 3, 'slot-afternoon', 10, 10, '📚', '15:00:00', '17:00:00'),
  ('demo-tidy-toys',   1, 'Recoger los juguetes',   NULL,                          'skill-home',   'type-routine', 4, 'slot-afternoon', 5, 5, '🧸', NULL, NULL),
  ('demo-bath',        1, 'Bañarse',                NULL,                          'skill-self',   'type-routine', 5, 'slot-evening',   5, 5, '🛁', '19:00:00', '20:00:00'),
  ('demo-pack-bag',    1, 'Preparar la mochila',    'Para mañana',                 'skill-school', 'type-routine', 6, 'slot-evening',   5, 5, '🎒', NULL, NULL);

-- Rewards (no Home Assistant actions: ha_action is NULL) -----------------------------
INSERT IGNORE INTO rewards
  (id, child_id, name, reward_type_id, time_slot_id, cost, base_cost, emoji, daily_redeem_limit) VALUES
  ('demo-tv-30',     1, '30 minutos de TV',      'rtype-screen', NULL, 15, 15, '📺', 2),
  ('demo-tablet-30', 1, '30 minutos de tablet',  'rtype-screen', NULL, 20, 20, '📱', 1),
  ('demo-icecream',  1, 'Un helado',             'rtype-treat',  NULL, 30, 30, '🍦', NULL),
  ('demo-boardgame', 1, 'Juego de mesa en familia','rtype-play', NULL, 25, 25, '🎲', NULL);

-- Punishments (the "restar monedas" catalogue) ---------------------------------------
INSERT IGNORE INTO punishments (id, child_id, name, emoji, cost, description, display_order) VALUES
  ('demo-punish-yelling', 1, 'Gritar',  '📣', 3, 'Gritar dentro de casa', 1),
  ('demo-punish-slam',    1, 'Portazo', '💥', 4, 'Dar portazos', 2);

-- Supermercado stages (one set per organization; the feature needs them) -----------------
INSERT IGNORE INTO supermercado_stages (organization_id, name, display_name, active) VALUES
  ('demo-org', 'DRAFT',         'Borrador',            1),
  ('demo-org', 'PENDING_ORDER', 'Pendiente de pedido', 1),
  ('demo-org', 'RECEIVING',     'Recibiendo',          1),
  ('demo-org', 'CLOSED',        'Cerrado',             1);

INSERT IGNORE INTO supermercado_sections (id, organization_id, name, sort_order) VALUES
  (1, 'demo-org', 'Frutas y verduras', 1),
  (2, 'demo-org', 'Lácteos', 2);
INSERT IGNORE INTO supermercado_products (id, organization_id, section_id, name, sort_order) VALUES
  (1, 'demo-org', 1, 'Plátanos', 1),
  (2, 'demo-org', 2, 'Leche', 1);
