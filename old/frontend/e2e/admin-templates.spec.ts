import type { APIRequestContext } from '@playwright/test'

import { statePath } from './support/actors'
import { apiAs } from './support/api'
import { allowShellDups, expectToast } from './support/base-ui'
import { API_URL } from './support/env'
import { expect, test } from './support/test'

/**
 * Templates (TASKS 12.5 a 12.7, decisao #46): o MASTER troca para o
 * `corporate` em Configuracoes > Aparencia, confere `data-template` e a cor
 * computada do botao primario, e volta ao `default`. A troca e da instalacao
 * inteira, entao o teste sempre devolve o `default` no fim.
 *
 * Desde a decisao #66 o template e da instalacao: dentro de um ambiente o
 * cartao de edicao nao aparece e o `PUT /setting` com `X-Workspace` nao o
 * troca. A pagina abre sem o cookie de ambiente e a API vai sem o cabecalho.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  master = await apiAs(statePath('master'))
  await page.context().clearCookies({ name: 'activeWorkspaceSlug' })
  allowShellDups(errors)
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
})

let master: APIRequestContext

test.afterEach(async () => {
  await master.put('/setting', {
    data: {
      TEMPLATE: 'default',
      TEMPLATE_PRIMARY_COLOR: null,
      TEMPLATE_RADIUS: null,
      TEMPLATE_FONT_SANS: null,
    },
  })
  await master.dispose()
})

test.describe('Templates (TPL-*)', () => {
  test('TPL-01 troca para o corporate e volta ao default', async ({ page }) => {
    await page.goto('/settings')
    await expect(page.getByTestId('settings-page')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute(
      'data-template',
      'default',
    )

    await page.getByTestId('settings-template-edit-btn').click()
    await page.getByTestId('settings-template-corporate').click()
    await page.getByTestId('settings-template-save-btn').click()
    await expectToast(page, 'success')

    await expect(page.locator('html')).toHaveAttribute(
      'data-template',
      'corporate',
    )
    const primary = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--primary'),
    )
    expect(primary.trim()).toContain('195')

    await page.getByTestId('settings-template-edit-btn').click()
    await page.getByTestId('settings-template-default').click()
    await page.getByTestId('settings-template-save-btn').click()
    await expectToast(page, 'success')
    await expect(page.locator('html')).toHaveAttribute(
      'data-template',
      'default',
    )
  })

  test('TPL-02 a folha de estilo e publica e o ajuste de cor vale nos botoes', async ({
    page,
    request,
  }) => {
    const css = await request.get(`${API_URL}/templates/default/theme.css`)
    expect(css.ok()).toBe(true)

    await master.put('/setting', {
      data: { TEMPLATE_PRIMARY_COLOR: '#8a1e3a' },
    })
    await page.goto('/settings')
    const primary = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--primary'),
    )
    expect(primary.trim()).toBe('#8a1e3a')
  })
})

/** The templates adapted from tweakcn (TASKS 12.13, decision #70). */
const TWEAKCN_TEMPLATES = [
  'modern-minimal',
  'violet-bloom',
  'caffeine',
  'argila',
  'monocromo',
  'esmeralda',
  'ocean-breeze',
  'nature',
  'cosmic-night',
  'elegant-luxury',
] as const

test.describe('Templates tweakcn (TPL-03)', () => {
  for (const id of TWEAKCN_TEMPLATES) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`TPL-03 ${id} (${colorScheme}) aplica e passa no axe`, async ({
        page,
        axe,
      }) => {
        await master.put('/setting', { data: { TEMPLATE: id } })
        await page.emulateMedia({ colorScheme })
        await page.goto('/settings')
        await expect(page.getByTestId('settings-page')).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('data-template', id)

        await axe(`settings-${id}-${colorScheme}`)
      })
    }
  }
})
