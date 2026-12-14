import { ANON, statePath } from './support/actors'
import { waitHydrated } from './support/auth'
import { allowShellDups, toast } from './support/base-ui'
import { WS_A } from './support/env'
import { allowAnon, allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'
import {
  ensureDark,
  htmlIsDark,
  recordDclScheme,
  stored,
  themeCookie,
} from './support/theme'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * Light/dark theme (docs/USER-FLOWS.md 2.19 THEME-01, MAP 13.7 and 13.6): `theme` cookie read on
 * SSR (DECISIONS #46), "Alternar tema" button, toasts following the theme, `prefers-color-scheme` without
 * a preference (through CSS, no class), reduced-motion and print.
 */

test.describe('THEME signed in', () => {
  test.use({
    storageState: statePath('master'),
    permissions: ['clipboard-read', 'clipboard-write'],
  })

  // covers: F-THEME-002 F-THEME-003 F-THEME-004 F-THEME-006 F-TOAST-002 F-STORE-003 F-TOAST-005 F-TOAST-006
  test('THEME-01 toggle theme without flashing, persisted after F5, and toasts follow the theme', async ({
    page,
    errors,
    a11y,
  }) => {
    await recordDclScheme(page)
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    const toggle = page.getByRole('button', { name: 'Alternar tema' })
    await expect(toggle).toBeVisible()
    await expect.soft(toggle).toHaveAttribute('title', 'Alternar tema')
    const before = await htmlIsDark(page)
    await toggle.click()
    await expect.poll(() => htmlIsDark(page)).toBe(!before)
    expect.soft(await stored(page)).toBe((before && 'light') || 'dark')
    // Ensures dark for the rest of the flow.
    await ensureDark(page, toggle)
    await expect.poll(() => htmlIsDark(page)).toBe(true)
    expect.soft(await stored(page)).toBe('dark')
    // A preference, not a session: the page JS writes it (no httpOnly), Lax.
    const cookie = await themeCookie(page)
    expect.soft(cookie?.sameSite).toBe('Lax')
    expect.soft(cookie?.httpOnly).toBe(false)

    // F5: SSR already sends the dark HTML (cookie), same as the end (no flash).
    await page.reload()
    await waitHydrated(page)
    const dcl = await page.evaluate(() => window.__e2eDclScheme ?? '')
    expect.soft(dcl, 'escuro antes da hidratacao').toBe('dark')
    expect.soft(await htmlIsDark(page), 'classe final igual').toBe(true)
    const hydration = errors.all().filter((e) => e.kind === 'hydration')
    expect
      .soft(hydration, 'classe dark no <html> nao gera aviso de hidratacao')
      .toEqual([])

    // The toast follows the theme: "Compartilhar" copies the link and shows toast.info.
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByTestId('table-detail-page')
      .getByRole('button', { name: /Compartilhar/ })
      .first()
      .click()
    const info = toast(page, 'info').first()
    await expect.soft(info).toBeVisible({ timeout: 10_000 })
    const theme = await page
      .locator('[data-sonner-toaster]')
      .first()
      .getAttribute('data-sonner-theme')
      .catch(() => null)
    expect.soft(theme, 'toaster no tema escuro').toBe('dark')
    const copied = await page
      .evaluate(() => navigator.clipboard.readText())
      .catch(() => '')
    expect
      .soft(copied, 'link compartilhavel = origin + /w/<ambiente> + caminho')
      .toMatch(/^https?:\/\/[^/]+\/w\/[^/]+\/tables\/e2e-alvo/)
    // X close button on every toast (closeButton).
    await expect.soft(info.locator('[data-close-button]')).toBeVisible()

    // Dark contrast (axe color-contrast) — goes to a11y.jsonl, does not fail.
    await a11y('tabela LIST (dark)')

    // Back to light and the toaster follows.
    await page.getByRole('button', { name: 'Alternar tema' }).click()
    await expect.poll(() => htmlIsDark(page)).toBe(false)
    expect.soft(await stored(page)).toBe('light')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-THEME-007 F-THEME-008 F-ACESS-008
  test('THEME-01b reduced-motion removes movement and print hides sidebar and header', async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tables/e2e-documento')
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    // Reduced motion is per animation, never a global kill (styles.css, frontend.md §10.5): entrances
    // keep the fade and lose the movement, so the popup movement variables go neutral instead of the
    // durations going to ~0.
    const motion = await page.evaluate(() => {
      const cs = getComputedStyle(document.body)
      return [
        '--tw-enter-translate-x',
        '--tw-enter-translate-y',
        '--tw-exit-translate-x',
        '--tw-exit-translate-y',
      ].map((name) => [name, cs.getPropertyValue(name).trim()] as const)
    })
    for (const [name, value] of motion)
      expect
        .soft(
          Number.parseFloat(value),
          `${name} neutro com reduced-motion (${value})`,
        )
        .toBe(0)

    await page.emulateMedia({ media: 'print' })
    await expect
      .soft(page.locator('[data-slot="sidebar"]').first())
      .toBeHidden()
    await expect.soft(page.locator('header[data-slot="header"]')).toBeHidden()
    await page.emulateMedia({ media: 'screen' })
    await expect.soft(page.locator('header[data-slot="header"]')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('THEME without preference and anonymous', () => {
  test.use({ storageState: ANON })

  // covers: F-THEME-001 F-THEME-005
  test('THEME-01c without preference follows the system (dark) and the button exists for anonymous on the public table', async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await recordDclScheme(page)
    await page.goto('/')
    await waitHydrated(page)
    const dcl = await page.evaluate(() => window.__e2eDclScheme ?? '')
    expect
      .soft(dcl, 'sem preferencia + sistema escuro = dark antes da 1a pintura')
      .toBe('dark')
    expect
      .soft(await stored(page), 'tela de login nao grava preferencia')
      .toBeNull()
    // Authentication screens do not have the button.
    await expect
      .soft(page.getByRole('button', { name: 'Alternar tema' }))
      .toHaveCount(0)

    // Anonymous on the public table: private header with the button. Through the link with workspace: without the
    // workspace cookie the table falls outside the installation plan and the API answers 401
    // ("Acesso negado"), as AUTH-09 records.
    await page.goto(`/w/${WS_A}/tables/e2e-publica`)
    await page.waitForURL(/\/tables\/e2e-publica(\?.*)?$/, { timeout: 30_000 })
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByRole('button', { name: 'Alternar tema' }))
      .toBeVisible()
    expect.soft(await htmlIsDark(page)).toBe(true)
    // Mounting the header does not save a preference: without a click, it follows the system (F-THEME-005).
    expect.soft(await stored(page), 'nada gravado ao montar').toBeNull()
    // System goes back to light: the app follows.
    await page.emulateMedia({ colorScheme: 'light' })
    await page.reload()
    await waitHydrated(page)
    expect.soft(await htmlIsDark(page)).toBe(false)
    allowAnon(errors)
    errors.allow({ kind: 'http', status: 401 })
    expect.soft(errors.unexpected()).toEqual([])
  })
})
