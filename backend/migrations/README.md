# Migraciones SQL

> **Instalación nueva vs. actualización.** Para una base de datos **vacía** (instalación nueva, Docker, desarrollo)
> usa [`../db/schema.sql`](../db/schema.sql) (+ opcionalmente [`../db/seed-demo.sql`](../db/seed-demo.sql), solo DEMO):
> es el estado final consolidado, y estas migraciones **no** sirven para arrancar desde cero (numeración repetida,
> archivos sin número que dependen de tablas creadas por otros y migraciones que solo existen en la base de producción).
> Estas migraciones son la **ruta de actualización** de bases ya existentes (la de producción del titular): si cambias
> el esquema, agrega aquí la migración incremental **y** refleja el cambio en `db/schema.sql`.

Estas migraciones NO las aplica ningún runner automático. Ni el deploy (GitHub Actions) ni ningún script npm. Se ejecutan a mano contra la base (cliente `mysql`, DBeaver o el MCP `db-chichirutinas`),
en el orden de abajo, y conviene hacer backup antes (`npm run mysql:backup`).

## Orden

1. **Numeradas `001`–`018`, `020` y `021`** (no existe `019`; el hueco es intencional, no falta ningún archivo): aplicar en orden numérico. Cada archivo indica en su cabecera "Run AFTER: ...".
   - Los números `008` (`consistency_model`, `user_avatar_url`) y `012` (`routine_schedule`, `task_time_slot`) están
     repetidos; son independientes entre sí, el orden entre los duplicados no importa.
   - `017_activity_log_undo_redeem.sql` agrega `'undo_redeem'` al ENUM `activity_log.action` (feature "Deshacer
     compra"). Aplicarla ANTES de desplegar el backend con `POST /api/rewards/redemptions/:id/undo`; sin ella el
     deshacer falla (500 en modo estricto) o guarda `action=''` (no estricto). El canje normal no depende de ella.
   - `018_reward_price_history_created_at.sql` crea/normaliza `reward_price_history` (columna `created_at`); reemplaza el
     `CREATE TABLE` que corría al arrancar el scheduler de precios.
   - `020_product_variants_unique.sql` agrega `UNIQUE (product_id, barcode)` a `supermercado_product_variants`. Aplicar A MANO
     y solo después de correr el PRE-CHECK de duplicados que trae el archivo (comentado) y resolver los que aparezcan: el
     `ALTER` falla con `ERROR 1062` si quedan duplicados y no borra datos. El código funciona con o sin ella.
   - `021_child_sensory_settings.sql` agrega `task_settings.sensory_settings` (TEXT/JSON nullable, perfil sensorial por niña). Aplicar A MANO; aditiva. Sin ella `GET /api/settings/sensory` devuelve los defaults ('normal') y `PUT` responde 503.
   - `002_better_auth.sql` debe correr antes de `backend/scripts/seed-better-auth.mjs`.
2. **Sin número** (feature por feature, de antes de la numeración): son en su mayoría `CREATE TABLE IF NOT EXISTS` /
   `ADD COLUMN`, y se aplicaron en producción en su momento. No hay orden formal; en una base nueva el orden
   razonable es: `create_supermercado_*` / `create_recetas_tables` / `create_product_variants_table` /
   `create_browser_sessions` / `add_daily_roulette` -> `add_*` -> `refactor_products_and_variants_structure` ->
   `cleanup_products_table_move_to_variants` / `remove_unit_column_use_pack_size_unit` -> `update_supermercado_products`
   -> `fix_activity_log_action_enum_missing_apply`. Verificar contra el esquema real antes de correr cualquiera.

## Exploratorios / plantillas (NO son migraciones, no ejecutar enteros)

- `inspect_and_improve_variants.sql`: consultas de inspección y plantillas de UPDATE para limpiar variantes.
- `populate_variant_data_examples.sql`: ejemplos de UPDATE con IDs de ejemplo; se corre sección por sección.
- `update_supermercado_products.sql`: actualización de datos puntual (revisar antes de usar).

## Pendiente

Falta una tabla `schema_migrations` o un runner que registre qué se aplicó; hasta entonces, el estado real se
verifica con `SHOW TABLES` / `DESCRIBE`.
