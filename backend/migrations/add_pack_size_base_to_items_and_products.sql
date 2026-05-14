-- Migration: add_pack_size_base_to_items_and_products.sql
-- Adds canonical base-unit columns for statistical analytics:
--   pack_size_base_value: size converted to grams (mass) or milliliters (volume)
--   pack_size_base_unit:  'g' for mass items, 'ml' for volume items
--
-- These complement the existing pack_size / pack_size_unit columns
-- (which store the original value/unit from the PDF, normalized).
--
-- Examples:
--   MAIZ LATA 425 GR → pack_size=425, pack_size_unit='g',  base_value=425,      base_unit='g'
--   ACEITE 64 OZ     → pack_size=64,  pack_size_unit='oz', base_value=1814.368, base_unit='g'
--   LECHE 1/2 GL     → pack_size=0.5, pack_size_unit='gal',base_value=1892.706, base_unit='ml'
--   REFRESCO 500 ML  → pack_size=500, pack_size_unit='ml', base_value=500,      base_unit='ml'

ALTER TABLE supermercado_invoice_items
  ADD COLUMN IF NOT EXISTS pack_size_base_value DECIMAL(12,4) NULL AFTER pack_size_unit,
  ADD COLUMN IF NOT EXISTS pack_size_base_unit  VARCHAR(5)    NULL AFTER pack_size_base_value;

ALTER TABLE supermercado_products
  ADD COLUMN IF NOT EXISTS pack_size_base_value DECIMAL(12,4) NULL AFTER pack_size_unit,
  ADD COLUMN IF NOT EXISTS pack_size_base_unit  VARCHAR(5)    NULL AFTER pack_size_base_value;

-- Add index for analytics queries (price per gram / ml)
CREATE INDEX IF NOT EXISTS idx_sii_pack_base ON supermercado_invoice_items (pack_size_base_unit, pack_size_base_value);
