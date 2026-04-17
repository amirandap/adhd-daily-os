#!/usr/bin/env tsx
/**
 * Script de Verificación de Conexión MySQL
 * 
 * Verifica que la configuración MySQL es correcta antes de la migración.
 * 
 * Uso:
 *   tsx backend/scripts/test-mysql-connection.ts
 */
import 'dotenv/config';
import { pool } from '../src/services/mysql.js';

async function testConnection() {
  console.log('\n🔍 VERIFICACIÓN DE CONEXIÓN MYSQL');
  console.log('═══════════════════════════════════════\n');
  
  console.log('📋 Configuración:');
  console.log(`   Host:     ${process.env.MYSQL_HOST}`);
  console.log(`   Port:     ${process.env.MYSQL_PORT || 3306}`);
  console.log(`   User:     ${process.env.MYSQL_USER}`);
  console.log(`   Database: ${process.env.MYSQL_DATABASE}`);
  console.log(`   SSL:      ${process.env.MYSQL_SSL === 'true' ? 'Habilitado' : 'Deshabilitado'}\n`);

  try {
    // 1. Probar conexión
    console.log('🔌 Probando conexión...');
    const connection = await pool.getConnection();
    console.log('   ✅ Conexión establecida\n');

    // 2. Verificar base de datos
    console.log('🗄️  Verificando base de datos...');
    const [dbResult] = await connection.query(
      `SELECT DATABASE() as db`
    );
    const currentDb = (dbResult as any[])[0].db;
    console.log(`   ✅ Base de datos activa: ${currentDb}\n`);

    // 3. Listar tablas
    console.log('📊 Verificando tablas...');
    const [tables] = await connection.query('SHOW TABLES');
    const tableNames = (tables as any[]).map(t => Object.values(t)[0]);
    
    if (tableNames.length === 0) {
      console.log('   ⚠️  No se encontraron tablas');
      console.log('   → Ejecuta: mysql < backend/schema.sql\n');
    } else {
      console.log(`   ✅ Tablas encontradas: ${tableNames.length}`);
      tableNames.forEach(table => {
        console.log(`      - ${table}`);
      });
      console.log('');
    }

    // 4. Verificar permisos
    console.log('🔐 Verificando permisos...');
    try {
      await connection.query('SELECT 1 FROM categories LIMIT 1');
      console.log('   ✅ Permiso SELECT: OK');
    } catch (_e) {
      console.log('   ⚠️  Permiso SELECT: FALLO');
    }

    try {
      await connection.query('SHOW CREATE TABLE categories');
      console.log('   ✅ Permiso SHOW: OK');
    } catch (_e) {
      console.log('   ⚠️  Permiso SHOW: FALLO');
    }

    console.log('');

    // 5. Verificar schema esperado
    const requiredTables = [
      'categories',
      'tasks',
      'rewards',
      'activity_log',
      'user_stats',
      'registro_incidentes'
    ];

    console.log('📋 Verificando schema esperado...');
    const missingTables = requiredTables.filter(t => !tableNames.includes(t));
    
    if (missingTables.length > 0) {
      console.log(`   ⚠️  Faltan ${missingTables.length} tablas:`);
      missingTables.forEach(table => {
        console.log(`      - ${table}`);
      });
      console.log('\n   → Ejecuta: mysql < backend/schema.sql\n');
    } else {
      console.log('   ✅ Todas las tablas requeridas están presentes\n');
    }

    // 6. Verificar datos
    console.log('📊 Verificando datos existentes...');
    for (const table of requiredTables.filter(t => tableNames.includes(t))) {
      try {
        const [rows] = await connection.query(`SELECT COUNT(*) as count FROM ${table}`);
        const count = (rows as any[])[0].count;
        console.log(`   ${table.padEnd(25)} → ${String(count).padStart(4)} registros`);
      } catch (e: any) {
        console.log(`   ${table.padEnd(25)} → ERROR: ${e.message}`);
      }
    }

    connection.release();

    // Resumen final
    console.log('\n═══════════════════════════════════════');
    console.log('✅ VERIFICACIÓN COMPLETADA\n');
    
    if (missingTables.length === 0 && tableNames.length >= 6) {
      console.log('🎉 MySQL está listo para la migración!\n');
      console.log('Próximos pasos:');
      console.log('   1. Verificar variables de entorno en backend/.env');
      console.log('   2. Ejecutar schema-optimized.sql en la base de datos');
      console.log('   3. npm run dev\n');
    } else {
      console.log('⚠️  MySQL necesita configuración adicional\n');
      console.log('Próximos pasos:');
      console.log('   1. Ejecutar schema: mysql < backend/schema.sql');
      console.log('   2. Volver a ejecutar este script\n');
    }

  } catch (error: any) {
    console.error('\n❌ ERROR DE CONEXIÓN\n');
    console.error(`Tipo: ${error.code}`);
    console.error(`Mensaje: ${error.message}\n`);
    
    if (error.code === 'ECONNREFUSED') {
      console.error('💡 Posibles causas:');
      console.error('   - Servidor MySQL no está corriendo');
      console.error('   - Host o puerto incorrectos');
      console.error('   - Firewall bloqueando conexión\n');
    } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error('💡 Posibles causas:');
      console.error('   - Usuario o contraseña incorrectos');
      console.error('   - Usuario no tiene permisos desde este host\n');
      console.error('Solución:');
      console.error('   GRANT ALL PRIVILEGES ON chichirutinas_db.* TO \'user\'@\'%\';');
      console.error('   FLUSH PRIVILEGES;\n');
    } else if (error.code === 'ER_BAD_DB_ERROR') {
      console.error('💡 Base de datos no existe\n');
      console.error('Solución:');
      console.error('   mysql < backend/schema.sql\n');
    }
    
    process.exit(1);
  } finally {
    await pool.end();
  }
}

testConnection();
