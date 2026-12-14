import { defineConfig, devices } from '@playwright/test'

import { APP_URL } from './support/env'

/**
 * E2E in the browser against the running app (architecture.md §8: Playwright in `e2e/`).
 * Runs from `frontend/`: `pnpm test:e2e`. Flows script: `docs/USER-FLOWS.md`;
 * coverage checklist: `docs/TEST-PLAN.md`.
 */
export default defineConfig({
  outputDir: './results/artifacts',
  // 6 GB of RAM: one browser, one test at a time, in file order.
  fullyParallel: false,
  workers: 1,
  // No retry: a test that only passes on the second try is a bug with a task (tooling.md §7).
  retries: 0,
  // The run needs a ceiling: 570 tests on one worker take around 5 h.
  globalTimeout: 6 * 60 * 60 * 1000,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  forbidOnly: true,
  globalSetup: './support/global-setup.ts',
  // Only html; `--reporter=list` or `--reporter=json` on the CLI when a run needs them.
  reporter: [['html', { outputFolder: './results/html', open: 'never' }]],
  // Built app (`pnpm build` first); locally the `pnpm dev` already running is reused.
  webServer: {
    command: 'pnpm start',
    cwd: '..',
    url: APP_URL,
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: APP_URL,
    headless: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 45_000, // the dev server compiles the route on the first visit
  },
  projects: [
    // SETUP-* only runs when E2E_RUN_SETUP=1 (wiped database, with authorization).
    {
      name: 'setup-wizard',
      testDir: '.',
      testMatch: /(^|\/)setup\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'actors',
      testDir: '.',
      testMatch: /auth\.setup\.ts$/,
      dependencies: [process.env.E2E_RUN_SETUP && 'setup-wizard'].filter(
        (d): d is string => Boolean(d),
      ),
    },
    {
      name: 'desktop',
      testDir: '.',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
      dependencies: ['actors'],
      testIgnore: [
        /(^|\/)setup\.spec\.ts$/,
        /auth\.setup\.ts$/,
        /mobile\.spec\.ts$/,
      ],
    },
    {
      name: 'mobile',
      testDir: '.',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
      dependencies: ['actors'],
      testMatch: /mobile\.spec\.ts$/,
    },
  ],
})
