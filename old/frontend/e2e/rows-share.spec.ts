import { statePath } from './support/actors'
import { createRow, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { readClipboard } from './support/base-ui'
import { WS_A, alnum } from './support/env'
import { scopeExtension } from './support/extensions'
import { defined } from './support/narrow'
import {
  allowRowNoise,
  dropRow,
  listRowAction,
  otherWorkspaceContext,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-04 (docs/USER-FLOWS.md 2.14) — share the record link (`row-share-btn`,
 * `TC/row-detail.tsx:219-236`, `lib/share.ts`). Read only on `e2e-todos-campos`.
 */
test.use({ storageState: statePath('master') })

const ALL_FIELDS_SLUG = 'e2e-todos-campos'

// covers: F-ROW-002 F-ROW-003 F-ROW-011
test('ROW-04 share: toast, URL with /w/<workspace>, opens the right record in another context and the preview has og:title', async ({
  page,
  context,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  // Own record: the seeded rows of e2e-todos-campos are deleted by other specs.
  const api = await master()
  const name = alnum('Share')
  const { _id: rowId } = await createRow(api, ALL_FIELDS_SLUG, {
    nome: name,
    texto: name,
  })
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${rowId}`)
    await waitHydrated(page)
    await expect(page.getByTestId('row-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByRole('button', { name: 'Compartilhar', exact: true })
      .click()
    const t = page.locator('[data-sonner-toast][data-type="info"]', {
      hasText: 'Link do registro copiado',
    })
    await expect(t).toBeVisible()
    await expect
      .soft(t)
      .toContainText(
        'O link do registro foi copiado para a área de transferência',
      )
    const link = await readClipboard(page)
    expect
      .soft(link)
      .toContain(`/w/${WS_A}/tables/${ALL_FIELDS_SLUG}/row/${rowId}`)

    // Link preview (SSR): og:title with the record title.
    const html = await (await page.request.get(link)).text()
    expect
      .soft(html, 'og:title do registro no <head> do link')
      .toMatch(new RegExp(`property="og:title"[^>]*content="[^"]*${name}`))

    // Another context with another workspace active: the link switches the workspace and opens the record.
    for (const key of ['master', 'registered'] as const) {
      const ctx = await otherWorkspaceContext(browser, key)
      const p = await ctx.newPage()
      try {
        await p.goto(link)
        await p
          .waitForURL(new RegExp(`/tables/${ALL_FIELDS_SLUG}/row/${rowId}`), {
            timeout: 30_000,
          })
          .catch(() => null)
        await waitHydrated(p)
        await expect
          .soft(
            p.getByTestId('row-detail-view'),
            `${key}: o link abre o registro`,
          )
          .toBeVisible({ timeout: 30_000 })
        await expect
          .soft(p.getByTestId('row-detail-view').getByText(name).first())
          .toBeVisible()
      } finally {
        await ctx.close()
      }
    }
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, ALL_FIELDS_SLUG, rowId)
  }
})

// covers: F-ROW-054
test('ROW-04a "Copiar link" plugin builds a URL without /w/<workspace> and does not open with another workspace active', async ({
  page,
  context,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const s = seed()
  const restore = await scopeExtension(api, 'copy-record-link', [
    defined(s.tables[ALL_FIELDS_SLUG])._id,
  ])
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await openTable(page, ALL_FIELDS_SLUG)
    await listRowAction(page, 'Registro01', 'Copiar link')
    await expect(
      page.locator('[data-sonner-toast]', { hasText: 'Link copiado' }),
    ).toBeVisible()
    const link = await readClipboard(page)
    expect
      .soft(
        link,
        'plugin copy-record-link sem prefixo de ambiente (extensions/core/plugins/copy-record-link/index.tsx:22-31)',
      )
      .toContain(`/w/${WS_A}/`)
    const ctx = await otherWorkspaceContext(browser, 'master')
    const p = await ctx.newPage()
    try {
      await p.goto(link)
      await waitHydrated(p)
      await expect
        .soft(
          p.getByTestId('row-detail-view'),
          'link do plugin com outro ambiente ativo nao abre o registro',
        )
        .toBeVisible({ timeout: 30_000 })
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await restore()
  }
})

test('ROW-04b rejected clipboard shows "Não foi possível copiar"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'toast-error', text: /Não foi possível copiar/ })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () =>
          Promise.reject(new DOMException('negado', 'NotAllowedError')),
        readText: () => Promise.reject(new Error('negado')),
      },
    })
  })
  const api = await master()
  const name = alnum('Share')
  const { _id: rowId } = await createRow(api, ALL_FIELDS_SLUG, {
    nome: name,
    texto: name,
  })
  try {
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${rowId}`)
    await waitHydrated(page)
    await expect(page.getByTestId('row-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByRole('button', { name: 'Compartilhar', exact: true })
      .click()
    const t = page.locator('[data-sonner-toast][data-type="error"]', {
      hasText: 'Não foi possível copiar',
    })
    await expect(t).toBeVisible()
    await expect
      .soft(t)
      .toContainText('O navegador recusou o acesso à área de transferência.')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, ALL_FIELDS_SLUG, rowId)
  }
})
