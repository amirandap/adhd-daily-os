module.exports = {
  apps: [
    {
      name: 'chichirutinas-backend',
      script: 'dist/server.js',
      cwd: process.env.APP_ROOT || '/opt/chichirutinas/backend',
      env: {
        NODE_ENV: 'production',
        PORT: 3001
      },
      error_file: process.env.LOG_DIR ? `${process.env.LOG_DIR}/backend-error.log` : '/opt/chichirutinas/logs/backend-error.log',
      out_file: process.env.LOG_DIR ? `${process.env.LOG_DIR}/backend-output.log` : '/opt/chichirutinas/logs/backend-output.log',
      log_file: process.env.LOG_DIR ? `${process.env.LOG_DIR}/backend-combined.log` : '/opt/chichirutinas/logs/backend-combined.log',
      time: true,
      instances: process.env.PM2_INSTANCES || 'max',
      exec_mode: 'cluster',
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      max_memory_restart: '500M'
    }
  ]
}