import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
// API_PROXY_TARGET: backend local en otro puerto (ver scripts/dev-prod.sh)
const apiProxyTarget = loadEnv(mode, '.', '').API_PROXY_TARGET || 'http://localhost:3001'

return {
  plugins: [react()],
  server: {
    port: 4010,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: apiProxyTarget,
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
        // Split heavy third-party libs into their own chunks so the main
        // `index` bundle stays small and tablets only download what they
        // actually need for the route they visit.
        manualChunks: (id) => {
          if (!id.includes('node_modules')) return undefined;

          if (id.includes('react-router-dom') || /node_modules\/(react|react-dom|scheduler)\//.test(id)) {
            return 'react-vendor';
          }
          if (id.includes('framer-motion')) return 'framer-motion';
          if (id.includes('lucide-react')) return 'icons-vendor';
          if (id.includes('react-confetti') || id.includes('tween-functions')) return 'confetti-vendor';
          if (id.includes('@tanstack')) return 'query-vendor';
          if (id.includes('@dnd-kit')) return 'dnd-vendor';
          if (id.includes('embla-carousel')) return 'carousel-vendor';
          if (id.includes('@zxing')) return 'scanner-vendor';
          if (id.includes('ical.js')) return 'ical-vendor';
          if (id.includes('date-fns')) return 'date-fns-vendor';

          return undefined;
        }
      }
    },
    chunkSizeWarningLimit: 600
  }
}
})
