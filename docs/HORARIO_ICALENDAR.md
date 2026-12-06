# Horario lineal e iCalendar

En **Admin → Horario**, usa las tareas actuales o añade pasos de tarea y tienda. Cada paso define días ISO (lunes=1, domingo=7), una ventana horaria y su posición en la secuencia. Activa y guarda el plan cuando esté listo. La vista infantil muestra el paso actual, el siguiente y el progreso; los pasos vencidos dejan avanzar sin contarse como completados.

Una tarea puede vincularse al UID de un evento iCalendar, tomando su inicio o final más un ajuste en minutos. Conserva su duración y usa su horario manual como respaldo cuando falta el evento o falla el calendario. Las tiendas conservan ventanas fijas y sólo abren las categorías elegidas (`rewards.time_slot_id`); el servidor comprueba el acceso también en los canjes directos. La secuencia de tareas vinculadas se resuelve en el navegador: el servidor no lee el calendario privado ni usa esas tareas para bloquear tiendas. Para exigir una tarea completada al canjear un premio, configura sus requisitos. Saldo y límites siguen aplicándose.

Conecta una URL HTTPS/webcal o importa un archivo `.ics` de hasta 2 MB. La fuente se guarda por perfil en **este navegador**; otro dispositivo debe conectarla también. Los feeds se leen directamente, sin enviar URLs privadas a proxies. Si el proveedor bloquea CORS, importa el archivo. La exportación es una copia de los próximos 28 días con UID estable y fechas UTC; para actualizarla, vuelve a exportar. No es una suscripción ni sincronización CalDAV bidireccional.

**Instalación:** aplica [`backend/migrations/012_routine_schedule.sql`](../backend/migrations/012_routine_schedule.sql) en la base configurada **antes de desplegar este código**. CI no aplica migraciones automáticamente. No se insertan planes ni se activa ninguno por defecto. Si faltan las tablas, `/api/routine` y los canjes devuelven `503 ROUTINE_MIGRATION_REQUIRED` para evitar omitir restricciones.

```mermaid
erDiagram
    children ||--o| routine_schedules : tiene
    routine_schedules ||--o{ routine_block_progress : registra
    routine_schedules {
        bigint child_id PK
        boolean enabled
        string name
        string time_zone
        int revision
        json blocks
    }
    routine_block_progress {
        bigint child_id PK
        date local_date PK
        int schedule_revision PK
        string block_id PK
        enum action
    }
```

`blocks` contiene `{id, kind, title, daysOfWeek, startTime, endTime}` y, según el tipo, `taskId` con `calendarLink? {uid,title,anchor,offsetMinutes}` o `categoryIds`. El guardado valida referencias por perfil y usa revisión optimista para detectar ediciones concurrentes. El progreso de tienda se aísla por día local y revisión; las tareas usan la última acción del ledger, con bloqueo transaccional contra créditos duplicados.

API autenticada: `GET /api/routine`, `PUT /api/routine` (sólo adulto de la familia) y `POST /api/routine/blocks/:id/advance`. El GET incluye `childId`, plan, fecha local, tareas/pasos completados y espacios de tienda autorizados. Se reutilizan los endpoints de completar tareas y canjear premios.
