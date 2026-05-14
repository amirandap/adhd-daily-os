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
                       │ (lógica pura)        │    │  · UPDATE tasks      │
                       └──────────────────────┘    │  · INSERT history    │
                                                   └──────────┬───────────┘
                                                              ▼
                                              tasks.coins / tasks.price_trend
                                              task_price_history (auditoría)
```

Tres piezas:

| Pieza                                   | Responsabilidad                                   |
| --------------------------------------- | ------------------------------------------------- |
| `backend/src/services/dynamicPricing.ts`| Algoritmo puro, sin I/O — testeable               |
| `backend/src/jobs/dailyPriceAdjustment.ts` | Cron + I/O (lectura señales, persistencia)     |
| `backend/migrations/add_dynamic_pricing.sql` | Esquema + tabla de configuración             |

---

## 2. Señales de entrada (ventana = `lookback_days`, default 7)

| Señal                      | Cómo se calcula                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `completion_rate` (0–1)    | `días distintos con un complete / lookback_days`                                                               |
| `avg_difficulty` (-1..+1)  | promedio de `difficulty_feedback` mapeado: `angry=-1`, `neutral=0`, `happy=+1` (sólo entradas con feedback)   |

Se leen con una sola query agregada por tarea (`AVG(CASE difficulty_feedback ...)` y `COUNT(DISTINCT DATE(timestamp))`).

---

## 3. Fórmula

```
Δ = w₁ · f(r) + w₂ · (-d̄)

f(r) = +1·(low − r)/low                  si r < low      (sube)
       0                                  si low ≤ r ≤ high
       −1·(r − high)/(1 − high)          si r > high     (baja)
```

* `w₁ = weight_completion` (default `0.7`)
* `w₂ = weight_difficulty` (default `0.3`)

### Límites de seguridad (todos configurables)

1. **Cap por ejecución**: `Δ` se acota en `[−max_daily_change, +max_daily_change]` (default ±20 %).
2. **Floor**: nunca baja por debajo de `base_coins · min_multiplier` (default 50 %).
3. **Ceiling**: nunca sube por encima de `base_coins · max_multiplier` (default 200 %).

`base_coins` se inicializa una sola vez (cuando es `NULL`) copiando el `coins` actual. A partir de ahí, el algoritmo se mueve siempre **alrededor** de ese ancla — es lo que evita la deriva descontrolada.

### Reason (registrado en `task_price_history.reason`)

| Reason                | Cuándo se asigna                                              |
| --------------------- | ------------------------------------------------------------- |
| `low_completion`      | Solo `f(r)` contribuye y es positivo                          |
| `high_completion`     | Solo `f(r)` contribuye y es negativo                          |
| `difficult_feedback`  | Solo `d̄` contribuye y empuja hacia arriba                    |
| `easy_feedback`       | Solo `d̄` contribuye y empuja hacia abajo                     |
| `combined`            | Ambas señales contribuyen                                     |
| `no_change`           | El precio resultante es igual al anterior (zona neutra)       |

---

## 4. Configuración (fine-tuning)

Cada niño tiene una fila en `dynamic_pricing_config`. Los padres pueden
ajustar todos los parámetros desde el dashboard (modal **🪙 Precios
dinámicos** en `PapaView`):

| Columna                    | Default                | Significado                                |
| -------------------------- | ---------------------- | ------------------------------------------ |
| `enabled`                  | `1`                    | Si `0`, el cron salta a este niño          |
| `lookback_days`            | `7`                    | Ventana histórica                          |
| `weight_completion`        | `0.70`                 | `w₁`                                       |
| `weight_difficulty`        | `0.30`                 | `w₂`                                       |
| `completion_threshold_low` | `0.30`                 | Por debajo → sube                          |
| `completion_threshold_high`| `0.80`                 | Por encima → baja                          |
| `min_multiplier`           | `0.50`                 | Floor relativo a `base_coins`              |
| `max_multiplier`           | `2.00`                 | Ceiling relativo a `base_coins`            |
| `max_daily_change`         | `0.20`                 | Cap por ejecución                          |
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

| Método | Ruta                                  | Descripción                                       |
| ------ | ------------------------------------- | ------------------------------------------------- |
| GET    | `/api/tasks/pricing-config`           | Lee la configuración del niño actual              |
| PUT    | `/api/tasks/pricing-config`           | Actualiza parámetros (recarga el cron)            |
| POST   | `/api/tasks/pricing/run-now`          | Dispara el algoritmo para todos los niños         |
| GET    | `/api/tasks/price-history?limit=50`   | Últimos cambios (todas las tareas)                |
| GET    | `/api/tasks/:id/price-history`        | Historial de una tarea específica                 |

---

## 7. UI

### Tarjeta del niño (`UniversalTaskCard`)

Cuando `task.priceTrend !== 'stable'` y `task.coins !== task.baseCoins`,
aparece un badge en la esquina superior izquierda:

* 🔺 rojo → *“¡Esta tarea vale más porque la has saltado!”*
* 🔻 verde → *“¡Esta tarea vale menos porque la haces siempre!”*

### Dashboard del padre (`PapaView`)

Botón 📈 (TrendingUp) en el header → modal con:

1. **Configuración** editable de todos los parámetros de la sección 4.
2. **Tabla de historial** con tarea, antes → después, razón, completion_rate, dificultad y timestamp.
3. **Ejecutar ahora** para validar cambios sin esperar al cron.

---

## 8. Cómo aplicar la migración

```bash
cd backend
mysql -h ${MYSQL_HOST} -u ${MYSQL_USER} -p ${MYSQL_DATABASE} \
  < migrations/add_dynamic_pricing.sql
```

La migración:

1. Agrega `base_coins`, `last_price_change`, `price_trend` a `tasks`.
2. Crea `task_price_history` (auditoría).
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
