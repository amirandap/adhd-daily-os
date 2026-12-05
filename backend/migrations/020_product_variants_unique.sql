-- 020_product_variants_unique.sql
-- Run AFTER: 018; needs supermercado_product_variants with a `barcode` column
--            (refactor_products_and_variants_structure.sql). No depende de 019.
--
-- Agrega UNIQUE (product_id, barcode) a supermercado_product_variants.
-- findOrCreateVariant ya serializa con un lock transaccional, pero el esquema no
-- impedia duplicados creados por otras vías. Varios NULL en `barcode` SON válidos
-- (MySQL/MariaDB permiten múltiples NULL en un índice UNIQUE).
--
-- NO borra datos. PASOS (a mano):
--   1. Backup:  cd backend && npm run mysql:backup
--   2. Ejecutar la consulta de PRE-CHECK de abajo. Si devuelve filas, hay duplicados:
--      resolverlos a mano (fusionar receipt_items/price history a la variante que se
--      conserva y desactivar/borrar las demás) y repetir hasta que devuelva 0 filas.
--   3. Ejecutar el ALTER TABLE. Si aún quedan duplicados FALLARÁ con
--      "ERROR 1062 Duplicate entry" (falla fuerte a propósito, sin cambios en los datos).
--
-- El código tolera ambos estados (con y sin esta migración): ante ER_DUP_ENTRY
-- reutiliza la variante existente.

-- PRE-CHECK (solo lectura; ejecutar y revisar antes del ALTER):
--
-- SELECT product_id, barcode, COUNT(*) AS n, GROUP_CONCAT(id ORDER BY id) AS variant_ids,
--        GROUP_CONCAT(active ORDER BY id) AS active_flags
--   FROM supermercado_product_variants
--  WHERE barcode IS NOT NULL AND barcode <> ''
--  GROUP BY product_id, barcode
-- HAVING COUNT(*) > 1;
--
-- Nota: barcodes vacíos ('') también cuentan como duplicados; normalizarlos a NULL primero:
--   UPDATE supermercado_product_variants SET barcode = NULL WHERE barcode = '';

ALTER TABLE supermercado_product_variants
  ADD UNIQUE KEY uq_variant_product_barcode (product_id, barcode);

-- Opcional (NO incluido): unicidad por empaque (product_id, pack_size, pack_size_unit).
-- Dos marcas distintas sin barcode pueden compartir tamaño legítimamente, por eso no se impone.
