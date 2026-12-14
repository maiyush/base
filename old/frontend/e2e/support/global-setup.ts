import { execSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'

import { chromium } from '@playwright/test'
import type { FullConfig } from '@playwright/test'

export default async function globalSetup(config: FullConfig): Promise<void> {
  mkdirSync('e2e/results', { recursive: true })
  // The suite runs per folder (0.11, RAM): it only clears the evidence at the start of the run (E2E_FRESH=1),
  // otherwise each folder would erase what the previous ones recorded.
  if (process.env.E2E_FRESH === '1')
    for (const file of [
      'errors.jsonl',
      'a11y.jsonl',
      'network.jsonl',
      'ui-coverage.jsonl',
    ])
      rmSync(`e2e/results/${file}`, { force: true })
  mkdirSync('e2e/.auth', { recursive: true })

  // Rate limiter quota reset: otherwise AUTH-03 blocks the other actors' sign-in.
  execSync(
    `docker exec lowcodejs-redis sh -c "redis-cli --scan --pattern '*ratelimit:*' | xargs -r redis-cli del"`,
    { stdio: 'inherit' },
  )

  // Dev server warm-up: the first compile of each route must not
  // blow the timeout of the first test that visits it.
  const baseURL = config.projects[0]?.use.baseURL ?? 'http://localhost:5173'
  const browser = await chromium.launch()
  const page = await browser.newPage()
  for (const path of ['/', '/sign-up', '/forgot-password', '/setup']) {
    await page.goto(`${baseURL}${path}`, { timeout: 180_000 }).catch(() => {})
  }
  await browser.close()
}
