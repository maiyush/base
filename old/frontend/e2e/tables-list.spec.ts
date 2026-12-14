import { statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  expectToast,
  openFilters,
  openFromSidebar,
  pickCombobox,
  toast,
  waitApi,
} from './support/base-ui'
import { WS_A, uniq } from './support/env'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable, openList, scratchTable } from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-05 (docs/USER-FLOWS.md 2.12) — `/tables` list: search, filters, sorting, columns,
 * pagination, copy/share and CSV (`R/index.tsx`, `R/-components/table*.tsx`).
 * No global totals: filters by the unique prefix of this spec's tables.
 */
test.use({ storageState: statePath('master') })

// covers: F-TBL-001 F-TBL-002 F-TBL-007 F-TBL-010 F-TBL-011 F-TBL-012 F-TBL-013 F-TBL-018 F-TBL-020
// covers: F-TBL-022 F-TBL-023 F-TBL-024 F-TBL-025 F-TBL-026 F-TBL-027 F-TBL-028
test('TBL-05 list: default sorting, Nome/Criado por filters in the URL, sort, columns', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const prefix = uniq('E2E Lista ').slice(0, 24)
  const a = await scratchTable(api, `${prefix} A`)
  const b = await scratchTable(api, `${prefix} B`)
  try {
    // Opened from the menu; without order-* the route adds order-created-at=desc with replace.
    await page.goto('/profile')
    await waitHydrated(page)
    await openFromSidebar(page, 'Tabelas')
    await expect(page).toHaveURL(/order-created-at=desc/)
    await expect(
      page.getByRole('heading', { name: 'Tabelas', level: 1 }),
    ).toBeVisible()
    await expect
      .soft(page.getByText('Gerencie as tabelas dinâmicas da plataforma'))
      .toBeVisible()
    // Column headers (F-TBL-022..027).
    for (const h of ['Tabela', 'Link (slug)', 'Criado por', 'Criado em'])
      await expect
        .soft(page.getByRole('columnheader', { name: h }))
        .toBeVisible()
    await expect
      .soft(page.getByRole('checkbox', { name: 'Selecionar todas' }))
      .toBeVisible()
    await a11y('tables-list')

    // Nome filter: opens the bar, types, "Pesquisar" -> URL name=.
    await page.getByRole('button', { name: /^Filtros/ }).click()
    const sidebar = page.getByTestId('filter-sidebar')
    await expect(sidebar.getByTestId('filter-input-name')).toBeVisible()
    await sidebar.getByTestId('filter-input-name').fill(prefix)
    const listed = waitApi(page, 'GET', /\/tables\/paginated$/)
    await sidebar.getByTestId('filter-submit-btn').click()
    await listed
    await expect(page).toHaveURL(/name=/)
    const rows = page.getByTestId('tables-table').getByRole('row')
    await expect(rows.filter({ hasText: a.name })).toBeVisible()
    await expect(rows.filter({ hasText: b.name })).toBeVisible()
    await expect.soft(rows).toHaveCount(3) // header + 2
    // Active filters count on the trigger.
    await expect
      .soft(page.getByRole('button', { name: /^Filtros/ }))
      .toContainText('1')

    // F5 keeps the filter.
    await page.reload()
    await waitHydrated(page)
    await expect(
      page
        .getByTestId('tables-table')
        .getByRole('row')
        .filter({ hasText: a.name }),
    ).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(/name=/)

    // "Criado por" filter (multiple USER) -> owner= in the URL.
    await openFilters(page, page.getByTestId('filter-input-name'))
    const owner = page.getByTestId('filter-owner').getByRole('combobox')
    await pickCombobox(page, owner, 'Master', /Master E2E/)
    await page.keyboard.press('Escape')
    await page
      .getByTestId('filter-sidebar')
      .getByTestId('filter-submit-btn')
      .click()
    await expect.soft(page).toHaveURL(/owner=/)
    await expect
      .soft(
        page
          .getByTestId('tables-table')
          .getByRole('row')
          .filter({ hasText: a.name }),
      )
      .toBeVisible()

    // Sort by "Tabela" ascending and descending (order-name in the URL).
    await page
      .getByTestId('column-header-order-name')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-asc-btn').click()
    await expect(page).toHaveURL(/order-name=asc/)
    await expect(
      page
        .getByTestId('tables-table')
        .getByRole('row')
        .filter({ hasText: a.name }),
    ).toBeVisible()
    await expect(
      page
        .getByTestId('tables-table')
        .getByRole('row')
        .filter({ hasText: b.name }),
    ).toBeVisible()
    let names = await page
      .getByTestId('tables-table')
      .getByRole('row')
      .allInnerTexts()
    expect
      .soft(names.findIndex((t) => t.includes(a.name)))
      .toBeLessThan(names.findIndex((t) => t.includes(b.name)))
    await page
      .getByTestId('column-header-order-name')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-desc-btn').click()
    await expect(page).toHaveURL(/order-name=desc/)
    await expect(
      page.getByTestId('tables-table').getByRole('row').nth(1),
    ).toContainText(b.name)
    names = await page
      .getByTestId('tables-table')
      .getByRole('row')
      .allInnerTexts()
    expect
      .soft(names.findIndex((t) => t.includes(b.name)))
      .toBeLessThan(names.findIndex((t) => t.includes(a.name)))
    // "Criado em" ascending.
    await page
      .getByTestId('column-header-order-created-at')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-asc-btn').click()
    await expect.soft(page).toHaveURL(/order-created-at=asc/)
    // Link and Criado por also sort.
    await page
      .getByTestId('column-header-order-link')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-asc-btn').click()
    await expect.soft(page).toHaveURL(/order-link=asc/)
    await page
      .getByTestId('column-header-order-owner')
      .first()
      .getByRole('button')
      .last()
      .click()
    await page.getByTestId('sort-desc-btn').click()
    await expect.soft(page).toHaveURL(/order-owner=desc/)

    // Columns: hide "Criado por" and show it again.
    await page.getByRole('button', { name: 'Colunas', exact: true }).click()
    await page.getByTestId('column-toggle-owner').click()
    await page.keyboard.press('Escape')
    await expect
      .soft(page.getByRole('columnheader', { name: 'Criado por' }))
      .toHaveCount(0)
    await page.getByRole('button', { name: 'Colunas', exact: true }).click()
    await page.getByTestId('column-toggle-owner').click()
    await page.keyboard.press('Escape')
    await expect
      .soft(page.getByRole('columnheader', { name: 'Criado por' }))
      .toBeVisible()

    // "Limpar" drops the filters; a filter with no result shows the empty state.
    await openFilters(page, page.getByTestId('filter-input-name'))
    await page
      .getByTestId('filter-sidebar')
      .getByTestId('filter-clear-btn')
      .click()
    // Only the `name` parameter (the sorting `order-name` stays and matched /name=/).
    await expect.soft(page).not.toHaveURL(/[?&]name=/)
    await openList(page, `?name=${encodeURIComponent('zz-nada-' + Date.now())}`)
    await expect
      .soft(page.getByRole('cell', { name: 'Nenhum registro encontrado' }))
      .toBeVisible()
    // Close the filters bar.
    await openFilters(page, page.getByTestId('filter-close-btn'))
    await page.getByTestId('filter-close-btn').click()
    await expect.soft(page.getByTestId('filter-input-name')).toHaveCount(0)
  } finally {
    await dropTable(api, a.slug)
    await dropTable(api, b.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-017
test('TBL-05a pagination: next, previous, last and first page in the URL', async ({
  page,
  errors,
}) => {
  await openList(page, '?perPage=10')
  await expect(page.getByTestId('pagination')).toBeVisible()
  const next = page.getByRole('button', { name: 'Próxima página' })
  test.skip(
    !(await next.isEnabled()),
    'ate 10 tabelas na instalacao: nao ha segunda pagina',
  )
  await next.click()
  await expect.soft(page).toHaveURL(/page=2/)
  await page.getByTestId('pagination-prev-btn').click()
  await expect.soft(page).not.toHaveURL(/page=2/)
  await page.getByRole('button', { name: 'Última página', exact: true }).click()
  await expect.soft(page).toHaveURL(/page=\d+/)
  await page.getByTestId('pagination-first-btn').click()
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-05a pagination: per page in the URL', async ({ page, errors }) => {
  await openList(page, '?perPage=10')
  await expect(page.getByTestId('pagination')).toBeVisible()
  await page.getByTestId('pagination-per-page-select').click()
  await page.getByRole('option', { name: '20' }).click()
  await expect.soft(page).toHaveURL(/perPage=20/)
  await expect.soft(page).not.toHaveURL(/page=2/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-029 F-TBL-030 F-TBL-031 F-TBL-032 F-TBL-033
test('TBL-05b copy link and Ações menu: Visualizar, Editar, Compartilhar (URL with /w/<workspace>)', async ({
  page,
  context,
  errors,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const api = await master()
  const t = await scratchTable(api, 'E2E Copiar')
  try {
    await openList(page, `?name=${encodeURIComponent(t.name)}`)
    const row = page
      .getByTestId('tables-table')
      .getByRole('row')
      .filter({ hasText: t.name })
    await expect(row).toBeVisible()
    // Copy link (sr-only): does not open the row.
    await row.getByRole('button', { name: 'Copiar link' }).click()
    await expectToast(page, 'info', 'Link da tabela copiado')
    await expect(page).toHaveURL(/\/tables\?/)
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect.soft(copied).toContain(`/w/${WS_A}/tables/${t.slug}`)

    // "Ações" menu -> Compartilhar.
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await row.getByRole('button', { name: 'Ações' }).click()
    await page.getByRole('menuitem', { name: 'Compartilhar' }).click()
    await expect
      .soft(toast(page, 'info', 'Link da tabela copiado').first())
      .toBeVisible()
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toContain(`/w/${WS_A}/tables/${t.slug}`)

    // Editar -> detail.
    await row.getByRole('button', { name: 'Ações' }).click()
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/detail`))
    await page.goBack()
    // Visualizar -> table.
    await expect(row).toBeVisible({ timeout: 20_000 })
    await row.getByRole('button', { name: 'Ações' }).click()
    await page.getByRole('menuitem', { name: 'Visualizar' }).click()
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`))
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-014
test('TBL-05c CSV "Exportar" downloads tabelas.csv (privileged) and disappears for registered', async ({
  page,
  browser,
  errors,
}) => {
  await openList(page)
  await page.getByTestId('tables-csv-btn').click()
  await expect(page.getByTestId('tables-csv-content')).toBeVisible()
  await expect.soft(page.getByTestId('tables-csv-import')).toHaveCount(0)
  const res = waitApi(page, 'GET', /\/tables\/exports\/csv$/)
  const dl = page.waitForEvent('download')
  await page.getByTestId('tables-csv-export').click()
  expect.soft((await res).status()).toBeLessThan(300)
  const file = await dl
  expect.soft(file.suggestedFilename()).toMatch(/tabelas.*\.csv$/)

  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const p2 = await ctx.newPage()
  try {
    await p2.goto('/tables')
    await waitHydrated(p2)
    await expect(p2.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
    await expect.soft(p2.getByTestId('tables-csv-btn')).toHaveCount(0)
    await expect
      .soft(p2.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }))
      .toHaveCount(0)
    await expect
      .soft(p2.getByRole('checkbox', { name: 'Selecionar todas' }))
      .toHaveCount(0)
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CHAT-001 F-TBL-015 F-TBL-016
test('TBL-05d AI assistant off: no "Assistente" button nor panel on the list', async ({
  page,
  errors,
}) => {
  const pub = typed<{ AI_ASSISTANT_ENABLED?: boolean }>(
    await (
      await page.request.get('http://localhost:3000/setting/public')
    ).json(),
  )
  await openList(page)
  const on = pub.AI_ASSISTANT_ENABLED === true
  // The button only exists with the assistant on.
  await expect
    .soft(page.getByRole('button', { name: 'Assistente', exact: true }))
    .toHaveCount(Number(on))
  expect.soft(errors.unexpected()).toEqual([])
  test.skip(on, 'assistente ligado: o painel do chat pode estar montado')
  await expect.soft(page.getByTestId('chat-sidebar')).toHaveCount(0)
})

// covers: F-TBL-003 F-TBL-021
test('TBL-05e loading shows the grid skeleton and a loader error lands on a handled screen', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 500, url: /\/tables\/paginated/ })
  await page.goto('/profile')
  await waitHydrated(page)
  // Slow response: the pendingComponent (DataTableSkeleton) shows with the headers.
  // Same matcher in `route` and `unroute`: `unroute` compares functions by identity, so a
  // fresh arrow left the route active.
  const tablesPaginated = (u: URL): boolean =>
    u.pathname === '/tables/paginated'
  await page.route(tablesPaginated, async (r) => {
    await new Promise((res) => setTimeout(res, 4000))
    await r.fallback()
  })
  await openFromSidebar(page, 'Tabelas')
  await expect
    .soft(page.getByText('Link (slug)').first())
    .toBeVisible({ timeout: 3500 })
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  await page.unroute(tablesPaginated)

  // Error: 500 in the loader -> error screen (_private boundary), never a blank screen.
  await page.route(
    (u) => u.pathname === '/tables/paginated',
    (r) =>
      r.fulfill({
        status: 500,
        json: {
          message: 'Erro forçado pelo teste',
          status: 500,
          code: 'E2E_FORCED',
        },
      }),
  )
  // The SSR loader fetches straight from the API (outside the browser): the error is measured on client navigation.
  await page.goto('/profile')
  await waitHydrated(page)
  await openFromSidebar(page, 'Tabelas')
  await expect
    .soft(page.getByText(/Algo deu errado|Houve um problema|Erro/).first())
    .toBeVisible({ timeout: 20_000 })
  const body = await page.locator('body').innerText()
  expect
    .soft(body.trim().length, 'tela branca no erro do loader')
    .toBeGreaterThan(10)
  errors.allow({ kind: 'error-screen' })
  errors.allow({ kind: 'toast-error' })
  errors.allow({
    kind: 'console',
    text: /500|Erro forçado|Error in route match/,
  })
  expect.soft(errors.unexpected()).toEqual([])
})
