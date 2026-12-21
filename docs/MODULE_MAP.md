# Mapa de módulos (post-refactor jul 2026)

Extraído del `CLAUDE.md` en el refactor slim (2026-09-10).

Los 7 "god files" (>800 líneas) se dividieron en módulos cohesivos. Al buscar código, mirar
primero estas carpetas:

| Carpeta / archivo | Qué contiene |
|---|---|
| `src/App.tsx` (53) · `src/routes/` | `App.tsx` solo monta providers + `<AppRoutes />`. `routes/AppRoutes.tsx` = mapa de rutas y `RootRoute`; `routes/ChildScreen.tsx` = `/:familia/:nino/*` (sesión → slug validado por `/api/child-screen` → vistas del niño bajo el prefijo); `routes/lazyViews.ts` = vistas compartidas con carga diferida (MVPView precarga al evaluar el módulo). `utils/returnTo.ts` = `returnTo` seguro del login; `context/ChildBaseContext.tsx` = prefijo `/:familia/:nino` para la navegación interna. |
| `src/components/MVPView.tsx` (693) | Orquestador de la vista de Chichi. La lógica vive en hooks: |
| `src/hooks/mvp/` | `useMvpUiState` (reducer de flags de UI), `usePurchaseFlow` (3 flujos de compra), `useTaskInteractions` (click/uncomplete/feedback/reorder/drag) |
| `src/components/mvp/` | `RewardInfoModal` |
| `src/components/AdminPanel.tsx` (162) | Solo contenedor de tabs + contadores. Cada tab es un componente en `src/components/admin/`: |
| `src/components/admin/` | `TasksAdminSection`, `RewardsAdminSection`, `CategoriesAdminSection`, `HAConfigPanel`, `ActivityHistoryPanel`, `CastigosTab`, `AccessTab` (PIN/sesiones). Las 3 CRUD se mantienen montadas (`hidden`) para que su estado de filtros persista al cambiar de tab. |
| `src/components/supermercado/` | Pantallas y modales del módulo supermercado (SupermercadoView, ProductsView, InvoicesView los importan). Tipos compartidos en `types.ts`. Hooks: `useInvoiceEditing`. |
| `backend/src/routes/supermercado.ts` + `supermercado-variants.ts` | Router de supermercado; variants en su propio router (mismo prefijo). Helpers de negocio en `backend/src/services/supermercado.service.ts`. |
| `backend/src/routes/supermercado-invoices.ts` | Rutas delgadas; la lógica (parsing de secciones, `findOrCreateVariant`, transacción de `/import`) está en `backend/src/services/supermercado-invoices.service.ts`. |
| `src/core/services/api.service.ts` | Fachada: re-exporta `src/core/services/api/` (`client.ts` ApiClient/ApiError, `tasks|rewards|catalog|game|auth.repository.ts`) y define `ApiService`. Los imports existentes no cambian. |
| `src/components/IncidentReportForm.tsx` | Formulario; tipos/constantes en `components/incident/incidentFormData.ts`, secciones expandibles en `components/incident/IncidentDetailSections.tsx`. |
| `backend/src/routes/child-screen.ts` | `GET /api/child-screen/:familySlug/:childSlug` (con `requireOrganization`): valida `/:familia/:nino` contra la organización de la sesión; todo miss es el mismo 404. `utils/slug.ts` = `slugify` compartido con el onboarding. |
| `backend/src/routes/rewards.ts` (271) | Router de recompensas: CRUD, listado, `/price-history`. Registra en el mismo router los módulos de abajo, en el mismo orden que antes del split. |
| `backend/src/routes/rewards-shared.ts` | Helpers compartidos: `convertToReward`, cooldown anti-binge (`redeemCooldownMap`) y `parentOwnsReward`; el lock por niño vive en `services/childBalance.ts`. `rewards-unclaim.ts`: devolución por un padre. |
| `backend/src/routes/rewards-prerequisites.ts` | Las 4 rutas de prerrequisitos de recompensas. |
| `backend/src/routes/rewards-redemption.ts` | `/redeem` y `/unclaim` (canje y devolución). |
| `backend/src/services/mysql.ts` (+ `database.ts`, que lo re-exporta) | Solo `pool` (mysql2) y `TABLES`. La capa genérica de registros estilo Airtable (`getAllRecords`/`createRecord`/…, forma `{id, fields}`) y la caché de 60 s (`utils/cache.ts`) se eliminaron (dic 2026): cada ruta hace `pool.execute` parametrizado y siempre filtrado por `child_id` (helpers locales tipo `findTask`/`findReward`/`findPunishment`; `rowToApi` en `utils/mappers.ts` mapea fila → JSON camelCase). Sin caché: toda lectura va a la base. |

**Regla:** ningún archivo debe volver a superar 800 líneas — al crecer una vista/router, extraer
a estos módulos.
