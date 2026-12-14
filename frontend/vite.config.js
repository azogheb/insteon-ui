import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { quasar, transformAssetUrls } from '@quasar/vite-plugin'

const API = process.env.INSTEON_API || 'http://localhost:8000'

export default defineConfig({
  plugins: [
    vue({ template: { transformAssetUrls } }),
    quasar({ sassVariables: fileURLToPath(new URL('./src/quasar-variables.sass', import.meta.url)) }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // unit tests only; e2e/ is Playwright's (npm run test:e2e)
  test: { include: ['test/**/*.test.js'] },
  server: {
    port: 9000,
    // INSTEON_API lets the sim-backend acceptance tests point a preview at a
    // throwaway backend instead of the live one (preview reuses server.proxy)
    proxy: {
      '/api': API,
      '/ws': { target: API.replace(/^http/, 'ws'), ws: true },
    },
  },
})
