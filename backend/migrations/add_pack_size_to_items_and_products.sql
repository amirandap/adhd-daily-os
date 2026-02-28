-- Migration: add pack_size / pack_size_unit for statistical tracking
-- Example: "4 latas de maíz 425gr" → quantity=4, unit=uni, pack_size=425, pack_size_unit=gr
-- Enables: total_volume = quantity × pack_size, price_per_gram = total_price / total_volume

ALTER TABLE supermercado_invoice_items
  ADD COLUMN pack_size      DECIMAL(10,3) NULL AFTER unit,
  ADD COLUMN pack_size_unit VARCHAR(20)   NULL AFTER pack_size;

ALTER TABLE supermercado_products
  ADD COLUMN pack_size      DECIMAL(10,3) NULL AFTER default_unit,
  ADD COLUMN pack_size_unit VARCHAR(20)   NULL AFTER pack_size;
