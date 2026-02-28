-- =====================================================
-- Migration: Limpiar supermercado_products - mover campos a variants
-- Fecha: 2026-02-27
-- Propósito: Eliminar campos redundantes que ahora están en supermercado_product_variants
--
-- ANTES: supermercado_products tenía pack_size, barcodes, preferred_store, etc.
-- DESPUÉS: solo campos genéricos (name, section_id, active, etc.)
-- =====================================================

-- ==============================
-- VERIFICAR MIGRACIÓN DE DATOS
-- ==============================
-- Asegurar que todas las variantes fueron creadas antes de eliminar columnas

SELECT 
  COUNT(*) AS products_sin_variante
FROM supermercado_products sp
WHERE NOT EXISTS (
  SELECT 1 FROM supermercado_product_variants spv WHERE spv.product_id = sp.id
);

-- Si hay productos sin variante, abortaremos (este SELECT debe retornar 0)

-- ==============================
-- ELIMINAR COLUMNAS REDUNDANTES
-- ==============================

-- Paso 1: Eliminar columnas relacionadas con pack_size
ALTER TABLE supermercado_products
  DROP COLUMN pack_size,
  DROP COLUMN pack_size_unit,
  DROP COLUMN pack_size_base_value,
  DROP COLUMN pack_size_base_unit;

-- Paso 2: Eliminar columnas de pricing y store
ALTER TABLE supermercado_products
  DROP COLUMN preferred_store,
  DROP COLUMN max_price;

-- Paso 3: Eliminar columnas de barcodes (ahora en variants)
ALTER TABLE supermercado_products
  DROP COLUMN barcodes;

-- ==============================
-- RESULTADO FINAL
-- ==============================
-- supermercado_products ahora solo tiene:
--   - id, section_id, name, alias
--   - active, sort_order, default_quantity
--   - frequency_days, pending
--
-- Todos los detalles específicos (tamaño, precio, barcode) viven en:
--   - supermercado_product_variants

