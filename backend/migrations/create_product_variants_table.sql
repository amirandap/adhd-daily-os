-- =====================================================
-- Migration: Crear tabla de variantes de productos
-- Fecha: 2026-02-27
-- Propósito: Separar productos genéricos de variantes específicas
--
-- ANTES: supermercado_products mezclaba genéricos + variantes
-- DESPUÉS:
--   - supermercado_products: solo productos genéricos (Leche evaporada)
--   - supermercado_product_variants: variantes específicas (Carnation 410ml, barcode 123)
-- =====================================================

-- ==============================
-- TABLA DE VARIANTES
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_product_variants (
  id               INT            AUTO_INCREMENT PRIMARY KEY,
  product_id       INT            NOT NULL        COMMENT 'FK al producto genérico',
  
  -- Tamaño del empaque / unidad de venta
  pack_size             DECIMAL(10,3)  NULL        COMMENT 'Tamaño del envase (ej: 425 para 425gr)',
  pack_size_unit        VARCHAR(20)    NULL        COMMENT 'Unidad normalizada: g, kg, ml, l, unidad',
  pack_size_base_value  DECIMAL(12,4)  NULL        COMMENT 'Valor convertido a unidad base (g o ml)',
  pack_size_base_unit   VARCHAR(5)     NULL        COMMENT 'Unidad base: g o ml',
  
  -- Precio y tienda preferida
  max_price        DECIMAL(10,2)  NULL        COMMENT 'Precio máximo esperado',
  preferred_store  VARCHAR(150)   NULL        COMMENT 'Tienda donde se compra habitualmente',
  
  -- Códigos de barras (JSON array de objetos {code, brand})
  barcodes         JSON           NULL        COMMENT 'Array de {code, brand}',
  
  -- Metadata
  active           TINYINT(1)     NOT NULL DEFAULT 1,
  created_at       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  
  -- Índices
  INDEX idx_product_id (product_id),
  INDEX idx_active (active),
  INDEX idx_pack_base (pack_size_base_unit, pack_size_base_value),
  
  -- FK
  CONSTRAINT fk_variant_product
    FOREIGN KEY (product_id) REFERENCES supermercado_products(id) ON DELETE CASCADE
    
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- MIGRAR DATOS EXISTENTES
-- ==============================
-- Por cada producto genérico actual, crear UNA variante "default"
-- que mantenga los valores de pack_size/barcode/etc.

INSERT INTO supermercado_product_variants 
  (product_id, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, 
   barcodes, preferred_store, max_price, active)
SELECT 
  id,                       -- product_id
  pack_size,                -- copiar pack_size
  pack_size_unit,           -- copiar pack_size_unit
  pack_size_base_value,     -- copiar base value
  pack_size_base_unit,      -- copiar base unit
  barcodes,                 -- copiar barcodes JSON
  preferred_store,          -- copiar preferred_store
  max_price,                -- copiar max_price (ya existe en products)
  active                    -- copiar active
FROM supermercado_products
WHERE NOT EXISTS (
  SELECT 1 FROM supermercado_product_variants spv WHERE spv.product_id = supermercado_products.id
);

-- ==============================
-- AGREGAR COLUMNA variant_id A TABLAS RELACIONADAS
-- ==============================

-- 1. supermercado_invoice_items: parseo de facturas PDF
ALTER TABLE supermercado_invoice_items
  ADD COLUMN variant_id INT NULL AFTER product_id,
  ADD INDEX idx_variant_id (variant_id),
  ADD CONSTRAINT fk_inv_item_variant
    FOREIGN KEY (variant_id) REFERENCES supermercado_product_variants(id) ON DELETE SET NULL;

-- Migrar datos: product_id → variant_id (usando la variante default del producto)
UPDATE supermercado_invoice_items sii
  INNER JOIN supermercado_product_variants spv ON spv.product_id = sii.product_id
SET sii.variant_id = spv.id
WHERE sii.product_id IS NOT NULL
  AND sii.variant_id IS NULL;

-- 2. supermercado_cycle_items: lista de compras
ALTER TABLE supermercado_cycle_items
  ADD COLUMN variant_id INT NULL AFTER product_id,
  ADD INDEX idx_variant_id (variant_id),
  ADD CONSTRAINT fk_cycle_item_variant
    FOREIGN KEY (variant_id) REFERENCES supermercado_product_variants(id) ON DELETE CASCADE;

-- Migrar datos
UPDATE supermercado_cycle_items sci
  INNER JOIN supermercado_product_variants spv ON spv.product_id = sci.product_id
SET sci.variant_id = spv.id
WHERE sci.variant_id IS NULL;

-- 3. supermercado_receipt_items: recibos/auditoría
ALTER TABLE supermercado_receipt_items
  ADD COLUMN variant_id INT NULL AFTER product_id,
  ADD INDEX idx_variant_id (variant_id),
  ADD CONSTRAINT fk_receipt_item_variant
    FOREIGN KEY (variant_id) REFERENCES supermercado_product_variants(id) ON DELETE CASCADE;

-- Migrar datos
UPDATE supermercado_receipt_items sri
  INNER JOIN supermercado_product_variants spv ON spv.product_id = sri.product_id
SET sri.variant_id = spv.id
WHERE sri.variant_id IS NULL;

-- ==============================
-- NOTA: NO SE ELIMINAN COLUMNAS AÚN
-- ==============================
-- En una segunda fase (después de actualizar backend):
--   1. Cambiar código para usar variant_id en vez de product_id
--   2. Eliminar columnas pack_size, barcodes, etc. de supermercado_products
--   3. Eventualmente hacer variant_id NOT NULL y eliminar product_id de las tablas hijas
--
-- Por ahora: ambas columnas coexisten para permitir rollback seguro.

