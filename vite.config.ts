/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // UI tests render whole screens against the mock API: 2-3 s each locally, up to ~6 s on a
    // 2-core CI runner running every file in parallel. 5 s (the default) failed them on CI.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Browser smoke tests (e2e/, Playwright against a real backend) run with npm run test:smoke.
    exclude: ['**/node_modules/**', 'e2e/**'],
  },
})
