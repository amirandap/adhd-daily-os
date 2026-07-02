-- Multi-tenant completion: scope household-shared resources by organization_id.
-- Run AFTER: 002_better_auth.sql
--
-- Today `tasks`/`rewards`/`activity_log`/`child_stats`/`punishments` are scoped by
-- child_id. Recetas, supermercado (groceries), stages and browser_sessions are
-- household-level resources shared across all children of a family, so they get
-- organization_id instead. The legacy PIN-login `users` table also gets
-- organization_id so the PIN JWT can carry it (see routes/auth.ts +
-- middleware/auth.ts changes shipped alongside this migration).
--
-- organization_id is added to the "root" tables that routes query directly by
-- WHERE/filter (not to child/line-item tables like receta_items,
-- supermercado_cycle_items, supermercado_receipt_items,
-- supermercado_invoice_items — those are scoped transitively via a JOIN to
-- their parent's organization_id).
--
-- Every existing row (single-household production data today) is backfilled to
-- one default organization so nothing breaks for the current family.

-- 1. Ensure a default organization exists to backfill into.
INSERT INTO `organization` (`id`, `name`, `slug`, `createdAt`)
SELECT 'default-org-chichirutinas', 'Familia', 'default', NOW()
WHERE NOT EXISTS (SELECT 1 FROM `organization` LIMIT 1);

SET @default_org_id = (SELECT id FROM `organization` ORDER BY createdAt ASC LIMIT 1);

-- 2. Legacy PIN-auth users table.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER child_id;

UPDATE users SET organization_id = @default_org_id WHERE organization_id IS NULL;

-- 3. children (bridge column already added in 002_better_auth.sql, just backfill).
UPDATE children SET organization_id = @default_org_id WHERE organization_id IS NULL;

-- 4. Recetas tables (actual names per create_recetas_tables.sql).
ALTER TABLE receta_ingredientes_catalogo
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE receta_ingredientes_aliases
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE recetas
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE menu_semanal
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;

UPDATE receta_ingredientes_catalogo SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE receta_ingredientes_aliases SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE recetas SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE menu_semanal SET organization_id = @default_org_id WHERE organization_id IS NULL;

-- 5. Supermercado root tables (actual names per create_supermercado_tables.sql /
--    create_product_variants_table.sql / create_supermercado_invoices.sql).
ALTER TABLE supermercado_cycles
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE supermercado_products
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE supermercado_product_variants
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE supermercado_sections
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE supermercado_invoices
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;

UPDATE supermercado_cycles SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE supermercado_products SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE supermercado_product_variants SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE supermercado_sections SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE supermercado_invoices SET organization_id = @default_org_id WHERE organization_id IS NULL;

-- 6. Stages + browser sessions.
ALTER TABLE supermercado_stages
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;
ALTER TABLE browser_sessions
  ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL AFTER id;

UPDATE supermercado_stages SET organization_id = @default_org_id WHERE organization_id IS NULL;
UPDATE browser_sessions SET organization_id = @default_org_id WHERE organization_id IS NULL;

-- NOTE: columns are intentionally left nullable (no NOT NULL / FK constraint yet)
-- so this migration is safe to run without coordinating an exact-same-instant
-- code deploy. Once application code has been deployed and verified to always
-- write organization_id on new rows, a follow-up migration should add
-- `NOT NULL` + `FOREIGN KEY (organization_id) REFERENCES organization(id)`.
