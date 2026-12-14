import { existsSync, readFileSync } from 'node:fs'

import type { BrowserContext, Locator, Page } from '@playwright/test'

import { signIn } from './api'
import { clientNav } from './base-ui'
import { MASTER_EMAIL, MASTER_PASSWORD, setupSecret } from './env'
import { typed } from './narrow'
import { expect } from './test'

export const SECRET = setupSecret()

export const SESSION = '.auth/_setup.json'

export async function unlock(page: Page, secret = SECRET): Promise<void> {
  await page.addInitScript(
    (s) => window.sessionStorage.setItem('lcjs:setup-secret', s),
    secret,
  )
}

export async function restoreMaster(page: Page): Promise<void> {
  if (!existsSync(SESSION)) {
    // SETUP-02 created the MASTER but did not save the session (failed afterwards): sign in through the API.
    const ctx = await signIn(MASTER_EMAIL, MASTER_PASSWORD)
    await ctx.storageState({ path: SESSION })
    await ctx.dispose()
  }
  const state = typed<Awaited<ReturnType<BrowserContext['storageState']>>>(
    JSON.parse(readFileSync(SESSION, 'utf8')),
  )
  await page.context().addCookies(state.cookies)
  await unlock(page)
}

export const submit = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', { name })

/**
 * Opens the step through the client: a full load of `/setup/<step>` goes through SSR without the
 * secret (it only exists in sessionStorage) and lands on "Etapa nao disponivel" — a finding measured
 * separately in SETUP-03 (F5 mid-wizard).
 */
export async function openStep(page: Page, step: string): Promise<void> {
  await page.goto('/setup/admin')
  await expect(page.getByText('Criar Administrador')).toBeVisible()
  await clientNav(page, `/setup/${step}`)
}

/**
 * The caller already measured in an `expect.soft` whether F5 took the user out of the step; if it did,
 * goes back to it through the client so the rest of the flow continues.
 */
export async function backToStep(page: Page, step: string): Promise<void> {
  if (new URL(page.url()).pathname === `/setup/${step}`) return
  await openStep(page, step)
}
