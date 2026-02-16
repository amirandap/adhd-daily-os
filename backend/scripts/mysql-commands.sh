#!/bin/bash
# ====================================================
# ChichiRutinas - Comandos de Migración MySQL
# ====================================================

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ====================================================
# FUNCIONES HELPER
# ====================================================

print_header() {
    echo -e "\n${BLUE}========================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}========================================${NC}\n"
}

print_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

# ====================================================
# COMANDOS PRINCIPALES
# ====================================================

# Comando: help
if [ "$1" = "help" ] || [ -z "$1" ]; then
    print_header "COMANDOS DISPONIBLES"
    echo "  npm run mysql:test         - Verificar conexión MySQL"
    echo "  npm run mysql:migrate      - Migrar datos de Airtable a MySQL"
    echo "  npm run mysql:backup       - Crear backup de MySQL"
    echo "  npm run mysql:restore      - Restaurar backup de MySQL"
    echo "  npm run mysql:stats        - Ver estadísticas de datos"
    echo "  npm run mysql:switch-on    - Activar MySQL (USE_MYSQL=true)"
    echo "  npm run mysql:switch-off   - Desactivar MySQL (USE_MYSQL=false)"
    echo ""
    exit 0
fi

# Comando: test
if [ "$1" = "test" ]; then
    print_header "VERIFICACIÓN DE CONEXIÓN MYSQL"
    tsx backend/scripts/test-mysql-connection.ts
    exit $?
fi

# Comando: migrate
if [ "$1" = "migrate" ]; then
    print_header "MIGRACIÓN DE DATOS: AIRTABLE → MYSQL"
    print_warning "Este proceso puede tomar varios minutos..."
    tsx backend/scripts/migrate-airtable-to-mysql.ts
    exit $?
fi

# Comando: backup
if [ "$1" = "backup" ]; then
    print_header "BACKUP DE MYSQL"
    
    # Leer variables de .env
    source backend/.env
    
    BACKUP_DIR="backend/backups"
    TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    BACKUP_FILE="$BACKUP_DIR/chichirutinas_${TIMESTAMP}.sql"
    
    # Crear directorio si no existe
    mkdir -p $BACKUP_DIR
    
    echo "Creando backup en: $BACKUP_FILE"
    
    mysqldump \
        -h ${MYSQL_HOST} \
        -P ${MYSQL_PORT:-3306} \
        -u ${MYSQL_USER} \
        -p${MYSQL_PASSWORD} \
        --single-transaction \
        --routines \
        --triggers \
        ${MYSQL_DATABASE} > $BACKUP_FILE
    
    if [ $? -eq 0 ]; then
        print_success "Backup creado: $BACKUP_FILE"
        
        # Comprimir
        gzip $BACKUP_FILE
        print_success "Comprimido: ${BACKUP_FILE}.gz"
        
        # Mostrar tamaño
        SIZE=$(du -h "${BACKUP_FILE}.gz" | cut -f1)
        echo "Tamaño: $SIZE"
    else
        print_error "Error creando backup"
        exit 1
    fi
    
    exit 0
fi

# Comando: restore
if [ "$1" = "restore" ]; then
    print_header "RESTAURAR BACKUP DE MYSQL"
    
    if [ -z "$2" ]; then
        print_error "Uso: npm run mysql:restore <archivo_backup.sql.gz>"
        echo ""
        echo "Backups disponibles:"
        ls -lh backend/backups/*.sql.gz 2>/dev/null || echo "  (ninguno)"
        exit 1
    fi
    
    BACKUP_FILE="$2"
    
    if [ ! -f "$BACKUP_FILE" ]; then
        print_error "Archivo no encontrado: $BACKUP_FILE"
        exit 1
    fi
    
    # Leer variables de .env
    source backend/.env
    
    print_warning "¡ADVERTENCIA! Esto sobreescribirá la base de datos actual."
    echo -n "¿Continuar? (y/N): "
    read CONFIRM
    
    if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
        echo "Cancelado."
        exit 0
    fi
    
    echo "Restaurando desde: $BACKUP_FILE"
    
    # Si está comprimido, descomprimir primero
    if [[ $BACKUP_FILE == *.gz ]]; then
        gunzip -c $BACKUP_FILE | mysql \
            -h ${MYSQL_HOST} \
            -P ${MYSQL_PORT:-3306} \
            -u ${MYSQL_USER} \
            -p${MYSQL_PASSWORD} \
            ${MYSQL_DATABASE}
    else
        mysql \
            -h ${MYSQL_HOST} \
            -P ${MYSQL_PORT:-3306} \
            -u ${MYSQL_USER} \
            -p${MYSQL_PASSWORD} \
            ${MYSQL_DATABASE} < $BACKUP_FILE
    fi
    
    if [ $? -eq 0 ]; then
        print_success "Backup restaurado exitosamente"
    else
        print_error "Error restaurando backup"
        exit 1
    fi
    
    exit 0
fi

# Comando: stats
if [ "$1" = "stats" ]; then
    print_header "ESTADÍSTICAS DE BASE DE DATOS"
    
    source backend/.env
    
    mysql -h ${MYSQL_HOST} -P ${MYSQL_PORT:-3306} -u ${MYSQL_USER} -p${MYSQL_PASSWORD} ${MYSQL_DATABASE} <<EOF
SELECT 
  'categories' as tabla, 
  COUNT(*) as registros,
  ROUND(SUM(LENGTH(CONCAT_WS('', category_id, name, emoji)))/1024, 2) as kb
FROM categories
UNION ALL
SELECT 
  'tasks', 
  COUNT(*),
  ROUND(SUM(LENGTH(CONCAT_WS('', task_id, name, description)))/1024, 2)
FROM tasks
UNION ALL
SELECT 
  'rewards', 
  COUNT(*),
  ROUND(SUM(LENGTH(CONCAT_WS('', reward_id, name)))/1024, 2)
FROM rewards
UNION ALL
SELECT 
  'activity_log', 
  COUNT(*),
  ROUND(SUM(LENGTH(CONCAT_WS('', activity_id, type, action)))/1024, 2)
FROM activity_log
UNION ALL
SELECT 
  'user_stats', 
  COUNT(*),
  ROUND(SUM(LENGTH(CONCAT_WS('', stat_id)))/1024, 2)
FROM user_stats;
EOF
    
    exit $?
fi

# Comando: switch-on
if [ "$1" = "switch-on" ]; then
    print_header "ACTIVAR MYSQL"
    
    # Actualizar .env
    if grep -q "USE_MYSQL=false" backend/.env; then
        sed -i.bak 's/USE_MYSQL=false/USE_MYSQL=true/' backend/.env
        print_success "USE_MYSQL=true configurado en .env"
        print_warning "Reinicia el servidor: npm run dev"
    else
        print_warning "USE_MYSQL ya está en true"
    fi
    
    exit 0
fi

# Comando: switch-off
if [ "$1" = "switch-off" ]; then
    print_header "DESACTIVAR MYSQL (VOLVER A AIRTABLE)"
    
    print_warning "Esto volverá a usar Airtable como base de datos"
    echo -n "¿Continuar? (y/N): "
    read CONFIRM
    
    if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
        echo "Cancelado."
        exit 0
    fi
    
    # Actualizar .env
    if grep -q "USE_MYSQL=true" backend/.env; then
        sed -i.bak 's/USE_MYSQL=true/USE_MYSQL=false/' backend/.env
        print_success "USE_MYSQL=false configurado en .env"
        print_warning "Reinicia el servidor: npm run dev"
    else
        print_warning "USE_MYSQL ya está en false"
    fi
    
    exit 0
fi

# Comando no reconocido
print_error "Comando no reconocido: $1"
echo ""
echo "Ejecuta: npm run mysql:help"
exit 1
