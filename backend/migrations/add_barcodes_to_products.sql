-- Migration: add barcodes JSON column to supermercado_products
-- Each product can have multiple barcodes from different brands
-- Schema: JSON array of { code: string, brand: string } objects
-- Example: [{"code":"7501234567890","brand":"Maseca"},{"code":"7509546061784","brand":"Minsa"}]
--
-- Run date: 2026-02-25
ALTER TABLE supermercado_products
  ADD COLUMN barcodes JSON DEFAULT NULL
  COMMENT 'Array of {code, brand} objects — multiple brands per product';
