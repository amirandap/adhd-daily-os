-- Ejemplos de actualización de variantes con datos reales
-- Ejecutar sección por sección según se vayan identificando los IDs correctos

-- ═══════════════════════════════════════════════════════════════════════════
-- PASO 1: Inspeccionar datos actuales
-- ═══════════════════════════════════════════════════════════════════════════
-- Ejecutar primero el script inspect_and_improve_variants.sql para ver
-- qué variantes existen y cuáles necesitan actualización

-- ═══════════════════════════════════════════════════════════════════════════
-- PASO 2: Ejemplos de actualización de datos
-- ═══════════════════════════════════════════════════════════════════════════

-- IMPORTANTE: Reemplazar los IDs con los IDs reales de tu base de datos
-- Los IDs aquí son solo ejemplos

-- Ejemplo: Leche evaporada
UPDATE supermercado_product_variants 
SET 
  name = 'Carnation 410ml',
  brand = 'Carnation',
  pack_size = 410,
  pack_size_unit = 'ml',
  pack_size_base_value = 410,
  pack_size_base_unit = 'ml'
WHERE product_id = (SELECT id FROM supermercado_products WHERE name LIKE '%Leche evaporada%' LIMIT 1)
  AND id = (SELECT MIN(id) FROM supermercado_product_variants WHERE product_id = (SELECT id FROM supermercado_products WHERE name LIKE '%Leche evaporada%' LIMIT 1));

-- Ejemplo: Pollo
UPDATE supermercado_product_variants 
SET 
  name = 'Pechuga marinada',
  brand = 'Induveca',
  pack_size = 1,
  pack_size_unit = 'unidad'
WHERE product_id IN (SELECT id FROM supermercado_products WHERE name LIKE '%Pechuga%' OR name LIKE '%Pollo%');

-- Ejemplo: Carne molida
UPDATE supermercado_product_variants 
SET 
  name = 'Carne molida 80/20',
  pack_size = 1,
  pack_size_unit = 'lb'
WHERE product_id IN (SELECT id FROM supermercado_products WHERE name LIKE '%Carne molida%');

-- Ejemplo: Productos con marcas conocidas en RD
-- Arroz
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'La Garza',
  spv.name = CONCAT(sp.name, ' 5lb')
WHERE sp.name LIKE '%Arroz%' AND spv.brand IS NULL;

-- Pasta
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Ranchera',
  spv.pack_size = 454,
  spv.pack_size_unit = 'g'
WHERE sp.name LIKE '%Pasta%' OR sp.name LIKE '%Espagueti%' AND spv.brand IS NULL;

-- Habichuelas
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'La Famosa',
  spv.pack_size = 425,
  spv.pack_size_unit = 'g'
WHERE (sp.name LIKE '%Habichuela%' OR sp.name LIKE '%Frijol%') AND spv.brand IS NULL;

-- Aceite
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Mazola',
  spv.pack_size = 1,
  spv.pack_size_unit = 'l'
WHERE sp.name LIKE '%Aceite%' AND spv.brand IS NULL;

-- Leche líquida
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Rica',
  spv.pack_size = 946,
  spv.pack_size_unit = 'ml'
WHERE sp.name LIKE '%Leche%' AND sp.name NOT LIKE '%evaporada%' AND spv.brand IS NULL;

-- Huevos
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Freshmart',
  spv.name = 'Huevos 12 unidades',
  spv.pack_size = 12,
  spv.pack_size_unit = 'unidad'
WHERE sp.name LIKE '%Huevo%' AND spv.brand IS NULL;

-- Pan
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'PanRico',
  spv.pack_size = 1,
  spv.pack_size_unit = 'unidad'
WHERE sp.name LIKE '%Pan%' AND spv.brand IS NULL;

-- Papel higiénico
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Charmin',
  spv.name = 'Papel higiénico 4 rollos',
  spv.pack_size = 4,
  spv.pack_size_unit = 'unidad'
WHERE sp.name LIKE '%Papel%' AND (sp.name LIKE '%higiénico%' OR sp.name LIKE '%baño%') AND spv.brand IS NULL;

-- Detergente
UPDATE supermercado_product_variants spv
JOIN supermercado_products sp ON sp.id = spv.product_id
SET 
  spv.brand = 'Tide',
  spv.pack_size = 2,
  spv.pack_size_unit = 'kg'
WHERE sp.name LIKE '%Detergente%' AND spv.brand IS NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- PASO 3: Crear variantes adicionales (cuando un producto tiene múltiples marcas)
-- ═══════════════════════════════════════════════════════════════════════════

-- Ejemplo: Agregar variantes adicionales de leche evaporada
-- (Carnation, Nestle, Clover son las 3 marcas principales en RD)

-- Primero verificar cuántas variantes tiene el producto
SELECT sp.id, sp.name, COUNT(spv.id) as num_variants
FROM supermercado_products sp
LEFT JOIN supermercado_product_variants spv ON spv.product_id = sp.id
WHERE sp.name LIKE '%Leche evaporada%'
GROUP BY sp.id, sp.name;

-- Si solo tiene 1 variante, crear las otras 2:
-- INSERT INTO supermercado_product_variants 
--   (product_id, name, brand, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, active)
-- SELECT 
--   id as product_id,
--   'Nestle 387ml' as name,
--   'Nestle' as brand,
--   387 as pack_size,
--   'ml' as pack_size_unit,
--   387 as pack_size_base_value,
--   'ml' as pack_size_base_unit,
--   1 as active
-- FROM supermercado_products 
-- WHERE name LIKE '%Leche evaporada%';

-- INSERT INTO supermercado_product_variants 
--   (product_id, name, brand, pack_size, pack_size_unit, pack_size_base_value, pack_size_base_unit, active)
-- SELECT 
--   id as product_id,
--   'Clover 410ml' as name,
--   'Clover' as brand,
--   410 as pack_size,
--   'ml' as pack_size_unit,
--   410 as pack_size_base_value,
--   'ml' as pack_size_base_unit,
--   1 as active
-- FROM supermercado_products 
-- WHERE name LIKE '%Leche evaporada%';

-- ═══════════════════════════════════════════════════════════════════════════
-- PASO 4: Actualizar preferred_variant_id después de crear variantes
-- ═══════════════════════════════════════════════════════════════════════════

-- Establecer Carnation como preferida para leche evaporada (más común/barata)
UPDATE supermercado_products 
SET preferred_variant_id = (
  SELECT spv.id 
  FROM supermercado_product_variants spv 
  WHERE spv.product_id = supermercado_products.id 
    AND spv.brand = 'Carnation' 
  LIMIT 1
)
WHERE name LIKE '%Leche evaporada%';

-- Para productos sin marca específica, usar la primera variante
UPDATE supermercado_products sp
SET preferred_variant_id = (
  SELECT MIN(spv.id) 
  FROM supermercado_product_variants spv 
  WHERE spv.product_id = sp.id
)
WHERE preferred_variant_id IS NULL 
  AND EXISTS (
    SELECT 1 FROM supermercado_product_variants spv2 
    WHERE spv2.product_id = sp.id
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- PASO 5: Verificación final
-- ═══════════════════════════════════════════════════════════════════════════

-- Ver todas las variantes con sus datos completos
SELECT 
  s.name AS section,
  sp.name AS product,
  sp.preferred_variant_id,
  spv.id AS variant_id,
  spv.name AS variant_name,
  spv.brand,
  CONCAT(spv.pack_size, ' ', spv.pack_size_unit) AS package,
  CASE WHEN sp.preferred_variant_id = spv.id THEN '⭐' ELSE '' END AS is_preferred
FROM supermercado_products sp
JOIN supermercado_sections s ON s.id = sp.section_id
LEFT JOIN supermercado_product_variants spv ON spv.product_id = sp.id
WHERE sp.active = 1
ORDER BY s.sort_order, sp.sort_order, spv.id;

-- Productos que aún necesitan atención
SELECT 
  sp.id,
  sp.name,
  COUNT(spv.id) as num_variants,
  SUM(CASE WHEN spv.brand IS NOT NULL THEN 1 ELSE 0 END) as variants_with_brand
FROM supermercado_products sp
LEFT JOIN supermercado_product_variants spv ON spv.product_id = sp.id
WHERE sp.active = 1
GROUP BY sp.id, sp.name
HAVING variants_with_brand = 0;
