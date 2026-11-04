-- =====================================================
-- Migration: 017_activity_log_undo_redeem
-- Propósito: "Deshacer compra" (ventana de gracia de 30 s). Al deshacer, el
--            backend borra la fila de canje (action='redeem') y deja una fila
--            de auditoría con action='undo_redeem' y coins_change = 0.
--
-- ⚠️  CRÍTICO: aplicar ANTES de desplegar el backend con esta feature.
--     Sin el valor en el ENUM, MySQL en modo NO estricto guarda action=''
--     en silencio (mismo problema que fix_activity_log_action_enum_missing_apply.sql)
--     y en modo estricto el INSERT falla y el deshacer responde 500.
--     El canje normal (/redeem) NO depende de esta migración.
--
-- Run AFTER: 008_consistency_model.sql (el ENUM actual incluye 'consistency_bonus')
-- NO se aplica automáticamente (ver README.md de esta carpeta).
-- =====================================================

ALTER TABLE activity_log
  MODIFY COLUMN action
    ENUM('complete','uncomplete','redeem','apply','consistency_bonus','undo_redeem') NOT NULL;
