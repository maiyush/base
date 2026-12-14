import { ANON, statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests } from './support/base-ui'
import { WS_A } from './support/env'
import { scopeExtension } from './support/extensions'
import {
  allowRowNoise,
  createRow,
  drop,
  listRow,
  putTable,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-13 (docs/USER-FLOWS.md 2.14) — plugins in the row "Ações" menu
 * (`ExtensionSlot id="table.row.actions"`) and in the table bar (`table.actions`).
 * Enables `register-ip` and restricts the scope of the 3 plugins to a disposable table;
 * the `finally` restores state and scope.
 */
test.use({ storageState: statePath('master') })

// covers: F-ROW-051 F-ROW-052 F-ROW-053 F-ROW-054
test('ROW-13 "Registrar IP" with double click (one POST), "Copiar link" and "Imprimir"', async ({
  page,
  context,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Plugins', [{ name: 'Ip', type: 'TEXT_SHORT' }])
  const restores: Array<() => Promise<void>> = []
  try {
    for (const key of ['register-ip', 'copy-record-link', 'print-table'])
      restores.push(await scopeExtension(api, key, [t._id]))
    const { _id } = await createRow(api, t.slug, { nome: 'ComIp' })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.addInitScript(() => {
      window.__printed = 0
      window.print = (): void => {
        window.__printed += 1
      }
    })
    await openTable(page, t.slug)
    await expect(listRow(page, 'ComIp')).toBeVisible({ timeout: 20_000 })

    await listRow(page, 'ComIp').getByRole('button', { name: 'Ações' }).click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Visualizar' }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Editar' }))
      .toBeVisible()
    const reg = page.getByTestId('plugin-register-ip')
    await expect(reg).toBeVisible()
    const posts = countRequests(
      page,
      'POST',
      new RegExp(`/plugins/register-ip/${t.slug}/${_id}$`),
    )
    await reg.dblclick()
    const toasts = page.locator('[data-sonner-toast]', {
      hasText: 'IP registrado',
    })
    const ok = toasts.first()
    await expect(ok).toBeVisible({ timeout: 15_000 })
    await expect.soft(ok).toContainText(/IP .+ gravado no registro\./)
    // Both clicks of the double click went out before the response behind the toast.
    expect.soft(posts(), 'duplo clique = um POST').toBe(1)
    await expect.soft(toasts, 'duplo clique = um toast').toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect
      .soft(
        listRow(page, 'ComIp')
          .getByTestId('text-short-cell')
          .filter({ hasText: /\d+\.\d+|::/ }),
        'IP na celula so depois de F5 (mutations.ts:3898)',
      )
      .toBeVisible({ timeout: 5_000 })

    // Copy link.
    await listRow(page, 'ComIp').getByRole('button', { name: 'Ações' }).click()
    await page.getByTestId('plugin-copy-record-link').click()
    await expect
      .soft(page.locator('[data-sonner-toast]', { hasText: 'Link copiado' }))
      .toBeVisible()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    expect.soft(link).toContain(`/tables/${t.slug}/row/${_id}`)
    await page.keyboard.press('Escape')

    // Print <table>.
    const print = page.getByTestId('plugin-print-table')
    await expect.soft(print).toContainText(`Imprimir ${t.name}`)
    await print.click()
    expect.soft(await page.evaluate(() => window.__printed)).toBe(1)

    // "Editar" do menu leva a /edit.
    await listRow(page, 'ComIp').getByRole('button', { name: 'Ações' }).click()
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect.soft(page).toHaveURL(/\/edit$/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    for (const r of restores.reverse()) await r()
    await drop(api, t.slug)
  }
})

test('ROW-13a read-only user on the list does not see the actions column (nor the plugins)', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Leitura', [])
  const restore = await scopeExtension(api, 'copy-record-link', [t._id])
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await createRow(api, t.slug, { nome: 'SoLer' })
    await openTable(page, t.slug)
    await expect(listRow(page, 'SoLer')).toBeVisible({ timeout: 20_000 })
    await expect
      .soft(
        listRow(page, 'SoLer').getByRole('button', { name: 'Ações' }),
        'sem UPDATE_ROW nao ha menu de acoes na LIST (table-list-view.tsx:348,381)',
      )
      .toHaveCount(0)
    await expect
      .soft(
        listRow(page, 'SoLer').getByRole('link', { name: 'Abrir registro' }),
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    await restore()
    await drop(api, t.slug)
  }
})

test('ROW-13b a plugin outside the configured scope does not show', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Escopo', [])
  const restore = await scopeExtension(api, 'register-ip', [t._id])
  try {
    await openTable(page, 'e2e-todos-campos')
    await listRow(page, 'Registro01')
      .getByRole('button', { name: 'Ações' })
      .click()
    await expect(
      page.getByRole('menuitem', { name: 'Visualizar' }),
    ).toBeVisible()
    await expect.soft(page.getByTestId('plugin-register-ip')).toHaveCount(0)
    await page.keyboard.press('Escape')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await restore()
    await drop(api, t.slug)
  }
})

test('ROW-13c anonymous does not see plugins', async ({ browser, errors }) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Anonimo', [])
  const restores = [
    await scopeExtension(api, 'print-table', [t._id]),
    await scopeExtension(api, 'copy-record-link', [t._id]),
  ]
  const ctx = await browser.newContext({ storageState: ANON })
  const page = await ctx.newPage()
  try {
    await putTable(api, t.slug, {
      permissions: {
        ...t.permissions,
        VIEW_TABLE: { kind: 'PUBLIC', group: null },
        VIEW_ROW: { kind: 'PUBLIC', group: null },
      },
    })
    await createRow(api, t.slug, { nome: 'Publico' })
    await page.goto(`/w/${WS_A}/tables/${t.slug}`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page.getByTestId('plugin-print-table')).toHaveCount(0)
    await expect
      .soft(page.getByRole('button', { name: 'Ações' }))
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    for (const r of restores.reverse()) await r()
    await drop(api, t.slug)
  }
})
