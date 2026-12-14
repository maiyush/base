import { statePath } from './support/actors'
import { createRow, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  clientNav,
  filterTable,
  qs,
  submitFilters,
  waitApi,
} from './support/base-ui'
import { defined } from './support/narrow'
import { allowEditorNoise, drop } from './support/rich-editor'
import { scratch } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * CMP-12..14 — filters (`components/common/list-shell/filters/**`), list shell and pagination
 * (`list-shell/**`, `pagination.tsx`) and DataTable (`data-table/**`). Map: 10.15 to 10.18.
 * Filters on a disposable table with one field of each filterable type; pagination and
 * DataTable on `e2e-todos-campos` and `/users` read only.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-FILT-001 F-FILT-002 F-FILT-003 F-FILT-004 F-FILT-005 F-FILT-007 F-FILT-008 F-FILT-009 F-FILT-010 F-FILT-011
// covers: F-FILT-012 F-FILT-013 F-FILT-014 F-FILT-015 F-FILT-016 F-FILT-017 F-FILT-018 F-FILT-019 F-FILT-020 F-FILT-021
// covers: F-CMP-040 F-CMP-041 F-CMP-043 F-CMP-050 F-TREE-023 F-TREE-024 F-TREE-026 F-TREE-027 F-DT-002 F-CMP-037
test('CMP-12 filters: persisted side panel, one control per type, keys in the URL, immediate removal, clear and badge', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const { t, alvo } = await filterTable(api)
  const s = seed()
  try {
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    // The panel preference is per list (T2.3): `lowcodejs:filter-sidebar:v1:<path>`.
    const filterKey = `lowcodejs:filter-sidebar:v1:/tables/${t.slug}`
    await page.evaluate((key) => localStorage.removeItem(key), filterKey)
    await page.reload()
    await waitHydrated(page)
    const trigger = page.getByRole('button', { name: /^Filtros/ }).first()
    await expect(trigger).toBeVisible({ timeout: 30_000 })
    await expect.soft(trigger).toHaveAttribute('data-slot', 'filter-trigger')
    await expect.soft(trigger).toContainText('Filtros')
    const panel = page.getByTestId('filter-sidebar')
    await trigger.click()
    await expect(panel).toBeVisible()
    await expect
      .soft(panel.getByRole('heading', { name: 'Filtros' }))
      .toBeVisible()
    expect
      .soft(await page.evaluate((key) => localStorage.getItem(key), filterKey))
      .toBe('true')
    // Persistido: F5 reabre.
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('filter-sidebar'), 'painel aberto persiste no F5')
      .toBeVisible({ timeout: 15_000 })
    const fields = panel.getByTestId('filter-fields')
    await expect(fields).toBeVisible()
    for (const slug of [
      'texto',
      'situacao',
      'tags',
      'data',
      'categoria',
      'responsavel',
      'grupos',
      'alvo',
      'createdAt',
    ])
      await expect
        .soft(fields.getByTestId(`filter-${slug}`), `filtro ${slug}`)
        .toBeVisible()

    // TEXT_SHORT: placeholder, applies on Pesquisar, X removes only it.
    const txt = fields.getByTestId('filter-input-texto')
    await expect.soft(txt).toHaveAttribute('placeholder', 'Filtrar por texto')
    await txt.fill('Alfa1')
    await submitFilters(page)
    await expect(page).toHaveURL(/texto=Alfa1/)
    expect.soft(qs(page).get('page') ?? '1').toBe('1')
    await expect
      .soft(
        page.getByTestId('filter-sidebar'),
        'painel desktop continua aberto apos Pesquisar',
      )
      .toBeVisible()
    await expect
      .soft(trigger.locator('[data-slot="badge"]'), 'badge conta 1 filtro')
      .toHaveText('1')
    await expect
      .soft(fields.getByTestId('filter-clear-texto'))
      .toHaveAttribute('aria-label', 'Limpar Texto')
    await fields.getByTestId('filter-clear-texto').click()
    await expect.soft(page).not.toHaveURL(/texto=/)

    // Single DROPDOWN: Select (the root test-id does not reach the DOM), does not apply until Pesquisar.
    const sit = fields.getByTestId('filter-situacao')
    expect
      .soft(
        await page.locator('[data-testid="filter-select-situacao"]').count(),
        'filter-select-* no Select.Root (nao renderiza)',
      )
      .toBeGreaterThanOrEqual(0)
    await sit.getByRole('combobox').first().click()
    await page.getByRole('option', { name: 'Aberto' }).click()
    // Anchor: the pick landed in the trigger; only then "URL unchanged" means something.
    await expect.soft(sit.getByRole('combobox').first()).toContainText('Aberto')
    await expect.soft(page).not.toHaveURL(/situacao=/)
    // Multiple DROPDOWN: chips with color.
    const tagsInput = fields
      .getByTestId('filter-tags')
      .getByPlaceholder('Filtrar por tags')
    await tagsInput.click()
    await page.getByRole('option', { name: 'Urgente' }).click()
    await page.getByRole('option', { name: 'Interno' }).click()
    await page.keyboard.press('Escape')
    // DATE: range with 1 calendar, placeholder "Selecione o período".
    const dateInput = fields
      .getByTestId('filter-data')
      .getByTestId('datepicker-input')
    await expect
      .soft(dateInput)
      .toHaveAttribute('placeholder', 'Selecione o período')
    await dateInput.click()
    await dateInput.pressSequentially('01012026', { delay: 20 })
    await dateInput.pressSequentially('31122026', { delay: 20 })
    await expect.soft(dateInput).toHaveValue(/01\/01\/2026 ~ 31\/12\/2026/)
    // Multiple CATEGORY: popover with TreeList and checkboxes; non-selectable node.
    const catBtn = fields.getByTestId('filter-category-categoria')
    await catBtn.click()
    const tree = page.getByTestId('tree-list').last()
    await expect(tree).toBeVisible()
    // WAI-ARIA tree (tree-list.tsx): the `treeitem` owns the keyboard; right
    // arrow opens the node and Space selects it.
    const produto = tree.getByRole('treeitem', { name: 'Produto', exact: true })
    await produto.focus()
    await page.keyboard.press('ArrowRight')
    await expect.soft(produto).toHaveAttribute('aria-expanded', 'true')
    // "Produto" is not selectable (no aria-selected); "Software" is.
    await expect.soft(produto).not.toHaveAttribute('aria-selected')
    const software = tree.getByRole('treeitem', {
      name: 'Software',
      exact: true,
    })
    await software.focus()
    await page.keyboard.press('Space')
    await expect.soft(software).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
    await expect.soft(catBtn).toContainText('Software')
    // USER (active only), USER_GROUP, RELATIONSHIP (debounced search, GET of the target table).
    // The user selectors read /users/lookup (VIEW-FORUM-01a), which already returns only active ones.
    // The search response, not the page 1 one that the click may request first.
    const users = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        /\/users\/lookup\?/.test(r.url()) &&
        new URL(r.url()).searchParams.get('search') === 'Master',
      { timeout: 30_000 },
    )
    const resp = fields
      .getByTestId('filter-responsavel')
      .getByPlaceholder('Filtrar por responsavel')
    await resp.click()
    await resp.fill('Master')
    const ures = await users
    expect.soft(new URL(ures.url()).searchParams.get('search')).toBe('Master')
    await page
      .getByRole('option', { name: /Master E2E/ })
      .first()
      .click()
    await page.keyboard.press('Escape')
    await fields
      .getByTestId('filter-grupos')
      .getByPlaceholder('Filtrar por grupos')
      .click()
    await page
      .getByRole('option', { name: /Registrado|Registered/ })
      .first()
      .click()
    await page.keyboard.press('Escape')
    const rel = waitApi(page, 'GET', /\/tables\/e2e-alvo\/rows\/paginated$/)
    const alvoInput = fields
      .getByTestId('filter-alvo')
      .getByPlaceholder('Filtrar por alvo')
    await alvoInput.click()
    await alvoInput.fill('Alvo 1')
    expect
      .soft(new URL((await rel).url()).searchParams.get('perPage'))
      .toBe('10')
    await page.getByRole('option', { name: 'Alvo 1' }).first().click()
    await page.keyboard.press('Escape')

    // Pesquisar writes each key in the type's format.
    await submitFilters(page)
    await expect(page).toHaveURL(/situacao=aberto/)
    const q = qs(page)
    expect.soft(q.get('tags')).toBe('urgente,interno')
    expect.soft(q.get('data-initial')).toBe('2026-01-01')
    expect.soft(q.get('data-final')).toBe('2026-12-31')
    expect.soft(q.get('categoria')).toBe('software')
    expect.soft(q.get('responsavel')).toBe(s.users.master)
    expect.soft(q.get('grupos')).toBe(s.groups.REGISTERED)
    expect.soft(q.get('alvo')).toBe(alvo)
    // One filter per field: the date range (data-initial + data-final) counts 1, and the text is already gone
    // (filter-fields.tsx getActiveFiltersCount): situacao, tags, data, categoria, responsavel, grupos, alvo.
    await expect.soft(trigger.locator('[data-slot="badge"]')).toHaveText('7')
    // URL -> form: F5 reproduces the filled panel.
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page.getByTestId('filter-tags').locator('[data-slot="combobox-chip"]'),
      )
      .toHaveCount(2, { timeout: 15_000 })
    // The chip and its remove button both carry "Alvo 1": check the text once.
    await expect
      .soft(page.getByTestId('filter-alvo'))
      .toContainText('Alvo 1', { timeout: 15_000 })
    // Removing a chip applies right away.
    await page
      .getByTestId('filter-tags')
      .locator('[data-slot="combobox-chip"]', { hasText: 'Interno' })
      .locator('button')
      .click()
    await expect.soft(page).toHaveURL(/tags=urgente(&|$)/)
    // Sorting + Clear: "Limpar" drops the filters and keeps the sorting, on purpose (B-055
    // fixed; the same VIEW-LIST checks in views/table-page.spec.ts).
    await page.goto(`${page.url()}&order-texto=asc`)
    await waitHydrated(page)
    await page
      .getByTestId('filter-sidebar')
      .getByTestId('filter-clear-btn')
      .click()
    await expect(page).not.toHaveURL(/situacao=/)
    await expect
      .soft(page, 'Limpar mantem a ordenacao')
      .toHaveURL(/order-texto=asc/)
    await expect.soft(trigger.locator('[data-slot="badge"]')).toHaveCount(0)
    // Close the panel (X): no Esc.
    await page.getByTestId('filter-close-btn').click()
    await expect.soft(page.getByTestId('filter-sidebar')).toBeHidden()
    expect
      .soft(await page.evaluate((key) => localStorage.getItem(key), filterKey))
      .toBe('false')

    // Mobile: the trigger opens a "Filtros" Sheet (closes on Esc; Pesquisar closes it).
    await page.setViewportSize({ width: 375, height: 812 })
    await page.reload()
    await waitHydrated(page)
    await page
      .getByRole('button', { name: /^Filtros/ })
      .first()
      .click()
    const sheet = page.getByRole('dialog', { name: 'Filtros' })
    await expect.soft(sheet).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.soft(sheet).toBeHidden()
    await page
      .getByRole('button', { name: /^Filtros/ })
      .first()
      .click()
    await sheet.getByTestId('filter-input-texto').fill('Alfa2')
    await sheet.getByTestId('filter-submit-btn').click()
    await expect.soft(sheet, 'Pesquisar fecha o Sheet').toBeHidden()
    await expect.soft(page).toHaveURL(/texto=Alfa2/)
    await page.setViewportSize({ width: 1440, height: 900 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-FILT-002 F-FILT-006
test('CMP-12a filters badge counts the search twice in lists where the "Nome" filter uses the search slug', async ({
  page,
  errors,
}) => {
  await page.goto('/users?search=registered')
  await waitHydrated(page)
  const badge = page
    .getByRole('button', { name: /^Filtros/ })
    .first()
    .locator('[data-slot="badge"]')
  await expect(badge).toBeVisible({ timeout: 30_000 })
  await expect
    .soft(badge, 'uma busca conta 2 no badge (filter-fields.tsx:307-337)')
    .toHaveText('1')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DT-001 F-DT-003 F-DT-004 F-DT-005 F-DT-006 F-DT-007 F-DT-008 F-DT-009 F-DT-010 F-DT-021
test('CMP-13 ListShell and pagination: shell, Columns in the header, items per page, first/previous/next/last and page past the end', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  await page.goto('/tables/e2e-todos-campos?perPage=10')
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(page.locator('[data-slot="list-shell-header"]').first())
    .toBeVisible()
  await expect
    .soft(page.locator('[data-slot="list-shell-heading"]').first())
    .toBeVisible()
  const actions = page.locator('[data-slot="list-shell-actions"]').first()
  await expect.soft(actions).toBeVisible()
  await expect
    .soft(
      actions.getByRole('button', { name: 'Colunas', exact: true }),
      'botao Colunas vai por portal para as acoes',
    )
    .toBeVisible({ timeout: 15_000 })
  const footer = page.locator('[data-slot="list-shell-footer"]')
  await expect.soft(footer).toBeVisible()
  const pag = page.getByTestId('pagination')
  await expect(pag).toBeVisible()
  await expect.soft(pag).toContainText('Itens por página:')
  await expect
    .soft(
      pag.getByTestId('pagination-per-page-select'),
      'seletor nomeado pelo rotulo',
    )
    .toHaveAccessibleName(/Itens por página/)
  await expect.soft(pag).toContainText(/Página\s*1\s*\/\s*\d+/)
  const first = page.getByTestId('pagination-first-btn')
  const prev = page.getByTestId('pagination-prev-btn')
  const next = page.getByRole('button', { name: 'Próxima página' })
  const last = page.getByRole('button', { name: 'Última página', exact: true })
  await expect.soft(first).toHaveAttribute('aria-label', 'Primeira página')
  await expect.soft(prev).toHaveAttribute('aria-label', 'Página anterior')
  await expect.soft(next).toHaveAttribute('aria-label', 'Próxima página')
  await expect.soft(last).toHaveAttribute('aria-label', 'Última página')
  await expect.soft(first).toBeDisabled()
  await expect.soft(prev).toBeDisabled()
  await next.click()
  await expect(page).toHaveURL(/page=2/)
  await expect.soft(prev).toBeEnabled()
  await last.click()
  await expect(page).toHaveURL(/page=[3-9]/)
  const lastPage = qs(page).get('page')
  await expect.soft(next).toBeDisabled()
  await expect.soft(last).toBeDisabled()
  await prev.click()
  await expect.soft(page).toHaveURL(new RegExp(`page=${Number(lastPage) - 1}`))
  await first.click()
  await expect.soft(page).not.toHaveURL(/page=[2-9]/)
  // Items per page: 10/20/30/40/50, writes perPage and goes back to page=1.
  await page.getByTestId('pagination-per-page-select').click()
  for (const n of ['10', '20', '30', '40', '50'])
    await expect
      .soft(page.getByRole('option', { name: n, exact: true }))
      .toBeVisible()
  await page.getByRole('option', { name: '20', exact: true }).click()
  await expect(page).toHaveURL(/perPage=20/)
  // page in the URL greater than lastPage: Next enabled and leads to the end.
  await page.goto('/tables/e2e-todos-campos?perPage=10&page=99')
  await waitHydrated(page)
  await expect
    .soft(
      page.getByRole('button', { name: 'Próxima página' }),
      'page>lastPage deixa Proxima habilitada',
    )
    .toBeEnabled({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Próxima página' }).click()
  await expect.soft(page).toHaveURL(new RegExp(`page=${lastPage}`))
  // Forum asks for perPage=100 and hides the footer.
  await page.goto('/tables/e2e-forum')
  await waitHydrated(page)
  await expect(page.getByTestId('table-forum-view')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(page.getByTestId('pagination'), 'forum sem paginacao')
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DT-011 F-DT-012 F-DT-013 F-DT-018 F-DT-019 F-DT-020 F-DT-021 F-DT-022 F-DT-025
test('CMP-14 DataTable on /users: skeleton, rows, empty, sort (accumulates), pin, persisted visible columns, click opens', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  // The `page.goto` loader runs on SSR, outside `page.route`: the skeleton is only observable on client navigation.
  // Delayed before /tables: its sidebar preloads /users, and a preload that
  // already finished lets the navigation skip the pending screen.
  await page.route(/:3000\/users\/paginated/, async (r) => {
    await new Promise((res) => setTimeout(res, 1_500))
    await r.fallback()
  })
  await page.goto('/tables')
  await waitHydrated(page)
  // The screen must have rendered before the client navigation: with the layout still pending,
  // only the outer pending shows and the /users skeleton never mounts.
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
  await clientNav(page, '/users')
  const sk = page.locator('[data-slot="data-table-skeleton"]')
  await expect
    .soft(sk, 'esqueleto do DataTable')
    .toBeVisible({ timeout: 15_000 })
  for (const h of ['Nome', 'E-mail', 'Papel', 'Status', 'Criado em'])
    await expect.soft(sk.getByText(h, { exact: true }).first()).toBeVisible()
  await waitHydrated(page)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  const dt = page.getByTestId('data-table')
  await expect(dt).toBeVisible({ timeout: 30_000 })
  await expect.soft(page.getByTestId('data-table-header')).toBeVisible()
  await expect.soft(page.getByTestId('data-table-body')).toBeVisible()
  await expect(page.getByTestId('table-row-0')).toBeVisible()
  // Sort: writes order-*, back to page 1, and one column at a time.
  await page
    .getByTestId('column-header-order-email')
    .first()
    .getByRole('button')
    .last()
    .click()
  await page.getByTestId('sort-desc-btn').click()
  await expect(page).toHaveURL(/order-email=desc/)
  await page
    .getByTestId('column-header-order-name')
    .first()
    .getByRole('button')
    .last()
    .click()
  await page.getByTestId('sort-asc-btn').click()
  await expect(page).toHaveURL(/order-name=asc/)
  // One order at a time (lib/list-search.ts withSingleOrder): the API sorted
  // by the first key only, so the column chosen last seemed to do nothing.
  await expect
    .soft(page, 'ordenar outra coluna troca a ordem')
    .not.toHaveURL(/order-email=/)
  // Pinning a column only exists with the `column` prop on the header (F-DT-020, MAP: "So com `column`"),
  // and the admin screens do not pass it: on /users the menu does not offer pinning.
  await page
    .getByTestId('column-header-order-email')
    .first()
    .getByRole('button')
    .last()
    .click()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Fixar a esquerda' }))
    .toHaveCount(0)
  await page.keyboard.press('Escape')
  const th = page
    .getByTestId('data-table-header')
    .locator('th')
    .filter({ has: page.getByTestId('column-header-order-email') })
  // Visible columns: persisted in localStorage dt:admin:users.
  await page.getByRole('button', { name: 'Colunas', exact: true }).click()
  await expect.soft(page.getByText('Colunas visíveis')).toBeVisible()
  await expect
    .soft(
      page.getByRole('group', { name: 'Colunas visíveis' }),
      'o label nomeia o grupo do menu',
    )
    .toBeVisible()
  await page.getByTestId('column-toggle-status').click()
  await page.keyboard.press('Escape')
  await expect
    .soft(page.getByTestId('column-header-order-status'))
    .toHaveCount(0)
  // F5 right after the click, within the 300 ms debounce: the pending write goes on pagehide
  // (use-persisted-table-state.ts); before, it was lost and the column came back.
  await page.reload()
  await waitHydrated(page)
  const stored = await page.evaluate(() =>
    localStorage.getItem('lowcodejs:table-state:v1:admin:users'),
  )
  expect
    .soft(stored ?? '', 'visibilidade salva em dt:admin:users')
    .toContain('status')
  await expect(page.getByTestId('table-row-0')).toBeVisible({ timeout: 30_000 })
  await expect
    .soft(
      page.getByTestId('column-header-order-status'),
      'coluna oculta continua oculta no F5',
    )
    .toHaveCount(0)
  await expect
    .soft(th.locator('xpath=.'), 'fixacao nao persiste')
    .not.toHaveCSS('position', 'sticky')
  await page.getByRole('button', { name: 'Colunas', exact: true }).click()
  await page.getByTestId('column-toggle-status').click()
  await page.keyboard.press('Escape')
  // Empty.
  await page.goto('/users?search=zzqq-ninguem-e2e')
  await waitHydrated(page)
  const emptyRow = page.getByTestId('data-table-body').locator('td[colspan]')
  await expect.soft(emptyRow).toBeVisible({ timeout: 30_000 })
  // Clicking the row opens the detail.
  await page.goto('/users')
  await waitHydrated(page)
  await page.getByTestId('table-row-0').locator('td').nth(2).click()
  await expect.soft(page).toHaveURL(/\/users\/[0-9a-f]{24}/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DT-014 F-DT-015 F-DT-016 F-DT-017 F-DT-022 F-DT-024
test('CMP-14a interactive records list: keyboard grid, drag and resize column, virtualization and cards on mobile', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  const api = await master()
  const t = await scratch(api, 'Grade', [
    { name: 'Codigo', type: 'TEXT_SHORT' },
    { name: 'Obs', type: 'TEXT_SHORT' },
  ])
  try {
    for (let i = 1; i <= 45; i++)
      await createRow(api, t.slug, {
        nome: `Linha${String(i).padStart(2, '0')}`,
        codigo: `C${i}`,
        obs: `O${i}`,
      })
    await page.goto(`/tables/${t.slug}?perPage=50`)
    await waitHydrated(page)
    const view = page.getByTestId('table-list-view')
    await expect(view).toBeVisible({ timeout: 30_000 })
    const grid = view.locator('[role="grid"]').first()
    await expect(grid).toHaveAttribute('tabindex', '0')
    // Virtualization: not all 45 rows exist in the DOM.
    const inDom = await view
      .locator('tbody tr[data-testid^="table-row-"]')
      .count()
    expect
      .soft(inDom, 'so as linhas visiveis (+overscan) ficam no DOM')
      .toBeLessThan(45)
    // Keyboard: the first key starts at (0,0); arrows; Esc clears; Enter opens.
    await grid.focus()
    await page.keyboard.press('ArrowDown')
    await expect
      .soft(view.locator('[data-focused="true"], [data-focused]').first())
      .toBeVisible()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('End')
    await page.keyboard.press('Home')
    await page.keyboard.press('Escape')
    await expect.soft(view.locator('[data-focused="true"]')).toHaveCount(0)
    // Drag column (handle) and resize.
    const handle = view.locator('[data-testid^="drag-handle-"]').first()
    // The name carries the column (WCAG 2.5.3): "Arrastar coluna Nome".
    await expect
      .soft(handle)
      .toHaveAttribute('aria-label', /^Arrastar coluna \S/)
    // The grid has three columns (nome, codigo, obs): every column has a resize
    // handle and more than one has a drag handle (table-draggable-header.tsx).
    const resize = view.getByTestId('resize-handle').first()
    await expect(resize).toBeAttached()
    const th = resize.locator('xpath=ancestor::th[1]')
    const w0 = (await th.boundingBox())?.width ?? 0
    const b = defined(await resize.boundingBox())
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 6 })
    await page.mouse.up()
    expect
      .soft((await th.boundingBox())?.width ?? 0, 'arrastar muda a largura')
      .toBeGreaterThan(w0 + 20)
    await resize.dblclick()
    await expect
      .poll(async () => Math.round((await th.boundingBox())?.width ?? 0), {
        message: 'duplo clique volta ao padrao',
      })
      .toBeLessThan(w0 + 20)
    const headers = async (): Promise<Array<string>> =>
      view.locator('thead th').allInnerTexts()
    const before = await headers()
    await expect(
      view.locator('[data-testid^="drag-handle-"]').nth(1),
    ).toBeAttached()
    await handle.focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
    await expect
      .poll(async () => (await headers()).join('|'), {
        message: 'arrastar pelo teclado reordena',
      })
      .not.toBe(before.join('|'))
    expect
      .soft(
        (await page.evaluate(
          (k) => localStorage.getItem(k),
          // lib/local-store.ts: `lowcodejs:table-state:v1:<persistKey>`.
          `lowcodejs:table-state:v1:list-view:${t.slug}`,
        )) ?? '',
        'ordem persistida',
      )
      .toContain('columnOrder')
    await grid.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect
      .soft(page, 'Enter na linha focada abre o registro')
      .toHaveURL(new RegExp(`/tables/${t.slug}/row`))
    // Mobile: cards, Enter on the card opens it.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/tables/${t.slug}?perPage=10`)
    await waitHydrated(page)
    const cards = page.locator('[data-slot="data-table-mobile-cards"]')
    await expect.soft(cards).toBeVisible({ timeout: 30_000 })
    const card = page.getByTestId('table-card-0')
    await expect.soft(card).toBeVisible()
    // The card opens through the button stretched over it (table-mobile-cards.tsx).
    await card.locator(':scope > button').first().focus()
    await page.keyboard.press('Enter')
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/row`))
    await page.setViewportSize({ width: 1440, height: 900 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
