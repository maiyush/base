import { statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import { readClipboard, waitApi } from './support/base-ui'
import { WS_A } from './support/env'
import { asText, defined } from './support/narrow'
import {
  allowRowNoise,
  createRow,
  drop,
  getRow,
  putTable,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-14 (docs/USER-FLOWS.md 2.14) — friendly link `/tables/:slug/:rowSlug`
 * (`R/tables/$slug/$rowSlug/index.tsx`) and link by id. Disposable table with
 * "Campo para slug da URL de registro" = `nome` (`e2e-todos-campos` stays untouched).
 */
test.use({ storageState: statePath('master') })

// covers: F-ROW-003 F-ROW-004 F-ROW-011
test('ROW-14 friendly link resolves by slug and switches to /row/<id>; Back without loop; unknown = handled 404', async ({
  page,
  context,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Slug', [])
  try {
    const nameField = defined(t.fields.find((f) => f.slug === 'nome'))
    await putTable(api, t.slug, { rowSlugFieldId: nameField._id })
    const { _id } = await createRow(api, t.slug, { nome: 'Amigavel' })
    const row = await getRow(api, t.slug, _id)
    const rowSlug = asText(row.sharedRowSlug ?? '')
    expect(rowSlug, 'registro ganhou sharedRowSlug').not.toBe('')

    // Preview (SSR) do link amigavel.
    const html = await (
      await page.request.get(`/tables/${t.slug}/${rowSlug}`)
    ).text()
    expect.soft(html).toMatch(/property="og:title"[^>]*content="[^"]*Amigavel/)

    await openTable(page, t.slug)
    const bySlug = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${t.slug}/rows/by-slug/${rowSlug}$`),
    )
    await page.goto(`/tables/${t.slug}/${rowSlug}`)
    expect.soft((await bySlug).ok()).toBe(true)
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/row/${_id}$`), {
      timeout: 30_000,
    })
    await expect(page.getByTestId('row-detail-view')).toBeVisible()
    await page.goBack()
    await expect
      .soft(page, 'Back volta para a lista, sem loop no link amigavel')
      .toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`))

    // Share with a configured slug: /w/<ws>/tables/<slug>/<rowSlug>.
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`/tables/${t.slug}/row/${_id}`)
    await waitHydrated(page)
    await page
      .getByRole('button', { name: 'Compartilhar', exact: true })
      .click()
    await expect(
      page.locator('[data-sonner-toast]', {
        hasText: 'Link do registro copiado',
      }),
    ).toBeVisible()
    expect
      .soft(await readClipboard(page))
      .toMatch(new RegExp(`/w/${WS_A}/tables/${t.slug}/${rowSlug}$`))

    // Unknown slug: page not found, without "Algo deu errado".
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    await page.goto(`/tables/${t.slug}/nao-existe-mesmo`)
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('route-not-found-page'))
      .toBeVisible({ timeout: 40_000 })
    await expect.soft(page.getByText('Página não encontrada')).toBeVisible()
    await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
    await expect
      .soft(page.getByRole('link', { name: 'Voltar ao início' }))
      .toBeVisible()
    // Segmento reservado.
    await page.goto(`/tables/${t.slug}/detail`)
    await waitHydrated(page)
    await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
