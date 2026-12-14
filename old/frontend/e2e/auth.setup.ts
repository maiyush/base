import { test as setup } from '@playwright/test'

import { ACTORS, statePath } from './support/actors'
import { uiLogin } from './support/auth'
import { resetRateLimit } from './support/env'
import { seedActors, seedFixtures } from './support/seed-fixtures'

/**
 * Section 1 of docs/USER-FLOWS.md: seeds actors, workspaces and fixture tables through the API
 * (idempotent) and signs each actor in THROUGH THE SCREEN, writing .auth/<actor>.json.
 */
setup.describe.configure({ mode: 'serial' })

setup('ATORES-00 semear contas de teste', async () => {
  setup.setTimeout(120_000)
  await seedActors()
})

setup('ATORES-02 semear tabelas de fixture', async () => {
  setup.setTimeout(600_000)
  await seedFixtures()
})

for (const actor of ACTORS) {
  setup(`ATORES-01 login ${actor.key}`, async ({ page }) => {
    resetRateLimit()
    await uiLogin(page, actor.email, actor.password)
    await page.context().storageState({ path: statePath(actor.key) })
  })
}
