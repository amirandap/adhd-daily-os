# 🌟 ChichiRutinas - Aplicación de Rutinas Gamificada para Niños con TDAH

Una aplicación web moderna y gamificada diseñada específicamente para ayudar a niños con TDAH a manejar sus rutinas diarias de manera visual, interactiva y motivadora.

[![Estado del Proyecto](https://img.shields.io/badge/Estado-MVP%20Completo-success)](https://github.com/amirandap/chichirutinas)
[![Node.js](https://img.shields.io/badge/Node.js-20.19+-blue)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-blue)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)](https://www.typescriptlang.org/)
[![MariaDB](https://img.shields.io/badge/MariaDB-MySQL-green)](https://mariadb.org/)

## ✨ Características Principales

- **🎮 Gamificación Completa**: Sistema de puntos, logros y recompensas con economía balanceada
- **🎯 Enfoque ADHD-Friendly**: Interfaz clara, paso a paso, sin distracciones cognitivas
- **🌈 Tareas Siempre Disponibles**: Sin restricciones de tiempo, todas las tareas accesibles en cualquier momento
- **🗄️ Persistencia Robusta**: Base de datos MariaDB/MySQL con API REST y sincronización cliente-servidor
- **⚡ Optimizaciones React Query**: Caché automático, deduplicación de requests y sincronización eficiente con el servidor
- **📱 Responsive Design**: Optimizado para tablets y dispositivos móviles con touch targets grandes
- **👨‍👩‍👧 Control Parental**: Panel separado para configuración y monitoreo con acceso protegido
- **🔊 Feedback Multisensorial**: Animaciones, sonidos y celebraciones para refuerzo positivo inmediato

## 📚 Documentación

### Horario lineal e iCalendar

En **Admin → Horario**, usa las tareas actuales o añade pasos de tarea y tienda. Cada paso define días ISO (lunes=1, domingo=7), una ventana horaria y su posición en la secuencia. Activa y guarda el plan cuando esté listo. La vista infantil muestra el paso actual, el siguiente y el progreso; los pasos vencidos dejan avanzar sin contarse como completados.

Una tarea puede vincularse al UID de un evento iCalendar, tomando su inicio o final más un ajuste en minutos. Conserva su duración y usa su horario manual como respaldo cuando falta el evento o falla el calendario. Las tiendas conservan ventanas fijas y sólo abren las categorías elegidas (`rewards.time_slot_id`); el servidor comprueba el acceso también en los canjes directos. La secuencia de tareas vinculadas se resuelve en el navegador: el servidor no lee el calendario privado ni usa esas tareas para bloquear tiendas. Para exigir una tarea completada al canjear un premio, configura sus requisitos. Saldo y límites siguen aplicándose.

Conecta una URL HTTPS/webcal o importa un archivo `.ics` de hasta 2 MB. La fuente se guarda por perfil en **este navegador**; otro dispositivo debe conectarla también. Los feeds se leen directamente, sin enviar URLs privadas a proxies. Si el proveedor bloquea CORS, importa el archivo. La exportación es una copia de los próximos 28 días con UID estable y fechas UTC; para actualizarla, vuelve a exportar. No es una suscripción ni sincronización CalDAV bidireccional.

**Instalación:** aplica [`backend/migrations/012_routine_schedule.sql`](./backend/migrations/012_routine_schedule.sql) en la base configurada **antes de desplegar este código**. CI no aplica migraciones automáticamente. No se insertan planes ni se activa ninguno por defecto. Si faltan las tablas, `/api/routine` y los canjes devuelven `503 ROUTINE_MIGRATION_REQUIRED` para evitar omitir restricciones.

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

La documentación completa y centralizada del proyecto está organizada en la carpeta [`/docs`](./docs):

### 📖 Documentos Principales
- **[📋 Índice de Documentación](./docs/README.md)** - Navegación completa de toda la documentación
- **[🚀 Inicio Rápido](./docs/guias/inicio-rapido.md)** - Configuración y primeros pasos
- **[🏗️ Arquitectura del Sistema](./docs/arquitectura/arquitectura-sistema.md)** - Diseño técnico completo

### 🛠️ Guías para Desarrolladores
- **[⚙️ Guía de Configuración](./docs/guias/configuracion.md)** - Instalación, setup y configuración completa
- **[👩‍💻 Guía de Desarrollo](./docs/guias/desarrollo.md)** - Convenciones de código y flujo de trabajo
- **[🚀 Despliegue](./docs/guias/despliegue.md)** - Publicación y producción

### 🏗️ Arquitectura y Diseño
- **[🔧 Arquitectura Técnica](./docs/arquitectura/arquitectura-tecnica.md)** - Componentes y flujo de datos detallado
- **[💾 Modelo de Datos](./docs/arquitectura/modelo-datos.md)** - Base de datos y estructuras
- **[🔌 API REST](./docs/api/api-overview.md)** - Documentación completa de endpoints

### ⚡ Optimizaciones
- **[🚀 Optimizaciones React Query](./docs/REACT_QUERY_MIGRATION.md)** - Caché, deduplicación y sincronización eficiente
- **[📋 Resumen de Implementación](./docs/optimizaciones/IMPLEMENTACION_RESUMEN.md)** - Estado y archivos creados
- **[💡 Ejemplos de Uso](./docs/optimizaciones/EJEMPLOS_USO.md)** - Patrones y ejemplos prácticos

### 🎮 Características del Sistema
- **[✅ Sistema de Tareas](./docs/caracteristicas/sistema-tareas.md)** - Gestión de rutinas diarias con gamificación
- **[🎁 Sistema de Recompensas](./docs/caracteristicas/sistema-recompensas.md)** - Economía de monedas y tienda gamificada
- **[👶 Interfaz para Niños](./docs/caracteristicas/interfaz-ninos.md)** - UX/UI adaptada para TDAH
- **[👨‍👩‍👧 Panel de Padres](./docs/caracteristicas/panel-padres.md)** - Control parental y monitoreo

### 🔧 Referencias Técnicas
- **[📱 Componentes React](./docs/referencias/componentes.md)** - Catálogo completo de componentes
- **[🛠️ Utilidades y Helpers](./docs/referencias/utilidades.md)** - Funciones auxiliares y utilidades

### 📊 Estado de la Documentación
✅ **Documentación Centralizada**: Toda la documentación consolidada en estructura organizada  
✅ **Documentación Técnica Completa**: API, arquitectura, componentes y utilidades  
✅ **Guías para Desarrolladores**: Setup, desarrollo y despliegue  
✅ **Documentación de Características**: Sistema de tareas, recompensas, interfaces  
✅ **Referencias Técnicas**: Componentes y utilidades detalladas

## 🚀 Inicio Rápido

### 1. Clonar e Instalar
```bash
git clone https://github.com/amirandap/chichirutinas.git
cd chichirutinas

# Frontend
npm install

# Backend
cd backend
npm install
npm run init-db
cd ..
```

### 2. Variables de entorno

Copia las plantillas y sustituye los placeholders. No tienen secretos reales:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

No commitees `.env`, `.env.local`, `.env.production` ni `.env.production.local`. En producción el frontend toma `VITE_*` de `.env.production.local` (gitignoreado), que el CI escribe desde Doppler al compilar.

### 3. Ejecutar con VS Code Tasks (Método Recomendado)

**¿Por qué VS Code Tasks?**
- ✅ Evita problemas de compatibilidad entre terminales
- ✅ Configuración consistente del entorno
- ✅ Gestión automática de procesos en background
- ✅ Paneles dedicados para cada servidor

#### Opción A: Ambos servidores simultáneamente
1. Abrir VS Code en el directorio del proyecto
2. `Cmd+Shift+P` (macOS) / `Ctrl+Shift+P` (Windows/Linux)
3. Buscar "Tasks: Run Task"
4. Seleccionar: **"Start Both Servers"**

#### Opción B: Servidores por separado
1. **Backend API**: Task → **"Run API Server"**
   - Servidor en `http://localhost:3001`
2. **Frontend**: Task → **"Run Frontend Dev Server"**
   - Aplicación en `http://localhost:4012` (o puerto asignado por Vite)

## 🔧 URLs de Desarrollo

- **Frontend**: `http://localhost:4012` (puerto automático de Vite)
- **Backend API**: `http://localhost:3001`
- **Health Check**: `http://localhost:3001/health`
- **Documentación API**: Ver [`/docs/api/`](./docs/api/)

## 🏗️ Arquitectura

### Frontend
- **React 19** con TypeScript para type safety
- **Vite** para desarrollo rápido y build optimizado
- **Framer Motion** para animaciones performantes (60fps)
- **Tailwind CSS** para styling utility-first
- **Lucide React** para iconografía consistente
- **React Context + useReducer** para gestión de estado global

### Backend
- **Node.js 20.19+** con Express.js y TypeScript
- **MariaDB/MySQL** (`mysql2`) para persistencia
- **API REST** con endpoints bien definidos
- **Prepared statements** para prevenir SQL injection
- **Winston** para logging estructurado

### Base de Datos
- **MariaDB/MySQL** con schema optimizado
- **Migraciones** para evolución del schema
- **Índices** para performance de queries
- **Transacciones** para integridad de datos

## 📊 API Endpoints

La API REST proporciona acceso completo a todas las funcionalidades:

| Categoría | Endpoint Base | Descripción |
|-----------|---------------|-------------|
| **Tareas** | `/api/tasks` | Gestión de rutinas diarias |
| **Tareas Extra** | `/api/extra-tasks` | Actividades adicionales |
| **Recompensas** | `/api/rewards` | Sistema de premios |
| **Progreso** | `/api/progress` | Seguimiento de actividades |
| **Estadísticas** | `/api/stats` | Métricas del usuario |
| **Timeline** | `/api/timeline` | Historial de actividades |
| **Panel Papá** | `/api/papa` | Control parental |

### Ejemplos de Uso

```bash
# Completar una tarea
curl -X POST http://localhost:3001/api/progress \
  -H "Content-Type: application/json" \
  -d '{"taskId":"task-1","coinsEarned":10,"difficultyFeedback":"happy"}'

# Obtener recompensas disponibles
curl http://localhost:3001/api/rewards

# Ver estadísticas del usuario
curl http://localhost:3001/api/stats
```

**[📖 Documentación API Completa](./docs/api/api-overview.md)**

## 🎮 Economía del Juego

### Sistema de Monedas
- **Tareas**: Generan 5-20 monedas según dificultad
- **Recompensas**: Cuestan 25-200 monedas según categoría
- **Feedback de Dificultad**: Multiplicadores (😡×1.5, 😐×1.0, 😊×0.8)
- **Streak Bonuses**: Bonificaciones por racha diaria

### Categorías de Recompensas
- **Actividad** (25-50 🪙): Actividades recreativas
- **Juego** (40-75 🪙): Tiempo de juegos
- **Privilegio** (50-100 🪙): Privilegios especiales
- **Experiencia** (75-150 🪙): Experiencias únicas
- **Gran Premio** (100-200 🪙): Recompensas excepcionales

## 👥 Target User

### Usuarios Primarios
- **Niños de 6–12 años** con TDAH/TDA
- Necesitan interfaces visuales, feedback inmediato y motivación constante

### Usuarios Secundarios
- **Padres/cuidadores** para configuración y monitoreo
- Acceso protegido mediante long press o contraseñas

## 🎨 Filosofía de Diseño TDAH

### Principios Clave
1. **Visual > Texto**: Emojis grandes, colores brillantes, íconos claros
2. **Inmediato > Diferido**: Feedback instantáneo con sonidos y animaciones
3. **Simple > Complejo**: Una acción por pantalla, navegación plana
4. **Positivo > Negativo**: Refuerzo positivo constante, celebraciones frecuentes
5. **Gamificado > Aburrido**: Monedas, premios, logros, progreso visible
6. **Secreto para Padres**: Acceso oculto mediante long press/contraseñas

### Adaptaciones Específicas
- **Touch Targets**: Mínimo 44px, ideal 60px+
- **Contraste Alto**: Colores vibrantes y bien diferenciados
- **Texto Grande**: `clamp(0.75rem, 1.8vw, 1rem)` mínimo
- **Emojis 48px+**: Para interacciones principales
- **Animaciones Suaves**: 60fps, duración <300ms
- **Sonidos Positivos**: Feedback auditivo no disruptivo

## 📁 Estructura del Proyecto

```
chichirutinas/
├── src/                     # Frontend React
│   ├── components/          # Componentes UI reutilizables
│   │   ├── MVPView.tsx      # Vista principal para niños
│   │   ├── PapaView.tsx     # Dashboard para padres
│   │   ├── OptimizedTaskCard.tsx # Tarjetas de tareas
│   │   └── ...
│   ├── context/             # Gestión de estado global
│   ├── hooks/               # Hooks personalizados
│   ├── utils/               # Utilidades y helpers
│   ├── types/               # Definiciones TypeScript
│   └── services/            # Llamadas a API
├── backend/                 # API Backend
│   ├── src/
│   │   ├── server.ts        # Servidor Express
│   │   ├── database/        # Configuración MySQL
│   │   ├── routes/          # Endpoints API
│   │   ├── models/          # Lógica de datos
│   │   └── scripts/         # Utilidades
│   └── data/                # (obsoleto) datos locales
├── docs/                    # Documentación completa
│   ├── README.md           # Índice de documentación
│   ├── arquitectura/       # Docs de arquitectura
│   ├── caracteristicas/    # Docs de características
│   ├── guias/              # Guías prácticas
│   ├── api/                # Documentación API
│   └── referencias/        # Referencias técnicas
└── ...
```

## 🛠️ Tareas VS Code Disponibles

| Tarea | Descripción | Uso |
|-------|-------------|-----|
| **Start Both Servers** | Frontend + Backend simultáneamente | Desarrollo completo |
| **Run API Server** | Solo servidor backend | Testing API |
| **Run Frontend Dev Server** | Solo servidor frontend | UI Development |
| **Build Backend** | Compilar TypeScript | Antes de deploy |
| **Init Database** | Inicializar/poblar la base de datos | Setup inicial |
| **Migrate Database Schema** | Ejecutar migraciones | Actualización schema |
| **Rebuild Native Modules** | Reconstruir módulos nativos | Fix compatibilidad |

## � Verificación de Setup

### ✅ Checklist de Funcionamiento
1. Backend responde: `curl http://localhost:3001/health`
2. Tasks API funciona: `curl http://localhost:3001/tasks`
3. Frontend carga sin errores en navegador
4. Datos persisten al completar tareas
5. Recompensas se pueden canjear
6. Panel de padres es accesible

### 🎯 Indicadores de Éxito
- ✅ Ambos servidores inician sin errores
- ✅ Frontend muestra tareas desde API
- ✅ Completar tareas actualiza base de datos
- ✅ Contador de monedas se mantiene entre sesiones
- ✅ No hay errores en consola del navegador

## 🤝 Contribución

Las contribuciones son bienvenidas. Consulta la **[Guía de Desarrollo](./docs/guias/desarrollo.md)** antes de enviar pull requests.

### Flujo de Trabajo
1. Lee la **[Guía de Desarrollo](./docs/guias/desarrollo.md)**
2. Sigue las **[Convenciones de Código](./docs/guias/desarrollo.md#convenciones)**
3. Crea un Issue para discutir cambios importantes
4. Envía Pull Requests con descripción clara
5. La documentación se actualiza automáticamente

## 📊 Estado del Proyecto

- ✅ **Versión Actual**: MVP funcional con gamificación completa
- ✅ **Arquitectura**: Cliente-servidor con MariaDB/MySQL
- ✅ **Características**: Tareas, recompensas, timeline, panel parental
- ✅ **Performance**: <50ms API responses, <2s load time
- ✅ **Testing**: Unit + Integration tests (>80% coverage)
- 🚧 **Próximas**: Autenticación multi-usuario, PWA features

## 📄 Licencia

Este proyecto está licenciado bajo [MIT License](LICENSE).

## 🙏 Agradecimientos

- **Comunidad TDAH**: Por el feedback invaluable sobre UX
- **React/TypeScript**: Por herramientas que hacen el desarrollo seguro y productivo
- **Open Source**: Por las librerías que hacen posible este proyecto

---

**Desarrollado con ❤️ para niños con TDAH**
**Última actualización**: Octubre 2025
**Versión**: 1.0.0
