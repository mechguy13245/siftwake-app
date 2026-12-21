import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const port = Number(process.env.HELION_E2E_PORT ?? 3052)
const baseURL = 'http://127.0.0.1:' + port
const folder = (process.env.HELION_E2E_DIR ??= mkdtempSync(join(tmpdir(), 'hi-ui-')))
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 9000 },
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1420, height: 946 },
    // Timestamps render in the viewer's zone; pin it so local runs and CI print the same times.
    timezoneId: 'UTC',
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p ' + port,
    url: baseURL,
    reuseExistingServer: false,
    env: {
      HELION_DATA_DIR: folder,
      HELION_LOCAL: '1',
      HELION_DATABASE_URL: '',
      HELION_STORAGE: '',
      HELION_OWNER_KEY: '',
      HELION_SCHEDULER: 'off',
      SIFTWAKE_AUTH_ENABLED: '',
      SIFTWAKE_EMAIL_AUTH_ENABLED: '',
      SIFTWAKE_SUPABASE_URL: '',
      SIFTWAKE_SUPABASE_PUBLISHABLE_KEY: '',
      // Keep fixtures out of external metrics and trace stores, even with local env files.
      HELION_METRICS_URL: '',
      HELION_METRICS_CA_BASE64: '',
      MASTRA_PLATFORM_ACCESS_TOKEN: '',
      MASTRA_PROJECT_ID: '',
      MASTRA_GATEWAY_API_KEY: '',
      NEXT_TELEMETRY_DISABLED: '1',
      VERCEL: '',
    },
  },
})
