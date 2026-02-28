-- =====================================================
-- Migration: Refactorizar estructura products/variants
-- Fecha: 2026-02-27
-- Propósito: Mejorar relación entre productos genéricos y variantes
--
-- CAMBIOS:
--   supermercado_products:
--     - Eliminar 'alias' (redundante)
--     + Agregar 'preferred_variant_id' (FK a variants - cuál comprar por defecto)
--
--   supermercado_product_variants:
--     + Agregar 'name' (nombre específico: "Carnation 410ml")
--     + Agregar 'brand' (marca: "Carnation")
--     ~ Cambiar 'barcodes' JSON → 'barcode' VARCHAR (un barcode por variante)
-- =====================================================

-- ==============================
-- PASO 1: ACTUALIZAR VARIANTS
-- ==============================

-- Agregar columnas name y brand
ALTER TABLE supermercado_product_variants
  ADD COLUMN name VARCHAR(200) NULL AFTER product_id,
  ADD COLUMN brand VARCHAR(100) NULL AFTER name;

-- Migrar datos: copiar el nombre del producto como nombre de variante temporal
UPDATE supermercado_product_variants spv
  INNER JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.name = sp.name,
  spv.brand = NULL;  -- Se llenará manualmente después

-- Agregar nueva columna barcode (singular) para reemplazar barcodes (plural JSON)
ALTER TABLE supermercado_product_variants
  ADD COLUMN barcode VARCHAR(50) NULL AFTER brand,
  ADD INDEX idx_barcode (barcode);

-- Migrar barcodes: extraer el primer barcode del JSON array (si existe)
-- Nota: En MariaDB/MySQL puedes usar JSON_EXTRACT
UPDATE supermercado_product_variants
SET barcode = JSON_UNQUOTE(JSON_EXTRACT(barcodes, '$[0].code'))
WHERE barcodes IS NOT NULL 
  AND JSON_VALID(barcodes)
  AND JSON_LENGTH(barcodes) > 0;

-- Eliminar columna barcodes antigua (ahora usamos barcode singular)
ALTER TABLE supermercado_product_variants
  DROP COLUMN barcodes;

-- ==============================
-- PASO 2: ACTUALIZAR PRODUCTS
-- ==============================

-- Agregar columna preferred_variant_id (nullable por ahora)
ALTER TABLE supermercado_products
  ADD COLUMN preferred_variant_id INT NULL AFTER frequency_days,
  ADD INDEX idx_preferred_variant (preferred_variant_id);

-- Establecer la primera variante de cada producto como preferida por defecto
UPDATE supermercado_products sp
  INNER JOIN (
    SELECT product_id, MIN(id) AS first_variant_id
    FROM supermercado_product_variants
    GROUP BY product_id
  ) first_variants ON first_variants.product_id = sp.id
SET sp.preferred_variant_id = first_variants.first_variant_id;

-- Agregar FK constraint (después de poblar datos)
ALTER TABLE supermercado_products
  ADD CONSTRAINT fk_product_preferred_variant
    FOREIGN KEY (preferred_variant_id) 
    REFERENCES supermercado_product_variants(id) 
    ON DELETE SET NULL;

-- Eliminar columna alias (ya no se usa)
ALTER TABLE supermercado_products
  DROP COLUMN alias;

-- ==============================
-- RESULTADO FINAL
-- ==============================
-- supermercado_products:
--   - id, section_id, name
--   - active, sort_order, default_quantity
--   - frequency_days, preferred_variant_id, pending
--
-- supermercado_product_variants:
--   - id, product_id
--   - name, brand, barcode
--   - pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit
--   - max_price, preferred_store
--   - active, created_at, updated_at

