# 🪙 Algoritmo de precios dinámicos (Dynamic Pricing)

> Cada tarea (🪙) sube de precio cuando el niño la incumple repetidamente o
> reporta que le costó (😡), y baja cuando la cumple casi todos los días o
> reporta que fue fácil (😊). El objetivo es **mantener el incentivo
> alineado con la dificultad real**.

---

## 1. Visión general

```
                       ┌──────────────────────┐
   activity_log ──►   │  loadSignals()       │  ── señales últimos N días ──┐
                       └──────────────────────┘                              │
                                                                             ▼
                       ┌──────────────────────┐    ┌──────────────────────┐
   tasks.base_coins ──►│ calculateNewPrice()  │ ──►│ persistAdjustment()  │
   rewards.base_cost ─►│ calculateNewReward…()│    │  · UPDATE tasks      │
                       │ (lógica pura)        │    │  · UPDATE rewards    │
                       └──────────────────────┘    │  · INSERT history    │
                                                   └──────────┬───────────┘
                                                              ▼
                          tasks.coins / rewards.cost / *.price_trend
                          task_price_history & reward_price_history
```

El mismo cron procesa **tareas y rewards** en cada ejecución. Las tareas
usan completion_rate + difficulty; los rewards usan redemption_rate.
Ambos comparten cooldown, caps, floor/ceiling y anclaje a un valor base.

Tres piezas:

| Pieza                                        | Responsabilidad                                   |
| -------------------------------------------- | ------------------------------------------------- |
| `backend/src/services/dynamicPricing.ts`     | Algoritmos puros (`calculateNewPrice` + `calculateNewRewardPrice`) |
| `backend/src/jobs/dailyPriceAdjustment.ts`   | Cron + I/O (señales, persistencia)                |
| `backend/migrations/add_dynamic_pricing*.sql`| Esquema + tabla de configuración                  |

---

## 2. Señales de entrada (ventana = `lookback_days`, default 7)

### Tareas

| Señal                           | Cómo se calcula                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `completion_rate` (0–1)         | `días distintos con un complete / lookback_days`                                              |
| `avg_difficulty` (-1..+1)       | promedio de `difficulty_feedback` (`angry=-1`, `neutral=0`, `happy=+1`)                       |
| `days_since_last_completion`    | `now - MAX(timestamp)` (sin restricción de ventana — alimenta el **idle boost**)              |
| `days_since_last_price_change`  | desde `tasks.last_price_change` — alimenta el **cooldown**                                    |

### Rewards

| Señal                           | Cómo se calcula                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `redemption_rate` (red./día)    | `redenciones en la ventana / lookback_days`                                                    |
| `days_since_last_redemption`    | informativo                                                                                    |
| `days_since_last_price_change`  | desde `rewards.last_price_change` — alimenta el **cooldown**                                  |

Se leen con queries agregadas pequeñas (una por tarea/reward).

---

## 3. Fórmula

### Tareas

```
Δ_signals = w₁ · f(r) + w₂ · (-d̄)
Δ_idle    = idleBoostStrength · log₂(daysSinceLastCompletion / idleBoostAfterDays + 1)
            (sólo si daysSinceLastCompletion ≥ idleBoostAfterDays)
Δ_cool    = cooldownStrength · (base − current) / current
            (sólo si daysSinceLastPriceChange ≥ cooldownDays Y |Δ_signals + Δ_idle| ≈ 0)
Δ         = clamp(Δ_signals + Δ_idle + Δ_cool, ±maxDailyChange)

f(r) = +1·(low − r)/low                  si r < low      (sube)
       0                                  si low ≤ r ≤ high
       −1·(r − high)/(1 − high)          si r > high     (baja)
```

### Rewards

```
Δ_signals = w₃ · g(redemption_rate)
Δ_cool    = mismo cooldown que tareas (current → base)
Δ         = clamp(Δ_signals + Δ_cool, ±maxDailyChange)

g(rate) = min(+1, (rate − high)/high)   si rate > high  (sube)
          −((low − rate)/low)            si rate < low   (baja)
          0                              en zona neutra
```

* `w₁ = weight_completion` (default `0.7`)
* `w₂ = weight_difficulty` (default `0.3`)
* `w₃ = weight_redemption` (default `1.0`)

### Cooldown — regreso al precio base

Si la señal primaria es ≈0 **y** han pasado al menos `cooldown_days`
desde el último cambio, se aplica un pull proporcional a la distancia
relativa hacia base. Si el redondeo absorbe el delta, se garantiza al
menos **±1 unidad** de progreso para que el precio realmente regrese
al ancla aunque sea lentamente.

### Idle boost — tareas olvidadas

Si una tarea no se completa en `idle_boost_after_days` o más, se añade
un push extra hacia arriba que crece logarítmicamente con los días.
Esto hace que tareas "olvidadas" suban de valor incluso si su
`completion_rate` ya estaba en cero.

### Límites de seguridad (todos configurables)

1. **Cap por ejecución**: `Δ` se acota en `[−max_daily_change, +max_daily_change]` (default ±20 %).
2. **Floor**: nunca baja por debajo de `base · min_multiplier` (default 50 %).
3. **Ceiling**: nunca sube por encima de `base · max_multiplier` (default 200 %).

`base_coins` (tareas) y `base_cost` (rewards) se inicializan una sola vez (cuando son `NULL`)
copiando el valor actual. A partir de ahí, el algoritmo se mueve siempre
**alrededor** de ese ancla.

### Reasons (registrados en `*_price_history.reason`)

| Reason                | Cuándo                                                          |
| --------------------- | --------------------------------------------------------------- |
| `low_completion`      | Tarea poco cumplida                                             |
| `high_completion`     | Tarea muy cumplida                                              |
| `difficult_feedback`  | Mucho 😡                                                        |
| `easy_feedback`       | Mucho 😊                                                        |
| `high_redemption`     | Reward muy redimida → encarece                                  |
| `low_redemption`      | Reward poco redimida → abarata                                  |
| `idle_boost`          | Sólo el boost por inactividad contribuyó                        |
| `cooldown_to_base`    | Sin señales y precio se relaja hacia base                       |
| `combined`            | Múltiples señales activas                                       |
| `no_change`           | Resultado igual al anterior (zona neutra y/o redondeo)          |

---

## 4. Configuración (fine-tuning)

Cada niño tiene una fila en `dynamic_pricing_config`. Los padres pueden
ajustar todos los parámetros desde el dashboard (modal **🪙 Precios
dinámicos** en `PapaView`):

| Columna                    | Default                | Significado                                |
| -------------------------- | ---------------------- | ------------------------------------------ |
| `enabled`                  | `1`                    | Si `0`, el cron salta tareas de este niño  |
| `rewards_enabled`          | `1`                    | Si `0`, el cron salta rewards              |
| `lookback_days`            | `7`                    | Ventana histórica                          |
| `weight_completion`        | `0.70`                 | `w₁` (tareas)                              |
| `weight_difficulty`        | `0.30`                 | `w₂` (tareas)                              |
| `weight_redemption`        | `1.00`                 | `w₃` (rewards)                             |
| `completion_threshold_low` | `0.30`                 | Tareas: por debajo → sube                  |
| `completion_threshold_high`| `0.80`                 | Tareas: por encima → baja                  |
| `reward_threshold_low`     | `0.10`                 | Rewards: red./día por debajo → baja        |
| `reward_threshold_high`    | `0.50`                 | Rewards: red./día por encima → sube        |
| `min_multiplier`           | `0.50`                 | Floor relativo al base                     |
| `max_multiplier`           | `2.00`                 | Ceiling relativo al base                   |
| `max_daily_change`         | `0.20`                 | Cap por ejecución                          |
| `cooldown_days`            | `3`                    | Días sin cambio antes de relajar a base    |
| `cooldown_strength`        | `0.10`                 | Fracción del gap (base−current) por run    |
| `idle_boost_after_days`    | `5`                    | Días sin completar antes de aplicar boost  |
| `idle_boost_strength`      | `0.05`                 | Magnitud base del idle boost (escala log)  |
| `cron_expression`          | `'0 0 * * *'`          | **Cuándo corre** (default: medianoche)     |
| `cron_timezone`            | `'America/Santo_Domingo'` | Zona horaria del cron                   |

> Cuando se actualiza la configuración vía
> `PUT /api/tasks/pricing-config`, el servidor llama
> `reloadDynamicPricingScheduler()` para que los cambios al horario
> surtan efecto sin reiniciar el proceso.

---

## 5. Cron job

Registrado al arrancar el servidor (`server.ts → startDynamicPricingScheduler()`).

* Un job por niño habilitado, usando su `cron_expression` y `cron_timezone`.
* Si la tabla no tiene filas (primera instalación), se registra un job
  global con defaults (`0 0 * * *` America/Santo_Domingo).
* El job válida la expresión cron antes de registrar.
* Cada ejecución persiste un registro en `task_price_history` por tarea
  (incluyendo `no_change`) para auditoría.

### Disparar manualmente

```http
POST /api/tasks/pricing/run-now
X-API-Key: ...
```

Disponible también desde el botón **▶️ Ejecutar ahora** del modal del padre.

---

## 6. Endpoints

### Tareas

| Método | Ruta                                  | Descripción                                       |
| ------ | ------------------------------------- | ------------------------------------------------- |
| GET    | `/api/tasks/pricing-config`           | Lee la configuración del niño actual              |
| PUT    | `/api/tasks/pricing-config`           | Actualiza parámetros (recarga el cron)            |
| POST   | `/api/tasks/pricing/run-now`          | Dispara el algoritmo para todos los niños         |
| GET    | `/api/tasks/price-history?limit=50`   | Últimos cambios (todas las tareas)                |
| GET    | `/api/tasks/:id/price-history`        | Historial de una tarea específica                 |

### Rewards

| Método | Ruta                                    | Descripción                                       |
| ------ | --------------------------------------- | ------------------------------------------------- |
| GET    | `/api/rewards/price-history?limit=50`   | Últimos cambios (todos los rewards)               |
| GET    | `/api/rewards/:id/price-history`        | Historial de un reward específico                 |

> El endpoint `POST /api/tasks/pricing/run-now` ya procesa **tareas y rewards**
> en una sola pasada (un solo cron por niño).

---

## 7. UI

### Tarjeta del niño (`UniversalTaskCard`)

Cuando `task.priceTrend !== 'stable'` y `task.coins !== task.baseCoins`,
aparece un badge en la esquina superior izquierda:

* 🔺 rojo → *“¡Esta tarea vale más porque la has saltado!”*
* 🔻 verde → *“¡Esta tarea vale menos porque la haces siempre!”*

### Dashboard del padre (`PapaView`)

Botón 📈 (TrendingUp) en el header → modal con:

1. **Configuración** editable de todos los parámetros de la sección 4
   (incluye toggles separados para tareas y rewards, cooldown, idle boost
   y umbrales de redención).
2. **Tabs Tareas / Rewards** con sus respectivas tablas de historial.
3. **Ejecutar ahora** para validar cambios sin esperar al cron.

---

## 8. Cómo aplicar las migraciones

```bash
cd backend
# 1. Esquema base + tabla de configuración
mysql -h ${MYSQL_HOST} -u ${MYSQL_USER} -p ${MYSQL_DATABASE} \
  < migrations/add_dynamic_pricing.sql

# 2. Rewards + cooldown + idle boost (este PR)
mysql -h ${MYSQL_HOST} -u ${MYSQL_USER} -p ${MYSQL_DATABASE} \
  < migrations/add_dynamic_pricing_rewards_and_cooldown.sql
```

Las migraciones:

1. Agregan `base_coins`, `last_price_change`, `price_trend` a `tasks`,
   y `base_cost`, `last_price_change`, `price_trend` a `rewards`.
2. Crean `task_price_history` y `reward_price_history` (auditoría).
3. Crea `dynamic_pricing_config` y siembra una fila por cada `child` existente con los defaults.
4. Inicializa `base_coins = coins` para todas las tareas.

---

## 9. Tests

El algoritmo es lógica pura, así que se valida con un script ejecutable
con `tsx`. Cubre:

- Función `completionSignal` en los tres regímenes (sube / neutra / baja).
- Cinco *reasons* distintas según qué señal contribuye.
- Cap por `maxDailyChange`.
- Floor y ceiling por `min/max_multiplier`.
- Configs custom (más estrictas).

```bash
cd backend
npx tsx ../docs/dynamic_pricing_test.mjs   # opcional, ver historial git
```

---

## 10. Decisiones de diseño

* **`base_coins` como ancla** → evita que ajustes acumulados a lo largo
  de semanas alejen el precio de su valor de referencia.
* **`price_trend` denormalizado en `tasks`** → el frontend dibuja el
  badge sin pedir el histórico.
* **Reason `no_change` se registra** → permite saber cuándo el cron se
  ejecutó pero la tarea estaba en zona neutra (útil para debugging).
* **Cron por niño** → permite, en multi-tenant futuro, que cada familia
  elija su hora de ajuste sin impactar a las demás.
* **Configuración en BD, no en código** → tunable sin redeploy.
