-- Multi-tenant completion: table-wide UNIQUE constraints found by the audit
-- track that would collide the moment a second organization uses these
-- features (e.g. two households both naming a stage "DRAFT", or both
-- wanting a Monday-breakfast recipe). Widens each to a composite key
-- including organization_id, scoping uniqueness per household instead of
-- globally. Safe to re-run — DROP/ADD guarded by existence checks.
--
-- browser_sessions.fingerprint is included for defense-in-depth even though
-- fingerprints are client-generated UUIDs (cross-org collision is
-- astronomically unlikely in practice, unlike the human-chosen names below).

-- 1. supermercado_stages.name
ALTER TABLE supermercado_stages DROP INDEX IF EXISTS `name`;
ALTER TABLE supermercado_stages ADD UNIQUE KEY uq_org_name (organization_id, name);

-- 2. browser_sessions.fingerprint
ALTER TABLE browser_sessions DROP INDEX IF EXISTS `fingerprint`;
ALTER TABLE browser_sessions ADD UNIQUE KEY uq_org_fingerprint (organization_id, fingerprint);

-- 3. receta_ingredientes_catalogo.nombre
ALTER TABLE receta_ingredientes_catalogo DROP INDEX IF EXISTS uq_nombre;
ALTER TABLE receta_ingredientes_catalogo ADD UNIQUE KEY uq_org_nombre (organization_id, nombre);

-- 4. receta_ingredientes_aliases.alias
ALTER TABLE receta_ingredientes_aliases DROP INDEX IF EXISTS uq_alias;
ALTER TABLE receta_ingredientes_aliases ADD UNIQUE KEY uq_org_alias (organization_id, alias);

-- 5. menu_semanal (semana_inicio, dia_semana, turno)
ALTER TABLE menu_semanal DROP INDEX IF EXISTS uq_menu_slot;
ALTER TABLE menu_semanal ADD UNIQUE KEY uq_org_menu_slot (organization_id, semana_inicio, dia_semana, turno);
