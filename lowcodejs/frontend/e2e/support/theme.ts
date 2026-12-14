import type { Locator, Page } from '@playwright/test'

/**
 * The scheme painted on `<html>` at DOMContentLoaded (before hydration) in
 * `window.__e2eDclScheme`. Through the computed `color-scheme`, not the class: without a preference the
 * system dark comes from CSS, with no class at all.
 */
export async function recordDclScheme(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.__e2eDclScheme = getComputedStyle(
        document.documentElement,
      ).colorScheme
    })
  })
}

export const htmlIsDark = (page: Page): Promise<boolean> =>
  page.evaluate(
    () => getComputedStyle(document.documentElement).colorScheme === 'dark',
  )

export const themeCookie = async (
  page: Page,
): Promise<{ value: string; sameSite: string; httpOnly: boolean } | null> => {
  const found = (await page.context().cookies()).find((c) => c.name === 'theme')
  return found ?? null
}

export const stored = async (page: Page): Promise<string | null> =>
  (await themeCookie(page))?.value ?? null

/** Ensures dark for the rest of the flow: toggles only if the page is light. */
export async function ensureDark(page: Page, toggle: Locator): Promise<void> {
  if (!(await htmlIsDark(page))) await toggle.click()
}
