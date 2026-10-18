# Sincronización con iCal: factibilidad y cableado

## Qué hace hoy
- Cada perfil (niño) puede conectar **su** dirección iCal (pública o secreta de Google Calendar).
- El **servidor** guarda la dirección (`child_calendar_feeds`, migración `013`) y descarga el `.ics`;
  el navegador no puede hacerlo por CORS. El cliente recibe el `.ics` en `GET /api/calendar/feed.ics`
  y lo interpreta con el parser que ya existía (`icsCalendar.service.ts`).
- La dirección **nunca vuelve al navegador**: `GET /api/calendar/feed` solo devuelve `connected`,
  el servidor (host), `lastSyncedAt` y `lastError`.
- Los bloques de la rutina con `calendarLink` toman su hora del evento. Si el evento se cancela,
  el bloque con `onMissing: 'skip'` desaparece ese día y la rutina avisa cuál se omitió.

## Endpoints (`/api/calendar`, requieren sesión de niño o de padre con niño activo)
| Método | Ruta | Función |
|---|---|---|
| GET | `/feed` | Estado de la conexión (sin la URL). |
| PUT | `/feed` `{url}` | Descarga y valida el `.ics` ANTES de guardar; una dirección rota no reemplaza a una buena. |
| DELETE | `/feed` | Desconecta. |
| GET | `/feed.ics[?refresh=1]` | El `.ics`. Cache de 5 min en el servidor; si Google falla sirve la última copia buena. |

## Seguridad (SSRF)
Solo HTTPS (o `webcal`), sin usuario/clave/puerto; se resuelve el DNS y se rechaza cualquier IP
privada, loopback, link-local (169.254.x) o reservada; cada redirección se revalida (máx. 3);
tope de 10 s y 2 MB; el contenido debe empezar con `BEGIN:VCALENDAR`.
**Riesgo residual:** entre la validación DNS y la conexión podría cambiar la resolución
(DNS rebinding). Solo lo puede explotar quien ya está autenticado como niño/padre.
Mitigación pendiente si hiciera falta: fijar la IP resuelta en el agente HTTP.
**La dirección secreta se guarda en claro** en la base (igual que otras credenciales del backend).

## Factibilidad medida con el calendario real de Chichi (18-oct-2026)
- 677 eventos (VEVENT), 155 series recurrentes (`RRULE`), 214 ediciones de una sola ocurrencia
  (`RECURRENCE-ID`), 45 series con `EXDATE`, **0** con `STATUS:CANCELLED`.
- **Cómo marca Google una cancelación:** "eliminar solo este evento" agrega un `EXDATE` a la serie.
  El parser actual lo respeta: en la ventana de 90 días el único `EXDATE`
  ("Trayecto a casa", 23-sep) no genera ocurrencia ese día (probado contra el feed real).
- **Los UID no son estables.** Editar "este y los siguientes" parte la serie y crea un UID nuevo:
  "cena" tiene 12 UIDs, "terapia amh" 11, "dormir" 10, "almuerzo" 8, "yoga kids" 8.
  Por eso `calendarLink` ahora coincide por **UID o por título** (sin mayúsculas, acentos ni espacios).
- **Una cancelación es la AUSENCIA del evento.** No hay forma de distinguir "cancelado" de
  "nunca hubo ese día" mirando solo el feed; se decide con el día de la semana del bloque
  (`daysOfWeek`): si el bloque aplica hoy y el calendario no trae el evento, se considera cancelado.
  Solo con `onMissing: 'skip'` y solo si el calendario cargó bien: un calendario caído no borra pasos.

## Límites conocidos
- El vínculo por título puede unir dos eventos distintos con el mismo nombre el mismo día
  (se toma el más temprano).
- Un evento movido a otra hora el mismo día cambia la hora del paso (no se omite).
- Eventos de todo el día se ignoran para anclar horas (siempre fue así).
- La sincronización es por consulta (cache 5 min), no por push: un cambio en Google puede tardar
  hasta 5 min en verse; "Actualizar eventos" salta el cache.
- Todavía no se atan **tareas completas de la DB** a eventos de forma automática (sugerir el
  vínculo por título): hoy el vínculo se elige a mano en el editor de horario.

## Autovínculo tarea ↔ evento: medición (18-oct-2026, 42 tareas de Chichi vs. próximos 28 días)
- El calendario trae solo **13 títulos distintos** (187 ocurrencias); la DB tiene **42 tareas**.
- Por nombre (sin acentos, mayúsculas ni plurales) coinciden bien solo **4**: Bicicross, Cenar↔Cena,
  Desayunar↔Desayuno, Yoga kids. "Hacer tarea de Conexus"↔"Conexus" es dudoso (0.67; las horas no cuadran:
  tarea 15:15, evento 07:30). Con umbral 0.75 apareció un **falso positivo** ("Dar un abrazo"↔"Desayuno").
- Los eventos más frecuentes **no tienen tarea con nombre parecido** aunque sean lo mismo en la práctica:
  "Baño, pijama y lavarse dientes" (29×, 20:00) ↔ tareas *Bañarse* / *Cepillarse noche*;
  "Lectura o historia corta" (29×, 20:30) ↔ *Leer 10 minutos*.
- **Conclusión:** el autovínculo por nombre solo sirve como **sugerencia con confirmación del padre**
  (umbral alto, ≥0.9, mostrando evento, horas y ocurrencias). Para cubrir sinónimos hace falta una tabla de
  alias editable por perfil, o vincular un evento a VARIAS tareas (un evento "Baño, pijama y dientes" → 2 tareas).
  Hoy `calendarLink` ata un bloque a UN evento, y una tarea solo puede estar una vez por día en el horario.

## Siguiente paso sugerido
Autovínculo: al conectar el calendario, proponer para cada tarea de la DB el evento con el título
más parecido (p. ej. "Yoga Kids" ↔ tarea `yoga-kids`) y dejar que el padre acepte o corrija.
