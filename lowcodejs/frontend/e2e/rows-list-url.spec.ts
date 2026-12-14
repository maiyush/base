import { statePath } from './support/actors'
import { listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import { pickOption } from './support/base-ui'
import { defined } from './support/narrow'
import {
  ALL_FIELDS_SLUG,
  PAGINATED,
  allowGlobalDups,
  allowRowNoise,
  countList,
  createRow,
  drop,
  firstText,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-12 (docs/USER-FLOWS.md 2.14) — pagination, filters and sorting in the list URL
 * (`R/tables/$slug/index.tsx`, `lib/list-search.ts`, `components/common/pagination.tsx`,
 * `components/common/list-shell/filters/*`). `e2e-todos-campos` read only (30+ records, perPage 10).
 * The filters use the fields with `showInFilter` in the seed (nome, criado em).
 */
test.use({ storageState: statePath('master') })

test('ROW-12 pagination, filter and sorting stay in the URL; F5, Back and the link reproduce the result', async ({
  page,
  browser,
  errors,
  a11y,
}) => {
  allowGlobalDups(errors)
  const count = countList(page)
  // "Registro" disabled while the list loads.
  await page.route(
    (u) => PAGINATED.test(u.pathname),
    async (route) => {
      await new Promise((r) => setTimeout(r, 1_500))
      await route.continue()
    },
  )
  await page.goto(`/tables/${ALL_FIELDS_SLUG}`)
  await waitHydrated(page)
  await expect
    .soft(
      page.getByRole('link', { name: 'Registro', exact: true }),
      '"Registro" desabilitado enquanto carrega',
    )
    .toBeDisabled()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  // The list on screen came from that GET; a duplicate fires in the same render.
  expect.soft(count(), 'exatamente uma GET paginated ao abrir').toBe(1)
  await a11y('row-list')

  let before = count()
  await page.getByRole('button', { name: 'Próxima página' }).click()
  await expect(page).toHaveURL(/page=2/)
  await expect(page.getByTestId('pagination-page-status')).toContainText(
    /Página\s*2(?!\d)/,
  )
  expect.soft(count() - before, 'uma GET por mudanca de pagina').toBe(1)
  await page.getByRole('button', { name: 'Última página', exact: true }).click()
  await expect(page).toHaveURL(/page=[3-9]/)
  await pickOption(page, page.getByTestId('pagination-per-page-select'), '20')
  await expect(page).toHaveURL(/perPage=20/)
  await expect.soft(page, 'page=1 sai da URL').not.toHaveURL(/[?&]page=1(&|$)/)

  // Filter by name.
  await page
    .getByRole('button', { name: /^Filtros/ })
    .first()
    .click()
  await page.getByTestId('filter-input-nome').fill('Registro1')
  before = count()
  await page.getByTestId('filter-submit-btn').first().click()
  await expect(page).toHaveURL(/nome=Registro1/)
  await expect(
    page.getByTestId('table-list-view').locator('tbody tr').first(),
  ).toContainText('Registro1')
  expect.soft(count() - before, 'uma GET por filtro').toBe(1)

  // Sort by the text column → Descending.
  const header = page.getByTestId('column-header-order-texto').first()
  await header.getByRole('button').last().click()
  await page.getByTestId('sort-desc-btn').click()
  await expect(page).toHaveURL(/order-texto=desc/)
  await expect.soft(firstText(page)).toHaveText('Registro19')
  const url = page.url()
  const top = await firstText(page).innerText()

  // F5 reproduz.
  await page.reload()
  await waitHydrated(page)
  await expect(page).toHaveURL(url)
  await expect.soft(firstText(page)).toHaveText(top)
  // Back returns to the previous state (no sorting).
  await page.goBack()
  await expect.soft(page).not.toHaveURL(/order-texto=desc/)
  await page.goForward()
  await expect.soft(page).toHaveURL(/order-texto=desc/)
  // The same link in another signed-in context.
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const other = await ctx.newPage()
  try {
    await other.goto(url)
    await waitHydrated(other)
    await expect
      .soft(firstText(other), 'link reproduz o resultado')
      .toHaveText(top, { timeout: 30_000 })
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-12a ?search= in the list URL filters or stays in the URL', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  await page.goto(`/tables/${ALL_FIELDS_SLUG}?search=Registro07`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(page, '?search= e removido desta rota ($slug/index.tsx:41-49)')
    .toHaveURL(/search=Registro07/)
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-12b filter pasted in the URL (?inteiro=6) is applied', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  await page.goto(`/tables/${ALL_FIELDS_SLUG}?inteiro=6`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(page, 'filtro numerico colado descartado (list-search.ts:164-167)')
    .toHaveURL(/inteiro=6/)
  const rows = page.getByTestId('table-list-view').locator('tbody tr')
  await expect.soft(rows.filter({ hasText: 'Registro02' })).toHaveCount(1)
  // The text field filter (INTEGER is TEXT_SHORT) is "contains", on screen and in the API:
  // `inteiro=6` brings 6, 36, 60, 63, 66, 69. The rows must be the ones the API returns.
  const api = await master()
  const expected = (
    await listRows(api, ALL_FIELDS_SLUG, { inteiro: '6' })
  ).data.map((r) => String(r.texto))
  const texts = await rows.evaluateAll((trs) =>
    trs.map((tr) => tr.textContent ?? ''),
  )
  expect.soft(texts.length, 'lista vazia').toBeGreaterThan(0)
  expect
    .soft(
      texts.filter((t) => !expected.some((e) => t.includes(e))),
      'linhas fora do filtro inteiro=6',
    )
    .toEqual([])
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-12c field with a reserved slug (page/search/trashed) filters through the URL', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Reservado', [
    { name: 'Search', type: 'TEXT_SHORT', showInFilter: true },
  ])
  try {
    const field = t.fields.find((f) => f.name === 'Search')
    await createRow(api, t.slug, {
      nome: 'Alfa',
      [defined(field).slug]: 'achar',
    })
    await createRow(api, t.slug, {
      nome: 'Beta',
      [defined(field).slug]: 'outro',
    })
    await openTable(page, t.slug, `?${defined(field).slug}=achar`)
    await expect(page.getByTestId('table-list-view')).toBeVisible()
    const rows = page.getByTestId('table-list-view').locator('tbody tr')
    await expect
      .soft(rows, `campo com slug "${defined(field).slug}" nunca filtra`)
      .toHaveCount(1)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-12d sorting goes back to page 1', async ({ page, errors }) => {
  allowRowNoise(errors)
  await page.goto(`/tables/${ALL_FIELDS_SLUG}?page=2`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  await page
    .getByTestId('column-header-order-texto')
    .first()
    .getByRole('button')
    .last()
    .click()
  await page.getByTestId('sort-asc-btn').click()
  await expect(page).toHaveURL(/order-texto=asc/)
  await expect
    .soft(page, 'ordenar mantem a pagina 2 (comportamento a registrar)')
    .not.toHaveURL(/page=2/)
  expect.soft(errors.unexpected()).toEqual([])
})
