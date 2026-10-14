# Saldo de Chichi: fuente única

## Resultado de auditoría (13-oct-2026)
- child_id=2; SUM(activity_log.coins_change)=**7** monedas, 494 movimientos.
- child_stats.total_coins=**1590** monedas. Este contador NO es confiable.
- El ajuste manual id=353 del 22-jul-2026 (+1657) compensó exactamente el total anterior (-1657), dejando saldo 0 desde ese punto.
- Desde id=353 (excluyéndolo): 1022 por tareas + 39 por constancia - 12 por descompletar - 1042 por canjes = **7**.
- El registro histórico incluye la fila id=307 con type/action vacíos (+120), anterior al reinicio. Se debe investigar su origen, no reescribirla automáticamente.
- El reinicio id=353 fue guardado artificialmente como `type='task', action='complete'`; esto también contaminó las estadísticas de tareas/experiencia del contador legado.

## Causa
Los tres triggers `trg_after_task_complete`, `trg_after_task_uncomplete` y
`trg_after_reward_redeem` mantenían `child_stats.total_coins` como una copia parcial.
No cubrían bonos de constancia, ajustes históricos ni devoluciones basadas en DELETE,
y aplicaban `GREATEST(0, ...)` en ciertos débitos. `v_parent_dashboard` leía
esa copia mientras `GET /api/stats` y canjes usaban directamente el ledger.

## Fuente única de verdad
**Siempre**: `SELECT COALESCE(SUM(coins_change), 0) FROM activity_log WHERE child_id = ?`

- Ledger balance significa saldo neto gastable, NO monedas históricas ganadas.
- `GET /api/stats`: totalCoins y availableCoins deben representar EL MISMO saldo del ledger.
- `v_parent_dashboard.total_coins`: derivado por GROUP BY del ledger.
- `child_stats.total_coins`: deprecated, nunca utilizar para mostrar saldo ni autorizar gastos.
- Front: `availableCoins ?? 0`, sin fallback al campo legado.
- Los cambios optimistas son estimaciones temporales y deben confirmarse con refetch
  del servidor al completar, descompletar o canjear; incluir bonos de constancia.
- En futuras migraciones, remover completamente la columna legado cuando se
  confirme que no quedan dependencias externas.

## Operación: no aplicar hasta revisar CI
1. Respaldo de BD: dump de `activity_log`, `child_stats` y CREATE TRIGGERS/VIEWS
   antes de modificar DDL.
2. Aplicar `backend/migrations/011_coins_single_source.sql` con cliente mysql
   que soporte `DELIMITER`. Requiere CREATE VIEW y TRIGGER; DDL no es transaccional.
3. Verificar:
   `SELECT COALESCE(SUM(coins_change),0) FROM activity_log WHERE child_id=2;`
   `SELECT total_coins FROM v_parent_dashboard WHERE child_id=2;`
   Ambas deben coincidir.
4. Confirmar que un nuevo bono de constancia, canje y reversión se reflejan en API
   y vista, aunque la columna obsoleta no cambie.
5. Asegurar que otros contadores en `child_stats` y sus triggers sigan funcionando.

## Rollback
La migración no borra eventos, estadísticas ni columnas. Un rollback del frontend es
reversible por Git. Para el DDL, conservar `SHOW CREATE VIEW` y `SHOW CREATE TRIGGER`
previos al cambio y restaurarlos bajo una ventana de mantenimiento si fuese necesario.
No volver a exponer `child_stats.total_coins` como saldo. No crear un "ajuste"
de 1583 monedas para igualar la cifra obsoleta.

## Riesgos adicionales pendientes
- `POST /api/progress/uncomplete` deriva la resta de `tasks.coins` **actual**:
  si el precio de la tarea cambió desde el completado original, revertir podría
  descontar un monto incorrecto. Antes de aplicar la reducción de almuerzo
  del PR #44, hacer que el reverso se base en el crédito histórico de ese día
  y que el original sea auditable.
- Las devoluciones de recompensas borran filas del ledger: evaluar pasar a eventos
  compensatorios para un historial completamente append-only.
- Revisar la legitimidad del ajuste original de saldo a cero del 22-jul-2026;
  el ledger está matemáticamente consistente DESDE ese punto, pero eso no
  certifica la corrección comercial del ajuste.
