import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const backendUrl = env.BACKEND_URL ?? 'http://localhost:3001'
  // Hosts permitidos por `vite preview` (lista separada por comas). Siempre incluye localhost.
  const allowedHosts = [
    ...(env.VITE_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
    'localhost',
    '127.0.0.1',
  ]
  // URL pública (https://tu-dominio) para og:image, preconnect y sitemap.xml.
  const publicUrl = (env.VITE_PUBLIC_URL ?? '').trim().replace(/\/+$/, '')
  const apiUrl = (env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
  const siteMeta: Plugin = {
    name: 'site-meta',
    transformIndexHtml(html) {
      let out = html.replace(/(content=")(\/landing\/og\.jpg")/g, `$1${publicUrl}$2`)
      if (/^https?:\/\//.test(apiUrl)) {
        out = out.replace('</head>', `    <link rel="preconnect" href="${apiUrl}" crossorigin>\n  </head>`)
      }
      return out
    },
    generateBundle() {
      if (!publicUrl) return
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${publicUrl}/</loc>\n    <changefreq>monthly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`,
      })
    },
  }
  // Versión del service worker: sustituye __BUILD_ID__ en dist/sw.js para que cada
  // build tenga su propio caché (y el update prompt detecte un sw.js distinto).
  const buildId = (process.env.GITHUB_SHA ?? '').slice(0, 8) || Date.now().toString(36)
  const swBuildId: Plugin = {
    name: 'sw-build-id',
    apply: 'build',
    closeBundle() {
      const file = resolve('dist', 'sw.js')
      if (!existsSync(file)) return
      writeFileSync(file, readFileSync(file, 'utf8').replace(/__BUILD_ID__/g, buildId))
    },
  }
  return {
  plugins: [react(), siteMeta, swBuildId],
  server: {
    port: 4010,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: backendUrl,
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 4010,
    host: '0.0.0.0',
    strictPort: false,
    allowedHosts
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

          return undefined;
        }
      }
    },
    chunkSizeWarningLimit: 600
  }
}
})
