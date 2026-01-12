module.exports = {
  apps: [{
    name: 'chichirutinas',
    script: 'npm',
    args: 'run preview',
    cwd: '/home/linuxuser/chichirutinas',
    env: {
      NODE_ENV: 'production',
      PORT: 4010
    },
    error_file: '/home/linuxuser/chichirutinas/logs/error.log',
    out_file: '/home/linuxuser/chichirutinas/logs/output.log',
    log_file: '/home/linuxuser/chichirutinas/logs/combined.log',
    time: true,
    instances: 1,
    exec_mode: 'fork',
    watch: false,
    autorestart: true,
    max_restarts: 10,
    min_uptime: '10s'
  }]
}