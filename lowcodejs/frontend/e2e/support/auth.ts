import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Waits for React hydration: before it, what is typed into an SSR controlled input
 * is discarded when React takes over the tree.
 */
export async function waitHydrated(page: Page): Promise<void> {
  await page.waitForLoadState('load')
  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('[data-testid], #root, body > div')
        return !!el && Object.keys(el).some((k) => k.startsWith('__react'))
      },
      undefined,
      { timeout: 30_000 },
    )
    .catch(() => {})
}

/** Sign-in through the screen (AUTH-01): waits for hydration, checks the values and submits. */
export async function uiLogin(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  // After a sign-out (X-08: goBack to a private screen) the app itself redirects to `/`
  // without a session; that redirect interrupted the goto to the same `/`. The destination is the same: waits for
  // the navigation that won instead of failing. Any other navigation error keeps propagating.
  await page.goto('/').catch(async (error: unknown) => {
    if (!/interrupted by another navigation to "[^"]*\/"/.test(String(error)))
      throw error
    await page.waitForLoadState('load')
  })
  await waitHydrated(page)
  const emailInput = page.getByLabel('E-mail', { exact: true })
  const passInput = page.getByLabel('Senha', { exact: true })
  await emailInput.fill(email)
  await passInput.fill(password)
  await expect(emailInput).toHaveValue(email)
  await expect(passInput).toHaveValue(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
}
