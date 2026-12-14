import { ANON, statePath } from './support/actors'
import { createField, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  captchaAnswer,
  dialog,
  exerciseLeftSheetClose,
  force500,
  openFilters,
  toast,
  waitApi,
} from './support/base-ui'
import { WS_A } from './support/env'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  PUB3,
  allowViewNoise,
  clipboard,
  gotoTable,
  openTableFromMenu,
  scratchTablePage,
  styleButton,
} from './support/views'

/**
 * VIEW-LIST-01 (continued) — the table page around the view (`R/-components/table-view.tsx`,
 * `R/index.tsx`): header, toolbar, states, pagination footer. Disposable table with
 * 12 records (2 pages of 10), one FILE and one filterable field.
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
    params: { page: 1, perPage: 50, name: 'E2E VT ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VT ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-TV-001 F-TV-002 F-TV-003 F-TV-005 F-TV-006 F-TV-007 F-TV-008 F-TV-009 F-TV-010 F-TV-011 F-TV-012 F-TV-014
// covers: F-TV-017 F-TV-018 F-TV-019 F-TV-021 F-TV-022 F-TV-027 F-TV-028 F-TV-029 F-TV-030 F-TV-035 F-TV-036 F-TV-037
// covers: F-TV-038 F-TV-039 F-TV-040 F-TV-041 F-TV-042 F-TV-044 F-TV-045 F-TV-046 F-TV-047 F-TV-054 F-TV-055 F-TV-056 F-TV-057
test('VIEW-LIST-01e table page: header, filters in the URL, Exibicao, CSV, Configuracao, embed, pagination', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const t = await scratchTablePage(api)
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    // Opened from the menu (client navigation: the loader fetches table and setting in the browser).
    const gets: Array<string> = []
    page.on('request', (r) => {
      if (r.method() === 'GET')
        gets.push(new URL(r.url()).pathname + new URL(r.url()).search)
    })
    await openTableFromMenu(page, t.name, 'table-list-view')
    expect
      .soft(
        gets.some(
          (g) =>
            g.startsWith(`/tables/${t.slug}?`) || g === `/tables/${t.slug}`,
        ),
        'loader sem GET /tables/:slug',
      )
      .toBe(true)
    // The setting makes no GET here: `_private/layout.tsx` already puts it in the cache and the table loader
    // `ensureQueryData` reuses it (no new request on client navigation).
    expect
      .soft(
        gets.some(
          (g) =>
            g.includes(`/tables/${t.slug}/rows/paginated`) &&
            g.includes('viewStyle=LIST'),
        ),
        'rows sem viewStyle',
      )
      .toBe(true)
    await expect(page).toHaveTitle(new RegExp(`^${t.name} - `))
    await expect
      .soft(page.getByRole('heading', { level: 1, name: t.name }))
      .toBeVisible()
    await a11y('table-page')

    // Share: copies the clean URL (without filters) and notifies.
    await page.getByRole('button', { name: 'Compartilhar' }).click()
    await expect
      .soft(toast(page, 'info', 'Link da tabela copiado'))
      .toBeVisible()
    expect.soft(await clipboard(page)).toMatch(new RegExp(`/tables/${t.slug}$`))

    // ?search= stays in the URL: it is the list search (goes to the API as `search`) and the slug that
    // a field may have (ROW-12a/12c, ff4448117). page=1 leaves the URL.
    await page.goto(`/tables/${t.slug}?search=zzz&page=1`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page).toHaveURL(/search=zzz/)
    await expect.soft(page).not.toHaveURL(/page=1/)
    // The filters below start from the list without search.
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })

    // Filters: side panel, filterable field "Titulo" (only it), Pesquisar writes to the URL; F5 keeps it; Limpar.
    await page.getByRole('button', { name: /^Filtros/ }).click()
    const side = page.getByTestId('filter-sidebar')
    await expect(side).toBeVisible()
    await expect.soft(side.getByTestId('filter-input-titulo')).toBeVisible()
    await expect.soft(side.getByTestId('filter-input-arquivo')).toHaveCount(0)
    await side.getByTestId('filter-input-titulo').fill('par')
    const filtered = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${t.slug}/rows/paginated`),
    )
    await side.getByTestId('filter-submit-btn').click()
    expect.soft((await filtered).url()).toMatch(/titulo=par/)
    await expect.soft(page).toHaveURL(/titulo=par/)
    await expect
      .soft(page.getByRole('button', { name: /^Filtros/ }))
      .toContainText('1')
    // Sorting together with a filter: both stay in the URL and survive F5.
    await page
      .getByTestId('data-table-header')
      .getByTestId('column-header-order-nome')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-desc-btn').click()
    await expect.soft(page).toHaveURL(/order-nome=desc/)
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page)
      .toHaveURL(/titulo=par.*order-nome=desc|order-nome=desc.*titulo=par/)
    await expect.soft(page.getByTestId('table-row-0')).toContainText('Linha12')
    await openFilters(page, page.getByTestId('filter-sidebar'))
    await page
      .getByTestId('filter-sidebar')
      .getByTestId('filter-clear-btn')
      .click()
    // "Limpar" clears the panel fields and keeps the sorting, on purpose (filter-fields.tsx,
    // handleClear; fixes B-055). The desktop panel stays mounted with width 0.
    await expect.soft(page).not.toHaveURL(/titulo=/)
    await expect.soft(page).toHaveURL(/order-nome=desc/)
    await page.getByTestId('filter-close-btn').click()
    await expect.soft(page.getByTestId('filter-sidebar')).toBeHidden()

    // Exibicao: a simple table only offers List and Gallery; with TEXT_LONG Card and Mosaic show up.
    await styleButton(page).click()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Lista' }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Galeria' }))
      .toBeVisible()
    for (const n of [
      'Documento',
      'Card',
      'Mosaico',
      'Kanban',
      'Fórum',
      'Calendário',
      'Gantt',
    ])
      await expect
        .soft(page.getByRole('menuitemradio', { name: n }))
        .toHaveCount(0)
    await page.keyboard.press('Escape')
    await createField(api, t.slug, {
      name: 'Resumo',
      type: 'TEXT_LONG',
      permissions: PUB3,
    })
    await page.reload()
    await waitHydrated(page)
    await styleButton(page).click()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Card' }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Mosaico' }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Documento' }))
      .toHaveCount(0)
    await page.keyboard.press('Escape')

    // CSV: Exportar downloads the file; Importar opens the dialog (the unnamed trigger exists).
    await page.getByTestId('table-rows-csv-btn').click()
    await expect.soft(page.getByTestId('table-rows-csv-content')).toBeVisible()
    const download = page.waitForEvent('download')
    await page.getByTestId('table-rows-csv-export').click()
    const dl = await download
    expect.soft(dl.suggestedFilename()).toMatch(/\.csv$/)
    await page.getByTestId('table-rows-csv-btn').click()
    await page.getByTestId('table-rows-csv-import').click()
    await expect.soft(dialog(page, 'Importar CSV')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.soft(dialog(page, 'Importar CSV')).toBeHidden()

    // Configuracao: "Campos", "Grupo de campos", "Geral" groups.
    const openConfig = async (): Promise<void> => {
      await page
        .getByRole('button', { name: 'Configuração', exact: true })
        .click()
      await expect(page.getByTestId('table-config-dropdown')).toBeVisible()
    }
    await openConfig()
    for (const g of ['Campos', 'Grupo de campos', 'Geral'])
      await expect
        .soft(
          page
            .getByTestId('table-config-dropdown')
            .getByText(g, { exact: true }),
        )
        .toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Conectar IA' }))
      .toHaveCount(0)
    await page.getByRole('menuitem', { name: 'Novo campo' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/field/new`))
    await page.goBack()
    await openConfig()
    await page.getByRole('menuitem', { name: 'Gerenciar campos' }).hover()
    await page.getByRole('menuitem', { name: /Editar\s*Titulo/ }).click()
    await expect.soft(page).toHaveURL(/\/field\/[0-9a-f]{24}/)
    await page.goBack()
    await openConfig()
    await page.getByRole('menuitem', { name: 'Gerenciar campos' }).hover()
    await page.getByRole('menuitem', { name: 'Gerenciar', exact: true }).click()
    await expect
      .soft(page.getByRole('dialog', { name: 'Gerenciar campos' }))
      .toBeVisible()
    await page.keyboard.press('Escape')
    await openConfig()
    await page.getByRole('menuitem', { name: 'Novo grupo' }).click()
    await expect.soft(page).toHaveURL(/field-type=FIELD_GROUP/)
    await page.goBack()
    await openConfig()
    await page.getByRole('menuitem', { name: 'Editar tabela' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/detail`))
    await page.goBack()
    await openConfig()
    await page.getByRole('menuitem', { name: 'Métodos' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/methods`))
    await page.goBack()
    await openConfig()
    await page.getByRole('menuitem', { name: 'Informações da API' }).click()
    await expect
      .soft(page.getByTestId('api-endpoints-modal'))
      .toContainText(`API Endpoints - ${t.slug}`)
    await page.keyboard.press('Escape')
    await openConfig()
    // The menu opens the dialog with the code (the silent copy could be lost); "Copiar codigo" copies.
    await page.getByRole('menuitem', { name: 'Gerar código embed' }).click()
    const embed = page.getByRole('dialog', { name: 'Código embed' })
    await expect(embed).toBeVisible()
    const iframe = new RegExp(
      `<iframe src=".*/tables/${t.slug}" title="[^"]*" width="100%" height="600"`,
    )
    await expect.soft(embed.getByLabel('Código')).toHaveValue(iframe)
    await embed.getByRole('button', { name: 'Copiar código' }).click()
    await expect.soft(toast(page, 'info', 'Código embed copiado')).toBeVisible()
    expect.soft(await clipboard(page)).toMatch(iframe)
    await page.keyboard.press('Escape')
    await expect(embed).toBeHidden()

    // `table.actions` slot: "Imprimir" plugin on, but with table scope `none` -> no button.
    await expect.soft(page.getByTestId('plugin-print-table')).toHaveCount(0)
    // Chat only with the AI assistant on (off on this installation: no button).
    await expect
      .soft(page.getByRole('button', { name: 'Assistente', exact: true }))
      .toHaveCount(0)

    // Pagination: 12 records, 10 per page.
    const pag = page.getByTestId('pagination')
    await expect(pag).toBeVisible()
    await expect.soft(pag).toContainText('Itens por página:')
    await expect.soft(pag).toContainText('/2')
    await expect.soft(page.getByTestId('pagination-first-btn')).toBeDisabled()
    await page.getByRole('button', { name: 'Próxima página' }).click()
    await expect.soft(page).toHaveURL(/page=2/)
    await expect
      .soft(page.getByRole('button', { name: 'Última página', exact: true }))
      .toBeDisabled()
    await page.getByTestId('pagination-prev-btn').click()
    await expect.soft(page).not.toHaveURL(/page=2/)
    await page
      .getByRole('button', { name: 'Última página', exact: true })
      .click()
    await expect.soft(page).toHaveURL(/page=2/)
    await page.getByTestId('pagination-first-btn').click()
    await page.getByTestId('pagination-per-page-select').click()
    await page.getByRole('option', { name: '20' }).click()
    await expect.soft(page).toHaveURL(/perPage=20/)
    await expect.soft(page.getByTestId('table-row-11')).toBeVisible()

    // "Registro" creates; "Voltar para tabelas" goes back to the list.
    await page.getByRole('link', { name: 'Registro', exact: true }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/row/new$`))
    await page.goBack()
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByRole('link', { name: 'Voltar para tabelas' }).click()
    await expect.soft(page).toHaveURL(/\/tables(\?|$)/)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TV-031 F-TV-032 F-TV-033 F-TV-034
test('VIEW-LIST-01f batch upload: "Arquivos" opens the picker, picking opens the dialog; dragging shows the overlay', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTablePage(api, 1)
  try {
    await gotoTable(page, t.slug, 'table-list-view')
    const trigger = page.getByTestId('file-batch-trigger')
    await trigger.hover()
    await expect
      .soft(page.getByText(/Um registro por arquivo\. Também dá para arrastar/))
      .toBeVisible()
    const chooser = page.waitForEvent('filechooser')
    await trigger.click()
    await (
      await chooser
    ).setFiles([
      { name: 'lote-a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') },
    ])
    const d = dialog(page, 'Criar registros a partir de arquivos')
    await expect.soft(d).toBeVisible()
    await d.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(d).toBeHidden()

    // Dragging a file over the listing: "Solte para criar registros" overlay; leaving hides it.
    const grid = page.getByTestId('table-list-view')
    const dt = await page.evaluateHandle(() => {
      const x = new DataTransfer()
      x.items.add(new File(['a'], 'a.txt', { type: 'text/plain' }))
      return x
    })
    await grid.dispatchEvent('dragenter', { dataTransfer: dt })
    await expect
      .soft(page.getByText('Solte para criar registros'))
      .toBeVisible()
    await expect
      .soft(
        page.getByText(
          'Um registro por arquivo. Pasta e .zip também funcionam.',
        ),
      )
      .toBeVisible()
    await grid.dispatchEvent('dragleave', { dataTransfer: dt })
    await expect.soft(page.getByText('Solte para criar registros')).toBeHidden()
    // Dropping only a hidden file (ignored) -> "Nenhum arquivo aproveitavel". `setData('Files')` does not work:
    // the type becomes "files" (lowercase) and `isFileDrag` requires "Files"; a real File carries the right type.
    errors.allow({ kind: 'toast-error', text: /Nenhum arquivo aproveitável/ })
    const empty = await page.evaluateHandle(() => {
      const x = new DataTransfer()
      x.items.add(new File(['a'], '.DS_Store'))
      return x
    })
    await grid.dispatchEvent('drop', { dataTransfer: empty })
    await expect
      .soft(toast(page, 'error', 'Nenhum arquivo aproveitável'))
      .toBeVisible({ timeout: 5000 })
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TV-004 F-TV-015 F-TV-016 F-TV-048 F-TV-050 F-TV-052 F-TV-053 F-VIEW-059 F-VIEW-061
test('VIEW-LIST-01g states: loading, error with "Tentar novamente", selection resets on paging, trash and empty', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await scratchTablePage(api)
  try {
    // Loading: client navigation with the table delayed -> "Carregando" spinner.
    await page.goto('/tables')
    await waitHydrated(page)
    await page.route(new RegExp(`/tables/${t.slug}$`), async (route) => {
      await new Promise((r) => setTimeout(r, 2500))
      await route.continue()
    })
    await page.goto(`/tables?name=${encodeURIComponent(t.name)}`)
    await waitHydrated(page)
    // The name cell, as `openTableFromMenu` does: the row center lands on the slug's
    // "Copiar link" button and does not navigate.
    await page
      .getByTestId('tables-table')
      .getByRole('row')
      .filter({ hasText: t.name })
      .first()
      .getByRole('cell', { name: t.name, exact: true })
      .click()
    await expect
      .soft(page.getByRole('status', { name: 'Carregando' }).first())
      .toBeVisible()
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.unroute(new RegExp(`/tables/${t.slug}$`))

    // Bulk selection: checking turns on the bar; switching page resets it.
    await page
      .getByRole('checkbox', { name: /^Selecionar registro / })
      .first()
      .click()
    await expect.soft(page.getByText('1 registro selecionado')).toBeVisible()
    await page.getByRole('button', { name: 'Próxima página' }).click()
    await expect(page).toHaveURL(/page=2/)
    await page.getByTestId('pagination-prev-btn').click()
    await expect
      .soft(
        page.getByRole('checkbox', { name: /^Selecionar registro / }).first(),
      )
      .not.toBeChecked()

    // Trash: "Ver lixeira" -> trashed=true, keeping the screen perPage (FE-097, 85c93a060);
    // "Esvaziar lixeira" only there (captcha) -> "Lixeira esvaziada.".
    await ok(await api.patch(`/tables/${t.slug}/rows/${t.rows[0]}/archive`))
    await expect
      .soft(page.getByRole('button', { name: 'Esvaziar lixeira' }))
      .toHaveCount(0)
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect.soft(page).toHaveURL(/trashed=true/)
    await expect.soft(page).not.toHaveURL(/perPage=50/)
    await expect
      .soft(page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }))
      .toHaveText(/Sair da lixeira/)
    await page.getByRole('button', { name: 'Esvaziar lixeira' }).click()
    const d = page.getByTestId('empty-trash-rows-dialog')
    await expect(d).toBeVisible()
    const answer = captchaAnswer(await d.getByText(/Quanto é/).innerText())
    await d.getByPlaceholder('Digite a resposta').fill(String(answer))
    const del = waitApi(page, 'DELETE', /\/rows\/purge$/)
    await d.getByRole('button', { name: 'Excluir permanentemente' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect
      .soft(toast(page, 'success', 'Lixeira esvaziada.'))
      .toBeVisible()
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect.soft(page).not.toHaveURL(/trashed=/)

    // Generic error on the rows (5xx repeated 3x by React Query) -> "Houve um problema" + retry.
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'error-screen' })
    await force500(page, new RegExp(`/tables/${t.slug}/rows/paginated`), 'GET')
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('load-error-page'))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByText('Houve um erro ao buscar dados de registros da tabela'),
      )
      .toBeVisible()
    // `force500` registers the route by function: `unroute` with a RegExp does not remove it.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page
      .getByTestId('load-error-page')
      .getByRole('button', { name: 'Tentar novamente' })
      .click()
    await expect
      .soft(page.getByTestId('table-list-view'))
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TV-013
test('VIEW-LIST-01h mobile: filters in a Sheet (Pesquisar and Limpar close it)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTablePage(api, 2)
  try {
    await page.setViewportSize({ width: 375, height: 812 })
    await gotoTable(page, t.slug)
    // 0.12: no Cancel button (Limpar/Pesquisar are actions); Esc and outside click close.
    await exerciseLeftSheetClose(
      page,
      () => page.getByRole('button', { name: /^Filtros/ }).click(),
      'Filtros',
      { cancel: null },
    )
    await page.getByRole('button', { name: /^Filtros/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filtros' })
    await expect(sheet).toBeVisible()
    await sheet.getByTestId('filter-input-titulo').fill('par')
    await sheet.getByTestId('filter-submit-btn').click()
    await expect.soft(sheet).toBeHidden()
    await expect.soft(page).toHaveURL(/titulo=par/)
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await page.keyboard.press('Escape')
    await expect.soft(sheet).toBeHidden()
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await sheet.getByTestId('filter-clear-btn').click()
    await expect.soft(sheet).toBeHidden()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test.describe('no access / anonymous', () => {
  // covers: F-TV-049
  test.describe('registered', () => {
    test.use({ storageState: statePath('registered') })

    test('VIEW-LIST-01i private table: "Acesso negado"/"Esta tabela é privada", no actions menu', async ({
      page,
      errors,
    }) => {
      errors.allow({ kind: 'http', status: 404 })
      errors.allow({ kind: 'error-screen' })
      await page.goto('/tables/e2e-privada')
      await waitHydrated(page)
      // Logged in with no action on the table, the backend answers 404 TABLE_NOT_FOUND, the same as
      // a missing slug (backend.md 4.6): the screen is "not found", so the slug does not leak.
      // "Esta tabela é privada" stays for the visitor (401). Same rule as ROW-03c.
      await expect
        .soft(page.getByTestId('route-not-found-page'))
        .toBeVisible({ timeout: 30_000 })
      // Uniform 404 since baadd5d2c: the page says "not found", never "private" (no slug leak).
      await expect
        .soft(page.getByRole('heading', { name: 'Página não encontrada' }))
        .toBeVisible()
      await expect.soft(page.getByTestId('table-list-view')).toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    })
  })

  // covers: F-TV-051
  test.describe('anonymous', () => {
    test.use({ storageState: ANON })

    test('VIEW-LIST-01j anonymous on a public table sees the rows without "Voltar para tabelas" nor owner actions', async ({
      page,
      errors,
    }) => {
      errors.allow({ kind: 'http', status: 401 })
      // Anonymous has no workspace cookie: enters through `/w/<workspace>/...` (without it, it lands on the installation plan).
      await page.goto(`/w/${WS_A}/tables/e2e-publica`)
      await waitHydrated(page)
      await expect(page.getByTestId('table-list-view')).toBeVisible({
        timeout: 30_000,
      })
      await expect.soft(page.getByTestId('table-row-0')).toBeVisible()
      await expect
        .soft(page.getByRole('link', { name: 'Voltar para tabelas' }))
        .toHaveCount(0)
      await expect
        .soft(page.getByRole('button', { name: 'Compartilhar' }))
        .toBeVisible()
      await expect
        .soft(page.getByRole('button', { name: /Exibição/ }))
        .toHaveCount(0)
      await expect
        .soft(page.getByRole('button', { name: 'Configuração', exact: true }))
        .toHaveCount(0)
      await expect
        .soft(page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }))
        .toHaveCount(0)
      // Private table for anonymous: warning with "Entrar".
      errors.allow({ kind: 'http', status: 403 })
      errors.allow({ kind: 'error-screen' })
      await page.goto(`/w/${WS_A}/tables/e2e-privada`)
      await waitHydrated(page)
      await expect
        .soft(
          page
            .getByTestId('login-btn')
            .or(page.getByRole('link', { name: 'Entrar' }))
            .first(),
        )
        .toBeVisible({ timeout: 30_000 })
      expect.soft(errors.unexpected()).toEqual([])
    })
  })
})
