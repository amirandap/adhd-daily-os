-- =====================================================
-- Migration: Agregar columna display_order a tasks
-- Fecha: 2026-02-16
-- Propósito: Permitir reordenar tareas con drag & drop
-- =====================================================

-- Agregar columna display_order
ALTER TABLE tasks 
ADD COLUMN display_order INT DEFAULT 0 AFTER task_type_id;

-- Crear índice para mejorar el rendimiento de ordenamiento
CREATE INDEX idx_display_order ON tasks(display_order);

-- Inicializar valores de display_order basados en el order actual (por ID)
-- Esto asigna números secuenciales a todas las tareas existentes
SET @row_number = 0;
UPDATE tasks 
SET display_order = (@row_number:=@row_number + 1)
ORDER BY id;

-- Verificar la migración
SELECT 
  id, 
  task_id, 
  name, 
  display_order 
FROM tasks 
ORDER BY display_order 
LIMIT 10;
