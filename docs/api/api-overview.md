# 🔌 API REST de ChichiRutinas

## 📋 Descripción General

La API REST de ChichiRutinas proporciona acceso completo a todas las funcionalidades del sistema de gestión de rutinas gamificadas. Está diseñada para ser simple, consistente y eficiente.

### 🏗️ Arquitectura
- **Framework**: Express.js con TypeScript
- **Base de datos**: SQLite con better-sqlite3
- **Autenticación**: Sin autenticación (diseño para uso local)
- **Formato**: JSON para requests/responses
- **Prefijo**: Todos los endpoints comienzan con `/api/`

### 🌐 Endpoints Disponibles

| Categoría | Endpoint Base | Descripción |
|-----------|---------------|-------------|
| **Tareas** | `/api/tasks` | Gestión de rutinas diarias |
| **Tareas Extra** | `/api/extra-tasks` | Actividades adicionales |
| **Recompensas** | `/api/rewards` | Sistema de premios |
| **Progreso** | `/api/progress` | Seguimiento de actividades |
| **Estadísticas** | `/api/stats` | Métricas del usuario |
| **Timeline** | `/api/timeline` | Historial de actividades |
| **Panel Papá** | `/api/papa` | Control parental |

## 📊 Modelos de Datos

### Task (Tarea)
```typescript
interface Task {
  id: string;              // Identificador único
  name: string;            // Nombre de la tarea
  description: string;     // Descripción detallada
  skill: SkillCategory;    // Categoría de habilidad
  coins: number;           // Monedas que otorga
  completed: boolean;      // Estado de completación
  emoji: string;           // Ícono representativo
  startTime?: string;      // Hora de inicio (HH:MM)
  endTime?: string;        // Hora de fin (HH:MM)
  bonusTime?: number;      // Tiempo extra en minutos
}
```

### Reward (Recompensa)
```typescript
interface Reward {
  id: string;           // Identificador único
  name: string;         // Nombre de la recompensa
  type: string;         // Categoría (entertainment, food, etc.)
  cost: number;         // Costo en monedas
  emoji: string;        // Ícono representativo
}
```

### UserProgress (Progreso)
```typescript
interface UserProgress {
  id: number;                    // ID autoincremental
  taskId: string;                // ID de la tarea
  completed: boolean;            // Estado
  completedAt: string;           // Timestamp ISO
  coinsEarned: number;           // Monedas ganadas
  difficultyFeedback?: 'angry' | 'neutral' | 'happy';
}
```

### UserStats (Estadísticas)
```typescript
interface UserStats {
  totalCoins: number;      // Total de monedas acumuladas
  tasksCompleted: number;  // Total de tareas completadas
  currentStreak: number;   // Racha actual de días
}
```

## 🔄 Estados HTTP

| Código | Significado | Uso |
|--------|-------------|-----|
| `200` | OK | Operación exitosa |
| `201` | Created | Recurso creado |
| `400` | Bad Request | Datos inválidos |
| `404` | Not Found | Recurso no encontrado |
| `409` | Conflict | Conflicto (ej: tarea ya completada) |
| `500` | Internal Server Error | Error del servidor |

## 📅 Formatos de Fecha/Hora

- **Fechas**: `YYYY-MM-DD` (ISO 8601 date)
- **Timestamps**: `YYYY-MM-DDTHH:MM:SS.sssZ` (ISO 8601)
- **Horas**: `HH:MM` (24-hour format)

## 📖 Documentación Detallada

### 🎯 [Tareas](tasks.md)
Gestión completa del sistema de rutinas diarias.

**Endpoints principales:**
- `GET /api/tasks` - Listar todas las tareas
- `POST /api/tasks` - Crear nueva tarea
- `PUT /api/tasks/:id` - Actualizar tarea
- `DELETE /api/tasks/:id` - Eliminar tarea

### ➕ [Tareas Extra](extra-tasks.md)
Actividades adicionales no incluidas en la rutina regular.

**Endpoints principales:**
- `GET /api/extra-tasks` - Listar tareas extra
- `POST /api/extra-tasks` - Crear tarea extra
- `PUT /api/extra-tasks/:id` - Actualizar tarea extra
- `DELETE /api/extra-tasks/:id` - Eliminar tarea extra

### 🎁 [Recompensas](rewards.md)
Sistema de premios y tienda gamificada.

**Endpoints principales:**
- `GET /api/rewards` - Listar recompensas
- `POST /api/rewards` - Crear recompensa
- `PUT /api/rewards/:id` - Actualizar recompensa
- `DELETE /api/rewards/:id` - Eliminar recompensa
- `POST /api/rewards/:id/redeem` - Canjear recompensa

### 📈 [Progreso](progress.md)
Seguimiento de actividades y monedas.

**Endpoints principales:**
- `GET /api/progress` - Obtener progreso completo
- `POST /api/progress` - Completar tarea
- `POST /api/progress/extra` - Añadir monedas extra
- `POST /api/progress/uncomplete` - Desmarcar tarea

### 📊 [Estadísticas](stats.md)
Métricas y estadísticas del usuario.

**Endpoints principales:**
- `GET /api/stats` - Obtener estadísticas
- `PUT /api/stats` - Actualizar estadísticas
- `POST /api/stats/reset` - Reiniciar día

### ⏰ [Timeline](timeline.md)
Historial cronológico de actividades.

**Endpoints principales:**
- `GET /api/timeline` - Timeline completo
- `GET /api/timeline/today` - Actividades de hoy
- `GET /api/timeline/date/:date` - Actividades por fecha
- `GET /api/timeline/stats` - Estadísticas del timeline

### 👨‍👩‍👧 [Panel Papá](papa.md)
Funcionalidades específicas para padres/tutores.

**Endpoints principales:**
- `GET /api/papa/timeline/:date` - Timeline detallado por fecha
- `GET /api/papa/stats` - Estadísticas diarias

## 🔧 Uso Programático

### JavaScript/TypeScript
```typescript
// Completar una tarea
const response = await fetch('/api/progress', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    taskId: 'task-1',
    coinsEarned: 10,
    difficultyFeedback: 'happy'
  })
});

// Obtener tareas
const tasks = await fetch('/api/tasks').then(r => r.json());
```

### cURL Examples
```bash
# Completar tarea
curl -X POST http://localhost:3001/api/progress \
  -H "Content-Type: application/json" \
  -d '{"taskId":"task-1","coinsEarned":10,"difficultyFeedback":"happy"}'

# Obtener recompensas
curl http://localhost:3001/api/rewards
```

## 🧪 Testing

### Health Check
```bash
curl http://localhost:3001/health
# Response: {"status":"ok","timestamp":"2025-10-12T..."}
```

### Verificar Conectividad
```bash
# Backend
curl http://localhost:3001/api/tasks | head -20

# Frontend (desde navegador)
# http://localhost:4012
```

## 🔒 Consideraciones de Seguridad

- **Uso Local**: Diseñado para ejecución en red local
- **Sin Autenticación**: No implementa auth por simplicidad
- **Validación**: Todos los inputs se validan en backend
- **CORS**: Habilitado para desarrollo local
- **SQL Injection**: Prevenido con prepared statements

## 🚀 Próximas Funcionalidades

- Autenticación multi-usuario
- Rate limiting
- API versioning
- Webhooks para integraciones
- Caché y optimizaciones de performance

---

**Base URL Desarrollo**: `http://localhost:3001/api/`
**Versión API**: 1.0.0
**Última actualización**: Octubre 2025