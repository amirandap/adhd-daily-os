import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 4010,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 4010,
    host: '0.0.0.0',
    strictPort: false,
    allowedHosts: ['app.example.com', 'localhost', '127.0.0.1']
    // No Access-Control-Allow-Origin header; frontend CORS is managed by the API server
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'framer-motion': ['framer-motion'],
          'date-libs': ['date-fns'],
          'ui-vendor': ['lucide-react', 'react-confetti']
        }
      }
    },
    chunkSizeWarningLimit: 600
  }
})
