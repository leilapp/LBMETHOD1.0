/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Huella de esta compilación. La app la compara con /version.json para saber si ya se publicó una versión nueva
// y ofrecer «Actualizar» (ver src/lib/updates.ts).
const BUILD_ID = process.env.LB_BUILD_ID ?? new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'lb-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) + '\n' })
    },
  }
}

// En desarrollo, Vite reenvía /api a la API de ASP.NET Core: frontend y API comparten origen,
// así la cookie de sesión (SameSite=Strict) y la protección CSRF funcionan igual que en producción.
export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __LB_BUILD__: JSON.stringify(BUILD_ID) },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.LBMETHOD_API_URL ?? 'http://localhost:5062', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
