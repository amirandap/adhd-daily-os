-- Script para inspeccionar y mejorar datos de variantes
-- Fecha: 2026-02-27
-- 
-- Este script ayuda a:
-- 1. Ver variantes sin brand
-- 2. Ver variantes sin barcode
-- 3. Ver variantes que necesitan nombres más específicos
-- 4. Plantillas de UPDATE para mejorar los datos

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. INSPECCIÓN DE DATOS
-- ═══════════════════════════════════════════════════════════════════════════

-- Ver todas las variantes con productos y secciones
SELECT 
  spv.id AS variant_id,
  sp.id AS product_id,
  sp.name AS product_name,
  s.name AS section_name,
  spv.name AS variant_name,
  spv.brand,
  spv.barcode,
  CONCAT_WS(' ', spv.pack_size, spv.pack_size_unit) AS pack_info,
  spv.preferred_store,
  spv.max_price
FROM supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
JOIN supermercado_sections s ON s.id = sp.section_id
WHERE spv.active = 1
ORDER BY s.sort_order, sp.sort_order, spv.name;

-- Estadísticas de completitud de datos
SELECT 
  COUNT(*) AS total_variants,
  SUM(CASE WHEN brand IS NOT NULL THEN 1 ELSE 0 END) AS with_brand,
  SUM(CASE WHEN barcode IS NOT NULL THEN 1 ELSE 0 END) AS with_barcode,
  SUM(CASE WHEN pack_size IS NOT NULL THEN 1 ELSE 0 END) AS with_pack_size,
  SUM(CASE WHEN max_price IS NOT NULL THEN 1 ELSE 0 END) AS with_max_price,
  SUM(CASE WHEN preferred_store IS NOT NULL THEN 1 ELSE 0 END) AS with_preferred_store
FROM supermercado_product_variants
WHERE active = 1;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. VARIANTES QUE NECESITAN ATENCIÓN
-- ═══════════════════════════════════════════════════════════════════════════

-- Variantes sin marca (todas actualmente)
SELECT 
  spv.id,
  sp.name AS product_name,
  spv.name AS variant_name,
  spv.barcode,
  '-- Agregar marca:' AS action,
  CONCAT('UPDATE supermercado_product_variants SET brand = ''MARCA_AQUI'' WHERE id = ', spv.id, ';') AS sql_template
FROM supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
WHERE spv.brand IS NULL AND spv.active = 1
ORDER BY sp.name;

-- Variantes sin código de barras (36 de 37)
SELECT 
  spv.id,
  sp.name AS product_name,
  spv.name AS variant_name,
  spv.brand,
  '-- Agregar barcode:' AS action,
  CONCAT('UPDATE supermercado_product_variants SET barcode = ''', 'CODIGO_AQUI', ''' WHERE id = ', spv.id, ';') AS sql_template
FROM supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
WHERE spv.barcode IS NULL AND spv.active = 1
ORDER BY sp.name;

-- Variantes cuyo nombre es idéntico al producto (poco específico)
SELECT 
  spv.id,
  sp.name AS product_name,
  spv.name AS variant_name,
  spv.brand,
  spv.pack_size,
  spv.pack_size_unit,
  '-- Mejorar nombre:' AS action,
  CONCAT(
    'UPDATE supermercado_product_variants SET name = ''',
    sp.name, 
    CASE 
      WHEN spv.pack_size IS NOT NULL THEN CONCAT(' ', spv.pack_size, spv.pack_size_unit)
      ELSE ' ESPECIFICAR_TAMAÑO'
    END,
    ''' WHERE id = ', 
    spv.id, 
    ';'
  ) AS sql_template
FROM supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
WHERE spv.name = sp.name AND spv.active = 1
ORDER BY sp.name;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. PLANTILLAS DE UPDATE
-- ═══════════════════════════════════════════════════════════════════════════

-- Ejemplo: Actualizar variante de Leche evaporada
-- UPDATE supermercado_product_variants 
-- SET 
--   name = 'Carnation 410ml',
--   brand = 'Carnation',
--   barcode = '7501234567890',
--   pack_size = 410,
--   pack_size_unit = 'ml',
--   max_price = 45.50,
--   preferred_store = 'La Sirena'
-- WHERE id = 1;

-- Ejemplo: Actualizar múltiples variantes por producto
-- UPDATE supermercado_product_variants spv
-- JOIN supermercado_products sp ON sp.id = spv.product_id
-- SET spv.brand = 'MARCA_GENERICA'
-- WHERE sp.name = 'Nombre del Producto' AND spv.brand IS NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. CREAR VARIANTES ADICIONALES PARA PRODUCTOS CON MÚLTIPLES PRESENTACIONES
-- ═══════════════════════════════════════════════════════════════════════════

-- Ejemplo: Producto "Leche evaporada" tiene Carnation, Nestle, Clover
-- 
-- Primero crear las variantes:
-- INSERT INTO supermercado_product_variants 
--   (product_id, name, brand, barcode, pack_size, pack_size_unit, active)
-- VALUES 
--   (1, 'Carnation 410ml', 'Carnation', '7501234567890', 410, 'ml', 1),
--   (1, 'Nestle 387ml', 'Nestle', '7501234567891', 387, 'ml', 1),
--   (1, 'Clover 410ml', 'Clover', '7501234567892', 410, 'ml', 1);
--
-- Luego establecer la preferida (la más común o más barata):
-- UPDATE supermercado_products 
-- SET preferred_variant_id = (
--   SELECT id FROM supermercado_product_variants 
--   WHERE product_id = 1 AND brand = 'Carnation' LIMIT 1
-- )
-- WHERE id = 1;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. VERIFICACIÓN POST-ACTUALIZACIÓN
-- ═══════════════════════════════════════════════════════════════════════════

-- Ver progreso de completitud después de updates
SELECT 
  s.name AS section_name,
  sp.name AS product_name,
  COUNT(spv.id) AS num_variants,
  SUM(CASE WHEN spv.brand IS NOT NULL THEN 1 ELSE 0 END) AS variants_with_brand,
  SUM(CASE WHEN spv.barcode IS NOT NULL THEN 1 ELSE 0 END) AS variants_with_barcode,
  GROUP_CONCAT(DISTINCT spv.brand ORDER BY spv.brand SEPARATOR ', ') AS brands_available
FROM supermercado_products sp
JOIN supermercado_sections s ON s.id = sp.section_id
LEFT JOIN supermercado_product_variants spv ON spv.product_id = sp.id AND spv.active = 1
WHERE sp.active = 1
GROUP BY sp.id, sp.name, s.name, s.sort_order
ORDER BY s.sort_order, sp.sort_order;

-- Ver productos sin variante preferida configurada
SELECT 
  sp.id,
  sp.name,
  sp.preferred_variant_id,
  COUNT(spv.id) AS num_variants
FROM supermercado_products sp
LEFT JOIN supermercado_product_variants spv ON spv.product_id = sp.id AND spv.active = 1
WHERE sp.active = 1 AND sp.preferred_variant_id IS NULL
GROUP BY sp.id, sp.name, sp.preferred_variant_id;
