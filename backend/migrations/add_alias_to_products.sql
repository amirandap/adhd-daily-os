-- Migration: Agregar alias a productos del supermercado
-- Fecha: 2026-02-25
-- Propósito: Nombre alternativo con el que el proveedor conoce el producto

SET @col_alias = (SELECT COUNT(*) 
                  FROM INFORMATION_SCHEMA.COLUMNS 
                  WHERE TABLE_SCHEMA = 'chichirutinas' 
                  AND TABLE_NAME = 'supermercado_products' 
                  AND COLUMN_NAME = 'alias');

SET @sql_alias = IF(@col_alias = 0, 
  'ALTER TABLE supermercado_products ADD COLUMN alias VARCHAR(150) NULL AFTER name',
  'SELECT "Column alias already exists" AS Info');

PREPARE stmt FROM @sql_alias;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
