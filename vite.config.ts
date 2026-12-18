import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the app from https://andoprice.github.io/steady/
  base: process.env.GITHUB_PAGES ? '/steady/' : '/',
  plugins: [react(), tailwindcss()],
  server: {
    // Reachable from an iPhone on the same Wi-Fi for testing.
    host: true,
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
