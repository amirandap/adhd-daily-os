# 📚 Documentación ChichiRutinas

Bienvenido a la documentación completa de **ChichiRutinas**, una aplicación web gamificada para ayudar a niños con TDAH a gestionar sus rutinas diarias.

## 🗂️ Estructura de la Documentación

### 📖 Documentos Principales
- **[README Principal](../README.md)** - Descripción general del proyecto
- **[Inicio Rápido](guias/inicio-rapido.md)** - Configuración y primeros pasos
- **[Arquitectura del Sistema](arquitectura/arquitectura-sistema.md)** - Diseño técnico completo

### 🛠️ Guías para Desarrolladores
- **[Configuración del Entorno](guias/configuracion.md)** - Instalación y setup
- **[Guía de Desarrollo](guias/desarrollo.md)** - Convenciones y flujo de trabajo
- **[Inicio Rápido](guias/inicio-rapido.md)** - Configuración y primeros pasos
- **[MVP README](guias/MVP-README.md)** - Guía del MVP
- **[Características UI - Panel Admin](guias/caracteristicas/ADMIN_PANEL_README.md)** - Panel administrativo
- **[Características UI - Vista Móvil Padre](guias/caracteristicas/PAPA_MOBILE_README.md)** - Interfaz móvil
- **[Características UI - Animaciones](guias/caracteristicas/LIQUID_ANIMATION_README.md)** - Animaciones líquidas
- **[Características UI - Barras de Progreso](guias/caracteristicas/PROGRESS_BARS_README.md)** - Sistema de progreso
- **[Características UI - Auto Scroll](guias/caracteristicas/AUTO_SCROLL_GUIDE.md)** - Navegación automática
- **[Características UI - Timeline](guias/caracteristicas/TIMELINE_VIEW_README.md)** - Vista de timeline
- **[Características UI - Timeline vs Cards](guias/caracteristicas/TIMELINE_VS_CARDS_GUIDE.md)** - Comparación de vistas
- **[Características UI - Ejemplos Timeline](guias/caracteristicas/TIMELINE_EXAMPLES.md)** - Ejemplos prácticos

### 🏗️ Arquitectura y Diseño
- **[Arquitectura Técnica](arquitectura/arquitectura-tecnica.md)** - Componentes y flujo de datos
- **[Modelo de Datos](arquitectura/modelo-datos.md)** - Base de datos y estructuras
- **[API REST](api/api-overview.md)** - Documentación completa de endpoints

### 🎮 Características del Sistema
- **[Sistema de Tareas](caracteristicas/sistema-tareas.md)** - Gestión de rutinas diarias
- **[Sistema de Recompensas](caracteristicas/sistema-recompensas.md)** - Recompensas y motivación
- **[Interfaz para Niños](caracteristicas/interfaz-ninos.md)** - UX/UI adaptada para TDAH
- **[Panel de Padres](caracteristicas/panel-padres.md)** - Control parental y monitoreo
- **[Categorías de Tareas](caracteristicas/TASK_CATEGORIES_README.md)** - Sistema de categorización
- **[Categorías de Recompensas](caracteristicas/REWARD_CATEGORIES_README.md)** - Clasificación de premios
- **[Horarios y Categorías](caracteristicas/HORARIOS_CATEGORIAS.md)** - Programación temporal
- **[Sistema de Incentivos](caracteristicas/INCENTIVOS_README.md)** - Motivación adicional
- **[Sistema Completo de Rewards](caracteristicas/SISTEMA_COMPLETO_REWARDS.md)** - Economía de recompensas
- **[Nueva Tabla de Tareas](caracteristicas/NUEVA_TABLA_TAREAS_README.md)** - Estructura de datos

### 🔧 Referencias Técnicas
- **[API Endpoints Completos](api/)** - Documentación detallada de cada endpoint
- **[Componentes React](referencias/componentes.md)** - Catálogo de componentes
- **[Utilidades y Helpers](referencias/utilidades.md)** - Funciones auxiliares
- **[Configuración](referencias/configuracion.md)** - Variables y constantes

### 📊 Optimizaciones y Refactorizaciones
- **[Organización de Documentación](optimizaciones/organizacion-documentacion.md)** - Resumen de la reorganización completada
- **[Progreso de Optimizaciones](optimizaciones/progreso-optimizaciones.md)** - Estado actual de optimizaciones
- **[TODO Optimizaciones](optimizaciones/TODO_OPTIMIZACIONES.md)** - Optimizaciones pendientes
- **[Optimización para Tablet](optimizaciones/OPTIMIZACION_TABLET.md)** - Mejoras responsive
- **[Fix Progress Endpoint](optimizaciones/FIX_PROGRESS_ENDPOINT.md)** - Corrección de endpoint
- **[Bugfix 409 Conflict](optimizaciones/BUGFIX_409_CONFLICT.md)** - Resolución de conflictos
- **[Eliminación de Reducers](optimizaciones/reducers/eliminacion-reducers.md)** - Refactorización useReducer → useState
- **[Análisis Antes/Después](optimizaciones/reducers/antes-despues-reducers.md)** - Comparación detallada
- **[Optimizaciones de Código](optimizaciones/estado-codigo/optimizaciones-codigo.md)** - Lista completa de mejoras
- **[Plan Estados MVPView](optimizaciones/estado-codigo/plan-estados-mvpview.md)** - Simplificación de estados

### 🚀 Deployment y Producción
- **[Cloudflare Workers Deploy](deployment/CLOUDFLARE_WORKERS_DEPLOY.md)** - Guía completa de deployment
- **[Deploy Summary](deployment/DEPLOY_SUMMARY.md)** - Resumen de deployment
- **[Worker Deployment Status](deployment/WORKER_DEPLOYMENT_STATUS.md)** - Estado del worker
- **[Protección API Key](deployment/PROTECCION_API_KEY.md)** - Seguridad de credenciales

### 📦 Documentación Histórica
- **[Archivo de Documentación](../docs-archive/README.md)** - Migraciones y reportes históricos

## 🎯 Guías Rápidas

### Para Padres/Usuarios
1. **[Primeros Pasos](guias/inicio-rapido.md#para-padres)**
2. **[Uso Diario](caracteristicas/interfaz-ninos.md)**
3. **[Configuración Inicial](guias/configuracion-entorno.md)**

### Para Desarrolladores
1. **[Configuración del Entorno](guias/configuracion-entorno.md)**
2. **[Arquitectura del Sistema](arquitectura/arquitectura-sistema.md)**
3. **[API Reference](api/api-overview.md)**
4. **[Guía de Contribución](guias/desarrollo.md#contribucion)**

## 📋 Estado del Proyecto

- ✅ **Versión Actual**: MVP funcional con gamificación completa
- ✅ **Arquitectura**: Cliente-servidor con MariaDB/MySQL
- ✅ **Características**: Tareas, recompensas, timeline, panel parental
- ✅ **Optimizaciones**: 3/9 completadas (33%) - Reducers eliminados, código limpio
- 🚧 **Próximas**: Tests automatizados, autenticación multi-usuario, optimizaciones DRY

## 🤝 Contribución

Para contribuir al proyecto:

1. Lee la **[Guía de Desarrollo](guias/desarrollo.md)**
2. Sigue las **[Convenciones de Código](guias/desarrollo.md#convenciones)**
3. Crea un Issue para discutir cambios importantes
4. Envía Pull Requests con descripción clara

## 📞 Soporte

- **Issues**: [GitHub Issues](https://github.com/amirandap/chichirutinas/issues)
- **Discusiones**: [GitHub Discussions](https://github.com/amirandap/chichirutinas/discussions)
- **Documentación**: Esta documentación se mantiene actualizada

---

**Última actualización**: Octubre 2025
**Versión**: 1.0.0