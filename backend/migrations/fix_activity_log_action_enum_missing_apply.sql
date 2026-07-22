-- =====================================================
-- Migration: Agregar 'apply' al ENUM de activity_log.action
-- Fecha: 2026-07-22
-- Propósito: backend/src/routes/punishments.ts inserta action: 'apply' al
--            aplicar un castigo, pero la columna nunca incluyó ese valor en
--            su ENUM ('complete','uncomplete','redeem'). Con SQL en modo no
--            estricto, MySQL no rechaza el INSERT: silenciosamente guarda
--            action='' (string vacío) en vez de fallar. Cada castigo
--            aplicado hasta ahora quedó con esa fila corrupta.
--
-- Efecto: agrega 'apply' al ENUM (no rompe los valores existentes) y
--         corrige las filas ya insertadas con action='' a action='apply'.
-- =====================================================

-- Paso 1: ampliar el ENUM para incluir el valor real que el código ya usa.
ALTER TABLE activity_log
  MODIFY COLUMN action ENUM('complete','uncomplete','redeem','apply') NOT NULL;

-- Paso 2: corregir las filas de castigo ya insertadas con el valor corrupto.
UPDATE activity_log
SET action = 'apply'
WHERE type = 'punishment' AND action = '';
