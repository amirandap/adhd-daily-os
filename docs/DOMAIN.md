# Dominio — multi-tenant, datos, auth, economía, API

Extraído del `CLAUDE.md` en el refactor slim (2026-09-10).

## Multi-tenant

| child_id | nombre | notas |
|----------|--------|-------|
| 1 | Demo Child | Solo 2 movimientos huérfanos (24 mayo 2026). `active=FALSE` (jul 2026) para que no compita como "hijo por defecto" del org de Chichi. Ignorar. |
| 2 | **Chichi** | **Producción real.** Único hijo `active=TRUE` en el org de Chichi. |

`DEFAULT_CHILD_ID` (env var) ya no existe — el fallback fue eliminado de `mysql.ts` (jul 2026). `mysql.ts` ya no tiene helpers de registros ni caché: las rutas usan `pool.execute` con `child_id = ?` explícito. La
resolución de child ahora es: JWT legacy → sesión better-auth resuelta contra el único hijo
`active=TRUE` del org (sin default si hay 0 o >1). Ver `middleware/auth.ts`'s
`resolveChildIdFromSession`.

Siempre verificar con: `SELECT child_id, COUNT(*), SUM(coins_change) FROM activity_log GROUP BY child_id`

## Base de datos — tablas clave

| tabla | para qué |
|-------|----------|
| `activity_log` | Fuente de verdad de monedas. `coins_change +/-`. Filtrar siempre por `child_id`. |
| `rewards` | Premios: `id (varchar)`, `name`, `cost`, `base_cost`, `price_trend`, `ha_action`, `*_redeem_limit` |
| `reward_price_history` | Auditoría de cambios de precio |
| `tasks` | Rutinas diarias |
| `children` | id, name |
| `users` | Login: padres (email/pass vía better-auth) y niños (`role='child'`, `pin_hash`). |
| `child_sessions` | Sesiones del login por PIN. `id`=jti (va en el JWT como `sid`), `revoked_at`. Hace revocable el token que nunca expira. Ver abajo. |

## Auth de niños (login por PIN) — sesiones revocables

El login por PIN (`POST /api/child-auth/login`) emite un JWT **sin expiración** (jul 2026). Para
poder revocarlo, cada login crea una fila en `child_sessions` cuyo `id` viaja en el token como
`sid`. `requireChild` valida en cada request que el `sid` exista y no esté revocado (falla cerrado
ante error de DB). Tokens viejos sin `sid` son rechazados → fuerzan un re-login limpio.

**Gestión desde el panel de papá** (pestaña "🔐 Accesos" en `/admin`, componente
`src/components/admin/AccessTab.tsx`):
- `GET/PUT /api/child-auth/manage/children/:userId/pin` — cambiar PIN (revoca las sesiones de ese niño).
- `GET /api/child-auth/manage/sessions` + `DELETE /api/child-auth/manage/sessions/:id` — ver/cerrar sesiones activas.
- Gateado por `requireParentOrg` (middleware/auth.ts): resuelve la org **solo** desde la sesión
  better-auth del padre, nunca del JWT — así un JWT de niño no puede tocar estos endpoints. Todo
  scoping por `organization_id`.

## Lógica de precios dinámicos

Resumen (algoritmo completo en [DYNAMIC_PRICING.md](DYNAMIC_PRICING.md)):
- Cada redeem: `cost × 1.5` (cap: `base_cost × 3`)
- Cron nocturno: `cost ÷ 1.5` si no fue canjeado ese día
- Reset manual: `UPDATE rewards SET cost = base_cost, price_trend = 'stable' WHERE id = ?`

## Cooldown anti-binge

5 min entre redeems del mismo premio. Implementado con:
1. In-memory Map (`redeemCooldownMap`), leído y marcado SOLO dentro de la sección exclusiva por niño (ver abajo) — bloquea ráfagas simultáneas
2. Check SQL (`timestamp > ?` con hora JS en UTC) como fallback post-restart, también bajo el lock

Con `instances: 1` (fork mode) el Map funciona correctamente.

## Lock del saldo por niño

Toda mutación del saldo (canje, deshacer, devolución de un padre, castigo, ruleta, completar/descompletar tarea) pasa por `backend/src/services/childBalance.ts`: cola en memoria por niño (`runExclusiveForChild`, solo ordena) + transacción con `SELECT … FROM children WHERE id=? FOR UPDATE` (`withChildTransaction`/`withChildLock`, es la fuente de verdad). Dentro del lock se usa SOLO la conexión de la transacción (nunca `pool.*`). Cooldown, límites daily/weekly/global y saldo se verifican dentro del lock; el débito se escribe antes de llamar a Home Assistant. "Hoy" para límites, ruleta, racha y bono de constancia es el día local (`getRoutineDayWindow`), no `CURDATE()` de la BD.

## API — endpoints principales

```
GET  /api/timeline                                              — actividad del día
GET  /api/timeline?mode=history&type=reward|task&limit=N&offset=N — historial paginado
POST /api/rewards/:id/redeem                                    — canjear premio
GET  /api/rewards/price-history                                 — cambios de precio
GET  /api/stats                                                 — balance y stats
GET  /health                                                    — health check (sin auth)
```

## Rutas del frontend

| URL | Vista |
|-----|-------|
| `/` | Sin sesión: landing. Niño (PIN): MVPView. **Padre (sesión better-auth sin token de niño): redirige a `/admin`** |
| `/horario` · `/tienda` · `/tienda/premios` | MVPView (rutina lineal / modal de tienda), exigen sesión |
| `/timeline` · `/timeline/tienda` · `/timeline/incentivos` | Timeline del día, tienda e incentivos con el formato del timeline |
| `/papa` | Vista de papá |
| `/admin` (`/admin/:tab/…`) | AdminPanel (Tareas / Recompensas / Categorías / Config / **Historial**) |
| `/embed/timeline` · `/embed/tienda` · `/embed/incentivos` | Iframe de Home Assistant con token (ver [EMBED_TIMELINE.md](EMBED_TIMELINE.md)) |
| **`/:familia/:nino`** (p. ej. `/miranda/chichi`) | **Pantalla del niño por URL** — ver abajo |
| `/:slug` | Tarjeta de la familia / login (`SlugView`) |

### Pantalla del niño por URL (`/:familia/:nino`)

`familia` = `organization.slug`; `nino` = `children.slug` (si es NULL —hijos creados antes del onboarding—, el slug del nombre: `Chichi` → `chichi`). Enrutamiento en `src/routes/` (`AppRoutes.tsx` mapa general, `ChildScreen.tsx` esta pantalla, `lazyViews.ts`).

| URL | Vista |
|-----|-------|
| `/miranda/chichi` | MVPView (la vista de siempre del niño) |
| `/miranda/chichi/tienda` · `/tienda/premios` | MVPView con la tienda abierta |
| `/miranda/chichi/horario` | MVPView en modo rutina lineal |
| `/miranda/chichi/timeline` · `/timeline/tienda` · `/timeline/incentivos` · `/incentivos` | Timeline, tienda e incentivos del timeline |

- **Siempre es la vista del niño.** Con sesión de padre NUNCA redirige a `/admin` (eso solo lo hace `/`); la navegación interna (cerrar tienda, abrir timeline…) se queda bajo el prefijo (`ChildBaseContext` / `useChildBase`).
- **Sesión de niño (PIN):** funciona, pero solo para SU niño. **Sin sesión:** `/login?returnTo=<url>&familySlug=<familia>`; al entrar vuelve a la misma URL.
- **Autorización:** `GET /api/child-screen/:familySlug/:childSlug` (`backend/src/routes/child-screen.ts`, con `requireOrganization`) valida que el slug pertenezca a la organización de la **sesión**. Familia inexistente, ajena, niño inexistente/inactivo/ajeno/ambiguo → el mismo 404 → vista "Esta página no existe". No concede permisos nuevos: los datos siguen saliendo de las rutas del niño con `requireChild` como siempre.
- Primer segmento reservado (`RESERVED_SLUGS`: `admin`, `tienda`, `embed`, `horario`…) → no encontrado sin consultar al servidor.
- **Limitación:** un padre sin token de niño solo ve datos si la familia tiene **un** niño activo (`resolveChildIdFromSession`); con varios, abrir la pantalla de uno concreto requiere "ver como niño" (token de niño). Hoy producción tiene solo a Chichi (`child_id = 2`) activa.
- Las rutas de siempre (`/`, `/tienda/...`, `/timeline`, `/admin...`) no cambian.

### Login y `returnTo`

`/login?returnTo=<ruta>`: tras entrar (padre o PIN) se vuelve a esa ruta. `src/utils/returnTo.ts` (`safeReturnTo`) solo admite rutas internas (empiezan con una sola `/`, sin `//`, `\`, caracteres de control, esquemas ni `/login`/`/signup`); cualquier otra cosa se ignora y el destino por defecto es `/` (padre → `/admin`, niño → su vista). `ProtectedRoute` también manda `returnTo` al redirigir a login. El login del padre espera (máx. 5 s) a que `useSession` refleje la sesión antes de navegar.
