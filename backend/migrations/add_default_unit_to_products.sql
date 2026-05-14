-- Migration: Add default_unit column to supermercado_products
-- Stores the typical unit of measure for a product (uni, lb, kg, oz, ml, etc.)
-- Used by the invoice parser to keep purchasing units consistent.

SET @col_exists = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME   = 'supermercado_products'
    AND COLUMN_NAME  = 'default_unit'
);

SET @stmt = IF(@col_exists = 0,
  'ALTER TABLE supermercado_products ADD COLUMN default_unit VARCHAR(20) NULL AFTER default_quantity',
  'SELECT "default_unit already exists" AS info'
);

PREPARE q FROM @stmt; EXECUTE q; DEALLOCATE PREPARE q;
