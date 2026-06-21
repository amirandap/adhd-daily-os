module.exports = {
  apps: [
    {
      name: 'chichirutinas-backend',
      script: 'dist/server.js',
      cwd: process.env.APP_ROOT || '/opt/chichirutinas/backend',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3001
      },
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      max_memory_restart: '200M',
      error_file: '/opt/chichirutinas/logs/backend-error.log',
      out_file: '/opt/chichirutinas/logs/backend-output.log',
      time: true
    }
  ]
}
