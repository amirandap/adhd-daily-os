const fs = require('node:fs')
const path = require('node:path')

// Node propio de esta app (`.node/`, junto a este archivo) para no tocar el Node del
// sistema, que comparten otros proyectos del servidor. Sin él se usa `node` a secas.
const LOCAL_NODE = path.join(__dirname, '.node', 'bin', 'node')

module.exports = {
  apps: [
    {
      name: 'chichirutinas-backend',
      // Política de reinicio nativa de pm2 (2026-10-18): backoff exponencial, 100 ms → 15 s entre
      // intentos, con max_restarts alto. pm2 deja una app `errored` (apagada para siempre) si junta
      // max_restarts caídas de menos de min_uptime en la ventana inicial; con max_restarts alto y
      // ≥15 s entre intentos eso no puede pasar, y una app rota no quema CPU en un bucle.
      // Antes: max_restarts 10 + restart_delay 3000. Como el deploy hace `pm2 startOrRestart` con
      // este archivo, esos dos valores pisaban en CADA deploy la política aplicada en el servidor.
      // No usar restart_delay junto con el backoff.
      exp_backoff_restart_delay: 100,
      max_restarts: 10000,
      script: 'dist/server.js',
      interpreter: fs.existsSync(LOCAL_NODE) ? LOCAL_NODE : 'node',
      cwd: process.env.APP_ROOT || path.join(__dirname, 'backend'),
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3001
      },
      watch: false,
      autorestart: true,
      min_uptime: '10s',
      max_memory_restart: '300M',
      error_file: path.join(__dirname, 'logs', 'backend-error.log'),
      out_file: path.join(__dirname, 'logs', 'backend-output.log'),
      time: true
    }
  ]
}
