-- =====================================================
-- Migration: Agregar tienda preferida y precio máximo a productos
-- Fecha: 2026-02-25
-- Propósito: Permitir agrupar productos por supermercado preferido
--            en la vista de la asistente (modo pedido)
-- =====================================================

-- Agregar preferred_store si no existe
SET @col_store = (SELECT COUNT(*) 
                  FROM INFORMATION_SCHEMA.COLUMNS 
                  WHERE TABLE_SCHEMA = 'chichirutinas' 
                  AND TABLE_NAME = 'supermercado_products' 
                  AND COLUMN_NAME = 'preferred_store');

SET @sql_store = IF(@col_store = 0, 
  'ALTER TABLE supermercado_products ADD COLUMN preferred_store VARCHAR(150) NULL AFTER frequency_days',
  'SELECT "Column preferred_store already exists" AS Info');

PREPARE stmt FROM @sql_store;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Agregar max_price si no existe
SET @col_price = (SELECT COUNT(*) 
                  FROM INFORMATION_SCHEMA.COLUMNS 
                  WHERE TABLE_SCHEMA = 'chichirutinas' 
                  AND TABLE_NAME = 'supermercado_products' 
                  AND COLUMN_NAME = 'max_price');

SET @sql_price = IF(@col_price = 0, 
  'ALTER TABLE supermercado_products ADD COLUMN max_price DECIMAL(10,2) NULL AFTER preferred_store',
  'SELECT "Column max_price already exists" AS Info');

PREPARE stmt FROM @sql_price;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar resultado
SELECT id, name, preferred_store, max_price
FROM supermercado_products
ORDER BY sort_order
LIMIT 5;
