-- =====================================================
-- Migration: Eliminar columna `unit` - usar pack_size_unit con "unidad"
-- Fecha: 2026-02-27
-- Propósito: Simplificar modelo - todo producto usa pack_size + pack_size_unit
--            "unidad" sirve para contar items empaquetados (4 rollos, 2 cajas, etc.)
--
-- Antes:  quantity=4, unit=uni, pack_size=NULL
-- Después: quantity=1, pack_size=4, pack_size_unit="unidad"
-- =====================================================

-- Paso 1: Migrar datos existentes si tienen `unit` pero no pack_size
-- (Asumir que `unit` estaba siendo usado como "unidades")
UPDATE supermercado_invoice_items
SET 
  pack_size = quantity,
  pack_size_unit = 'unidad'
WHERE 
  unit IS NOT NULL 
  AND pack_size IS NULL
  AND unit IN ('uni', 'unidad', 'unit', 'und');

-- Paso 2: Migrar datos en products (si tienen default_unit pero no pack_size_unit)
UPDATE supermercado_products
SET 
  pack_size_unit = default_unit
WHERE 
  default_unit IS NOT NULL 
  AND pack_size_unit IS NULL;

-- Paso 3: Eliminar columna `unit` de invoice_items
ALTER TABLE supermercado_invoice_items
  DROP COLUMN unit;

-- Paso 4: Eliminar columna `default_unit` de products
ALTER TABLE supermercado_products
  DROP COLUMN default_unit;

