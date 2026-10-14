# Recompensas con prerrequisitos reutilizables (PR #44)

## Instalación y rollout
1. Antes de desplegar backend/frontend nuevos, respaldar la DB y ejecutar una sola vez
   `backend/migrations/010_reward_prerequisites.sql` en la DB correcta.
   La migración es idempotente. **No ejecutar todavía directamente en producción sin CI/revisión.**
2. Verificar:
   - `SELECT * FROM reward_prerequisites WHERE child_id=2 AND reward_id='youtube-tv-30min';`
   - `SELECT coins,base_coins FROM tasks WHERE child_id=2 AND id='comer-almuerzo';` -> 5,5
   - `SELECT SUM(coins_change) FROM activity_log WHERE child_id=2;` -> no debería variar al cambiar precio
3. Backend, frontend y migración deben desplegarse coordinadamente: el backend nuevo consulta
   `reward_prerequisites` al listar los premios. Sin esa tabla dará error.
4. Prueba de redención por usuario real y por método HTTP directo:
   - Mon–Fri, dinero suficiente + requisito incompleto -> HTTP409 sin canje ni HA;
   - Mon–Fri requisito completado HOY -> canje si alcanza y no supera otros límites;
   - Sáb/Dom -> requisito inaplicable, conservando controles de monedas;
   - Revertir completado -> bloquea de nuevo;
   - Completado del día anterior -> no satisface la condición.

## Cómo configurar otro requisito
Panel de padres -> Recompensas -> Editar -> “Actividades obligatorias antes de canjear”.
Seleccionar tarea, días ISO, agregar. Se exige AND de todos los requisitos activos
que apliquen hoy. Los requisitos se evalúan en `America/Santo_Domingo`, no UTC.

## Modelo
`reward_prerequisites`: child_id, reward_id, task_id, days_of_week, enabled,
sort_order. Único (child,reward,task). Se preservan los eventos originales
de `activity_log`. Un cambio de precio afecta **solo a completados futuros**.

## Rollback seguro
- Volver a desplegar la versión anterior del código si CI/revisión detecta regresión.
- Para el requisito de YouTube desactivar en vez de borrar:
  `UPDATE reward_prerequisites SET enabled=0 WHERE child_id=2 AND reward_id='youtube-tv-30min' AND task_id='quitarse-uniforme';`
- Si se requiere revertir precio, hacerlo mediante nuevo ajuste auditado en
  `task_price_history` y `UPDATE tasks SET coins=25, base_coins=25` filtrado por child_id=2/id='comer-almuerzo'.
- NO tocar ni resetear `activity_log`, ni confiar en `child_stats.total_coins` como saldo;
  la fuente verdadera es la suma de movimientos.

## Limitaciones
- En el futuro convendría transacción/locking compartido entre cancelación de tareas
  y canjes, y extensiones de requisito por ventana de tiempo más específica.
- El aviso previo en tienda es UX; el control de seguridad autoritativo es el backend.
- Si hay nuevo día local mientras la tienda permanece abierta, refrescar vista;
  al canjear siempre se revisa de nuevo en servidor.
