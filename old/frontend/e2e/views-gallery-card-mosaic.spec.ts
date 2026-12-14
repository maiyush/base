import { statePath } from './support/actors'
import { createTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups } from './support/base-ui'
import { uniq } from './support/env'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  activateByKey,
  allowViewNoise,
  cloneTemplate,
  galleryScratch,
  gotoTable,
  openTableFromMenu,
  roundTripStyle,
} from './support/views'

/**
 * VIEW-GALLERY-01, VIEW-CARD-01, VIEW-MOSAIC-01 (docs/USER-FLOWS.md 2.15) — `TVW/table-grid-view.tsx`,
 * `TVW/table-card-view.tsx`, `TVW/table-mosaic-view.tsx`, `TVW/table-row-actions-menu.tsx`,
 * `TVW/table-view-cell.tsx`. Read on the fixtures; style switch and states on a disposable copy.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VGC ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VGC ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-VIEW-002 F-VIEW-038 F-VIEW-039 F-VIEW-040 F-VIEW-041 F-VIEW-042 F-VIEW-043 F-VIEW-044 F-VIEW-046 F-VIEW-047 F-VIEW-058
test('VIEW-GALLERY-01 gallery: cards with cover/title/description, "Ver detalhes", "Registro" card, selection, actions', async ({
  page,
  errors,
  a11y,
}) => {
  await page.route(/\/tables\/e2e-galeria\/rows\/paginated/, async (route) => {
    await new Promise((r) => setTimeout(r, 1200))
    await route.continue()
  })
  await openTableFromMenu(page, 'E2E Galeria')
  await expect
    .soft(page.locator('[data-slot="skeleton"]').first())
    .toBeVisible()
  const grid = page.getByTestId('table-grid-view')
  await expect(grid).toBeVisible({ timeout: 30_000 })
  await page.unroute(/\/tables\/e2e-galeria\/rows\/paginated/)
  await a11y('view-gallery')
  const details = grid.getByRole('link', { name: /Ver detalhes/ })
  await expect.soft(details).toHaveCount(6)
  // Cover (FILE) rendered as an image; field label above the value.
  await expect.soft(grid.locator('img').first()).toBeVisible()
  // Card title = 1st visible TEXT_SHORT (the seed native `nome`: "Nome1", value of the cloned template).
  await expect
    .soft(grid.getByText('Nome1', { exact: true }).first())
    .toBeVisible()
  await expect.soft(page.getByTestId('pagination')).toBeVisible()
  // The card itself does not open the record.
  await grid.getByText('Nome1', { exact: true }).first().click()
  await expect.soft(page).not.toHaveURL(/\/row\//)
  await details.first().click()
  await expect(page).toHaveURL(/\/tables\/e2e-galeria\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(grid).toBeVisible({ timeout: 30_000 })
  // Selection (UPDATE_ROW) turns on the bulk bar.
  await grid
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .first()
    .click()
  await expect.soft(page.getByText('1 registro selecionado')).toBeVisible()
  await grid
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .first()
    .click()
  // Card "Acoes" menu: Visualizar / Editar (no trash here).
  await grid.getByRole('button', { name: 'Ações' }).first().click()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Enviar para lixeira' }))
    .toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await expect.soft(page).toHaveURL(/\/edit$/)
  await page.goBack()
  await expect(grid).toBeVisible({ timeout: 30_000 })
  await grid.getByRole('button', { name: 'Ações' }).first().click()
  await page.getByRole('menuitem', { name: 'Visualizar' }).click()
  await expect.soft(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
  await page.goBack()
  // Dashed "Registro" card (last item) creates.
  await grid.getByRole('link', { name: 'Registro', exact: true }).click()
  await expect.soft(page).toHaveURL(/\/tables\/e2e-galeria\/row\/new$/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-045 F-VIEW-051
test('VIEW-GALLERY-01a without cover: "sem imagem"; draft; empty gallery without empty state; style switch', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await galleryScratch(api, true)
  const empty = await galleryScratch(api, false)
  try {
    await gotoTable(page, t.slug, 'table-grid-view')
    const grid = page.getByTestId('table-grid-view')
    await expect.soft(grid.getByText('sem imagem').first()).toBeVisible()
    await expect.soft(grid.getByText('Rascunho').first()).toBeVisible()
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Galeria', style: 'GALLERY' },
      { label: 'Lista', style: 'LIST' },
    )

    // Empty: only the "Registro" card; no empty message (blank screen — low).
    await gotoTable(page, empty.slug, 'table-grid-view')
    await expect
      .soft(
        page
          .getByTestId('table-grid-view')
          .getByRole('link', { name: 'Registro', exact: true }),
      )
      .toBeVisible()
    await expect
      .soft(
        page.getByText(/Nenhum registro/),
        'galeria vazia sem estado vazio (tela em branco)',
      )
      .toBeVisible({ timeout: 3000 })
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await dropTable(api, empty.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-004 F-VIEW-048 F-VIEW-049 F-VIEW-050 F-VIEW-052 F-VIEW-060 F-VIEW-062
test('VIEW-CARD-01 card: article opens by click/Enter/Space, checkbox does not open, "Ações", no create in the view', async ({
  page,
  errors,
  a11y,
}) => {
  await page.route(/\/tables\/e2e-card\/rows\/paginated/, async (route) => {
    await new Promise((r) => setTimeout(r, 1200))
    await route.continue()
  })
  await openTableFromMenu(page, 'E2E Card')
  await expect
    .soft(page.locator('[data-slot="skeleton"]').first())
    .toBeVisible()
  const view = page.getByTestId('table-card-view')
  await expect(view).toBeVisible({ timeout: 30_000 })
  await page.unroute(/\/tables\/e2e-card\/rows\/paginated/)
  await a11y('view-card')
  const articles = view.locator('article')
  await expect.soft(articles).toHaveCount(6)
  // Layout fields with fallback: title (1st TEXT_SHORT), description (1st TEXT_LONG), cover (1st FILE).
  await expect.soft(articles.first()).toContainText('Titulo')
  await expect.soft(articles.first().locator('img')).toHaveCount(1)
  // No create button inside the view; the header "Registro" exists.
  await expect
    .soft(view.getByRole('link', { name: 'Registro', exact: true }))
    .toHaveCount(0)
  await expect
    .soft(page.getByRole('link', { name: 'Registro', exact: true }))
    .toBeVisible()
  // The checkbox does not open the record.
  await articles
    .first()
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .click()
  await expect.soft(page).not.toHaveURL(/\/row\//)
  await expect.soft(page.getByText('1 registro selecionado')).toBeVisible()
  await articles
    .first()
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .click()
  // Actions.
  await articles.first().getByRole('button', { name: 'Ações' }).click()
  await page.getByRole('menuitem', { name: 'Visualizar' }).click()
  await expect.soft(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(view).toBeVisible({ timeout: 30_000 })
  // Click, Enter and Space on the article.
  await articles.first().click({ position: { x: 300, y: 20 } })
  await expect.soft(page).toHaveURL(/\/tables\/e2e-card\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(view).toBeVisible({ timeout: 30_000 })
  await activateByKey(
    page,
    view.locator('article').first(),
    'Enter',
    'e2e-card',
  )
  await activateByKey(
    page,
    view.locator('article').first(),
    'Space',
    'e2e-card',
  )
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-005 F-VIEW-053 F-VIEW-054 F-VIEW-055 F-VIEW-056 F-VIEW-057
test('VIEW-MOSAIC-01 mosaic: columns, article opens by click/Enter/Space, checkbox, "Ações", no create in the view', async ({
  page,
  errors,
  a11y,
}) => {
  await page.route(/\/tables\/e2e-mosaico\/rows\/paginated/, async (route) => {
    await new Promise((r) => setTimeout(r, 1200))
    await route.continue()
  })
  await openTableFromMenu(page, 'E2E Mosaico')
  await expect
    .soft(page.locator('[data-slot="skeleton"]').first())
    .toBeVisible()
  const view = page.getByTestId('table-mosaic-view')
  await expect(view).toBeVisible({ timeout: 30_000 })
  await page.unroute(/\/tables\/e2e-mosaico\/rows\/paginated/)
  await a11y('view-mosaic')
  const articles = view.locator('article')
  await expect.soft(articles).toHaveCount(6)
  await expect
    .soft(view.getByRole('link', { name: 'Registro', exact: true }))
    .toHaveCount(0)
  await articles
    .first()
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .click()
  await expect.soft(page).not.toHaveURL(/\/row\//)
  await articles
    .first()
    .getByRole('checkbox', { name: /^Selecionar (registro|linha) / })
    .click()
  await articles.first().getByRole('button', { name: 'Ações' }).click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await expect.soft(page).toHaveURL(/\/edit$/)
  await page.goBack()
  await expect(view).toBeVisible({ timeout: 30_000 })
  // The top of the article is the cover (image link in a new tab, with stopPropagation): clicks on the
  // bottom breathing room (body padding), outside any inner control.
  const box = await articles.first().boundingBox()
  await articles
    .first()
    .click({ position: { x: 20, y: (box?.height ?? 40) - 6 } })
  await expect.soft(page).toHaveURL(/\/tables\/e2e-mosaico\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(view).toBeVisible({ timeout: 30_000 })
  await activateByKey(
    page,
    view.locator('article').first(),
    'Enter',
    'e2e-mosaico',
  )
  await activateByKey(
    page,
    view.locator('article').first(),
    'Space',
    'e2e-mosaico',
  )
  expect.soft(errors.unexpected()).toEqual([])
})

test('VIEW-CARD-01a and VIEW-MOSAIC-01a: style switch and "Sem título"/"sem imagem" on a template copy', async ({
  page,
  errors,
}) => {
  const api = await master()
  const card = await cloneTemplate(api, 'CARDS_TEMPLATE', 'E2E VGC', 'CARD')
  const mosaic = await cloneTemplate(
    api,
    'MOSAIC_TEMPLATE',
    'E2E VGC',
    'MOSAIC',
  )
  // "sem imagem" is the placeholder of a record without a cover (table-card-view.tsx and
  // table-mosaic-view.tsx: `!thumbField || !hasLayoutCover`), with or without an image field.
  const plainCard = await createTable(
    api,
    uniq('E2E VGC ').slice(0, 40),
    'CARD',
  )
  const plainMosaic = await createTable(
    api,
    uniq('E2E VGC ').slice(0, 40),
    'MOSAIC',
  )
  try {
    // Draft without title and without image.
    for (const slug of [
      card.slug,
      mosaic.slug,
      plainCard.slug,
      plainMosaic.slug,
    ]) {
      await ok(await api.patch(`/tables/${slug}/rows/auto-save`, { data: {} }))
    }
    await gotoTable(page, plainCard.slug, 'table-card-view')
    await expect
      .soft(page.getByTestId('table-card-view').getByText('sem imagem'))
      .toBeVisible()
    await gotoTable(page, plainMosaic.slug, 'table-mosaic-view')
    await expect
      .soft(page.getByTestId('table-mosaic-view').getByText('sem imagem'))
      .toBeVisible()
    await gotoTable(page, card.slug, 'table-card-view')
    await expect
      .soft(
        page.getByTestId('table-card-view').getByText('sem imagem').first(),
        'registro sem capa mostra "sem imagem" mesmo com campo de imagem',
      )
      .toBeVisible()
    await expect
      .soft(page.getByTestId('table-card-view').getByText('Rascunho'))
      .toBeVisible()
    await roundTripStyle(
      page,
      card.slug,
      { label: 'Card', style: 'CARD' },
      { label: 'Mosaico', style: 'MOSAIC' },
    )
    await gotoTable(page, mosaic.slug, 'table-mosaic-view')
    await expect
      .soft(
        page.getByTestId('table-mosaic-view').getByText('sem imagem').first(),
        'registro sem capa mostra "sem imagem" mesmo com campo de imagem',
      )
      .toBeVisible()
    await roundTripStyle(
      page,
      mosaic.slug,
      { label: 'Mosaico', style: 'MOSAIC' },
      { label: 'Galeria', style: 'GALLERY' },
    )
    await page.reload()
    await waitHydrated(page)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, card.slug)
    await dropTable(api, mosaic.slug)
    await dropTable(api, plainCard.slug)
    await dropTable(api, plainMosaic.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
