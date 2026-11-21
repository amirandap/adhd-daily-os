# Aplicabilidad central de tareas por iCalendar

Una tarea vinculada en **Admin → Horario** a una serie recurrente puede
tener **Si se cancela ese día → Omitir el paso ese día**.

El backend toma ese vínculo del JSON guardado en `routine_schedules.blocks`
(único sitio de configuración) y contrasta **UID** y título normalizado con
el feed iCalendar que ya está conectado para el perfil en
`child_calendar_feeds`. No se crean tareas ni monedas ficticias.

La decisión reutilizable reside en
`backend/src/services/taskApplicability.ts` y se aplica a:

- `GET /api/tasks`: añade `applicableToday: false` y las vistas infantiles
  ocultan la tarea. La administración conserva acceso para editarla.
- `POST /api/progress/complete`: rechaza completar una tarea omitida,
  incluso por llamada directa.
- `getRewardPrerequisiteStatus`: no exige tareas omitidas para un canje.
- `getConsistencyOverview` y `awardConsistencyBonus`: no cuentan como incumplidos los días sin evento.

Regla segura: si no hay feed configurado, no se puede verificar o la última
sincronización terminó con error, **se conservan los requisitos** (no se
asume automáticamente que no hubo clases). El feed usa caché de 5 minutos
y la aplicabilidad caché de 1 minuto.

Configuración sugerida: Conexus → Quitarse uniforme (`onMissing=skip`);
Robótica → tareas relacionadas (`onMissing=skip`). Antes de aplicar se debe
comprobar el UID recurrente verdadero desde el editor y la ausencia real
del evento del día. La conexión del feed no se expone en la API.

No automatiza cambios de calendario externos ni elimina tareas del historial.
