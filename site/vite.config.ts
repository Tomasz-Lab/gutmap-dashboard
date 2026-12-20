/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

// Served from https://<org>.github.io/gutmap-dashboard/ on GitHub Pages.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/gutmap-dashboard/',
  plugins: [react()],
  define: {
    // The deploy passes the release tag (e.g. `v0.4.0`); the UI adds its own `v`.
    __APP_VERSION__: JSON.stringify((process.env.APP_VERSION ?? pkg.version).replace(/^v/, '')),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
