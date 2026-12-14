import { ANON, statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  expectNoHorizontalScroll,
  expectReducedMotion,
  expectToast,
  waitApi,
} from './support/base-ui'
import { resetRateLimit } from './support/env'
import { allowAnon, tempUser } from './support/session'
import { dropTable, slugOf, tableName } from './support/tables'
import { expect, test } from './support/test'

/**
 * X-10 (docs/USER-FLOWS.md section 3): the critical flows of `TEST-PLAN.md` §2 at 320 px and with
 * reduced motion, with the axe that blocks serious or critical violations (`frontend.md` §11.2,
 * _doc-lib/playwright.md#docs/accessibility-testing and #docs/emulation). The report axe
 * (`a11y`) stays on the other screens; here it is `axe`, which fails the test.
 */
test.use({
  viewport: { width: 320, height: 640 },
  reducedMotion: 'reduce',
})

test.describe('X-10 anonymous', () => {
  test.use({ storageState: ANON })

  test('X-10 sign-in, sign-up and password recovery at 320 px with reduced motion', async ({
    page,
    errors,
    axe,
  }) => {
    allowAnon(errors)
    for (const [path, screen] of [
      ['/sign-up', 'cadastro'],
      ['/forgot-password', 'recuperar senha'],
      ['/', 'login'],
    ] as const) {
      await page.goto(path)
      await waitHydrated(page)
      await expect(page.getByRole('button').first()).toBeVisible()
      await expectNoHorizontalScroll(page, screen)
      await axe(screen)
    }
    await expectReducedMotion(page)

    // End-to-end sign-in on the narrow screen.
    const user = await tempUser('narrow')
    resetRateLimit()
    await page.getByLabel('E-mail').fill(user.email)
    await page.getByLabel('Senha', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).not.toHaveURL((url) => url.pathname === '/', {
      timeout: 30_000,
    })
    await waitHydrated(page)
    await expectNoHorizontalScroll(page, 'rota inicial')
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('X-10 signed in (master)', () => {
  test.use({ storageState: statePath('master') })

  test.beforeEach(({ errors }) => {
    allowShellDups(errors)
  })

  test('X-10a create a table at 320 px with reduced motion', async ({
    page,
    errors,
    axe,
  }) => {
    const api = await master()
    const name = tableName('E2E Estreita')
    const slug = slugOf(name)
    try {
      await page.goto('/tables/new/blank')
      await waitHydrated(page)
      await expect(page.getByTestId('create-table-form')).toBeVisible({
        timeout: 30_000,
      })
      await expectReducedMotion(page)
      await expectNoHorizontalScroll(page, 'nova tabela')
      await axe('nova tabela')

      await page.getByLabel(/^Nome/).fill(name)
      const submit = page.getByRole('button', { name: 'Criar', exact: true })
      await expect(submit).toBeEnabled({ timeout: 20_000 })
      const created = waitApi(page, 'POST', /\/tables$/)
      await submit.click()
      expect((await created).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Tabela criada')
      await expect(page).toHaveURL(new RegExp(`/tables/${slug}(\\?|$)`))
      await expectNoHorizontalScroll(page, 'tabela criada')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await dropTable(api, slug)
      await api.dispose()
    }
  })

  test('X-10b record form and workspaces at 320 px with reduced motion', async ({
    page,
    errors,
    axe,
  }) => {
    // `/row/create` redirects to `/row/new`, where the create form lives.
    await page.goto('/tables/e2e-todos-campos/row/new')
    await waitHydrated(page)
    await expect(
      page.getByRole('heading', { name: 'Novo registro' }),
    ).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 20_000,
    })
    await expectReducedMotion(page)
    await expectNoHorizontalScroll(page, 'novo registro')
    await axe('novo registro')

    await page.goto('/workspaces')
    await waitHydrated(page)
    await expect(
      page.getByRole('heading', { name: 'Ambientes', level: 1 }),
    ).toBeVisible({ timeout: 30_000 })
    await expectNoHorizontalScroll(page, 'ambientes')
    await axe('ambientes')
    expect.soft(errors.unexpected()).toEqual([])
  })
})
