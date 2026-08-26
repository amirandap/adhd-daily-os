-- 009_registro_incidentes.sql
-- Recovers the "Registro de Incidentes" feature (behavioral incident log for
-- Chichi) as a real MySQL table + backend route. The original Oct 2025
-- implementation (src/components/IncidentReportForm.tsx) posted straight
-- from the browser to Airtable with a hardcoded API token; it was deleted in
-- Feb 2026 (commit ac69fb1) specifically for that leaked credential, and the
-- `TABLES.REGISTRO_INCIDENTES` constant in mysql.ts was left dangling with no
-- table behind it. This migration + the accompanying route give it a proper
-- child-scoped, multi-tenant home like every other resource in this app.
--
-- Array-shaped fields (checkbox groups in the form) are stored as JSON,
-- matching the existing `barcodes JSON` precedent in
-- supermercado_products/product_variants — the route JSON.stringify/parse's
-- them at the boundary, same as rewards.ts does for `ha_action`.

-- A `registro_incidentes` table already exists in prod, but as an empty
-- (0 rows, verified before writing this migration) incompatible stub from an
-- earlier abandoned attempt (id/timestamp/tipo/descripcion, no child_id, no
-- FK, none of the form's fields). Nothing in the codebase reads or writes
-- it — safe to replace.
DROP TABLE IF EXISTS registro_incidentes;

CREATE TABLE IF NOT EXISTS registro_incidentes (
  id VARCHAR(36) PRIMARY KEY,
  child_id BIGINT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  hora_inicio TIME NOT NULL,
  duracion INT DEFAULT NULL,
  lugar VARCHAR(50) DEFAULT NULL,
  personas_presentes JSON DEFAULT NULL,
  actividad_antes TEXT,
  disparador TEXT,
  descripcion_comportamiento TEXT NOT NULL,
  emociones_observadas JSON DEFAULT NULL,
  intensidad TINYINT DEFAULT NULL,
  pudo_comunicar VARCHAR(20) DEFAULT NULL,
  comunicacion_detalle TEXT,
  estrategias_usadas JSON DEFAULT NULL,
  eficacia_estrategia VARCHAR(30) DEFAULT NULL,
  intervencion_disciplinaria TEXT,
  consecuencia_inmediata TEXT,
  lesion_dano VARCHAR(10) DEFAULT NULL,
  descripcion_lesion TEXT,
  testigos_externos TEXT,
  factor_fisico JSON DEFAULT NULL,
  notas_adicionales TEXT,
  acciones_seguimiento JSON DEFAULT NULL,
  detalle_accion TEXT,
  responsable VARCHAR(255) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE,
  INDEX idx_registro_incidentes_child_fecha (child_id, fecha DESC)
) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- ENGINE=InnoDB is explicit (not implied) because this server's
-- @@default_storage_engine is MyISAM, which silently ignores FOREIGN KEY
-- clauses instead of erroring — the first apply of this migration landed as
-- MyISAM with no FK enforced until this was caught and fixed.
