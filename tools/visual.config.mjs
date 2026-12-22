import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5178'
export default defineConfig({
  testMatch: 'visual.spec.mjs',
  outputDir: '../out/visual/results',
  snapshotPathTemplate: 'visual-baselines/{platform}/{arg}{ext}',
  updateSnapshots: 'none',
  use: {
    baseURL,
    viewport: { width: 1920, height: 1080 }
  },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 5178 --strictPort', url: baseURL }
})
