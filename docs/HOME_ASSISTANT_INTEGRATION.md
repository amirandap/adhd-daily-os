# 🏠 Integración con Home Assistant

## ¿Qué es esto?

Algunos premios pueden ejecutar acciones automáticas en Home Assistant cuando el niño los canjea. Por ejemplo:
- **30 minutos adicionales de TV** → Incrementa `sensor.tv_current_balance` en 30
- **Encender luces de colores** → Activa `light.habitacion_colors`
- **Activar modo película** → Ejecuta script de Home Assistant

## Configuración

### 1. Obtener Long-Lived Access Token de Home Assistant

1. Ve a tu perfil en Home Assistant: `http://homeassistant.local:8123/profile`
2. Baja hasta "Long-Lived Access Tokens"
3. Click en "Create Token"
4. Dale un nombre: "ChichiRutinas Backend"
5. Copia el token generado (solo se muestra una vez)

### 2. Configurar variables de entorno

En `backend/.env`:
```bash
HA_URL=http://homeassistant.local:8123
HA_TOKEN=tu_token_largo_aqui
```

### 3. Configurar premios en Airtable

En la tabla `Rewards`, agrega un campo `ha_action` (tipo `Long text`) con formato JSON:

#### Ejemplo 1: Incrementar sensor (30 min de TV)
```json
{
  "type": "increment_sensor",
  "entity_id": "sensor.tv_current_balance",
  "value": 30
}
```

#### Ejemplo 2: Llamar servicio (encender luz)
```json
{
  "type": "call_service",
  "entity_id": "light.habitacion_chichi",
  "service": "light.turn_on",
  "data": {
    "brightness": 255,
    "rgb_color": [255, 0, 255]
  }
}
```

#### Ejemplo 3: Toggle entidad (encender/apagar)
```json
{
  "type": "toggle_entity",
  "entity_id": "switch.modo_juego"
}
```

## Tipos de acciones soportadas

### `increment_sensor`
Incrementa el valor de un sensor numérico (ideal para temporizadores).

**Campos:**
- `type`: `"increment_sensor"`
- `entity_id`: ID del sensor (ej: `"sensor.tv_balance"`)
- `value`: Cantidad a sumar (ej: `30` para 30 minutos)

**Ejemplo de uso:**
- 30 min adicionales de TV
- 15 min más de videojuegos
- +1 punto en sistema de estrellas

---

### `call_service`
Ejecuta cualquier servicio de Home Assistant.

**Campos:**
- `type`: `"call_service"`
- `entity_id`: Entidad objetivo
- `service`: Servicio a llamar (formato: `domain.service`)
- `data`: (opcional) Parámetros adicionales del servicio

**Ejemplos:**
- Encender luces: `"light.turn_on"`
- Reproducir música: `"media_player.play_media"`
- Ejecutar script: `"script.modo_pelicula"`

---

### `toggle_entity`
Alterna el estado de una entidad (on ↔ off).

**Campos:**
- `type`: `"toggle_entity"`
- `entity_id`: Entidad a alternar

**Ejemplos:**
- Switch de modo juego
- Luz del cuarto
- Ventilador

## Comportamiento

- ✅ Si Home Assistant no está configurado (sin `HA_TOKEN`), las acciones se saltan silenciosamente
- ✅ Si la acción de HA falla, la redención del premio continúa normalmente
- ✅ El frontend recibe confirmación de si la acción de HA se ejecutó o no
- 📊 Todos los intentos se loguean en la consola del backend

## Seguridad

⚠️ **Importante**: El `HA_TOKEN` da acceso completo a Home Assistant. Mantenlo seguro:
- No lo subas al repositorio (está en `.gitignore`)
- Usa variables de entorno en producción
- Considera crear un usuario específico en HA con permisos limitados

## Troubleshooting

**Error: "HA_TOKEN no configurado"**
→ Agrega `HA_TOKEN` a tu archivo `.env`

**Error: "Error obteniendo estado del sensor"**
→ Verifica que el `entity_id` existe en Home Assistant
→ Revisa que el token tiene permisos

**Error: "Error llamando servicio"**
→ Verifica el formato del servicio: `domain.service_name`
→ Revisa que los parámetros en `data` son correctos

**La acción no se ejecuta pero no hay error**
→ Revisa los logs del backend con `npm run dev`
→ Verifica conectividad con Home Assistant

## Ejemplo completo en Airtable

| reward_id | name | cost | emoji | ha_action |
|-----------|------|------|-------|-----------|
| tv_30min | 30 min TV Extra | 100 | 📺 | `{"type":"increment_sensor","entity_id":"sensor.tv_current_balance","value":30}` |
| luces_colores | Luces de Colores | 50 | 🌈 | `{"type":"call_service","entity_id":"light.habitacion","service":"light.turn_on","data":{"effect":"colorloop"}}` |
| modo_pelicula | Modo Película | 150 | 🎬 | `{"type":"call_service","entity_id":"script.modo_pelicula","service":"script.turn_on"}` |
