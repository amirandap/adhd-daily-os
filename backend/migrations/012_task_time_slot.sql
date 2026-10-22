-- 012_task_time_slot.sql
-- Categoría de incentivo de una tarea (igual que rewards.time_slot_id para los premios).
-- Un bloque "incentive" del Horario ofrece las tareas de incentivo cuya categoría eligió.
-- Aditiva y nullable: no cambia el comportamiento de las tareas existentes.
ALTER TABLE tasks ADD COLUMN time_slot_id VARCHAR(50) NULL AFTER task_type_id;
CREATE INDEX idx_tasks_time_slot ON tasks (time_slot_id);
