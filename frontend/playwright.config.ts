import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const frontendDir = import.meta.dirname
const backendDir = path.resolve(frontendDir, '../backend')
const backendPort = process.env.E2E_BACKEND_PORT ?? '8002'
const frontendPort = process.env.E2E_FRONTEND_PORT ?? '5174'
const backendUrl = `http://127.0.0.1:${backendPort}`
const frontendUrl = `http://127.0.0.1:${frontendPort}`

const python =
  process.env.E2E_PYTHON ??
  (process.platform === 'win32'
    ? path.join(backendDir, '.venv', 'Scripts', 'python.exe')
    : path.join(backendDir, '.venv', 'bin', 'python'))

const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  'postgresql+psycopg://stockflow:stockflow@localhost:55432/stockflow_e2e'

export default defineConfig({
  testDir: './e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  expect: { timeout: 10_000 },
  use: {
    baseURL: frontendUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `"${python}" scripts/e2e_start.py`,
      cwd: backendDir,
      url: `${backendUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL: databaseUrl,
        ENVIRONMENT: 'test',
        DEBUG: 'false',
        JWT_SECRET: 'e2e-only-secret-do-not-use-in-production',
        ALLOW_DEMO_SEED: 'true',
        SEED_DEMO_DATA: 'false',
        CORS_ORIGINS: `${frontendUrl},http://localhost:${frontendPort}`,
        E2E_BACKEND_PORT: backendPort,
      },
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${frontendPort}`,
      cwd: frontendDir,
      url: frontendUrl,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_PROXY_TARGET: backendUrl,
      },
    },
  ],
})
