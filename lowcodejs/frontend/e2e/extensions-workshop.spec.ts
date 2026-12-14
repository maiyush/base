import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  exerciseDialogClose,
  expectToast,
  force500,
  openFromSidebar,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import {
  allowDupKeyWarning,
  card,
  expandTools,
  extension,
  extensions,
  openArea,
  pickTable,
  selectedTablesLabel,
  setOn,
  snapshotExtension,
  withExtension,
} from './support/extensions'
import { defined, typed } from './support/narrow'
import { allowRowNoise, drop, scratch } from './support/rows'
import { expect, test } from './support/test'

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * EXT-01 / EXT-02 (docs/USER-FLOWS.md 2.17) — `/extensions` workshop
 * (`src/routes/_private/extensions/-components/view.tsx`), scope sheet and the
 * `core:row-access` sheet. Every state/scope change is restored in the `finally`.
 */
test.use({ storageState: statePath('master') })

// covers: F-EXT-001 F-EXT-002 F-EXT-006 F-EXT-007 F-EXT-008 F-EXT-009 F-EXT-010 F-EXT-011 F-EXT-012
// covers: F-EXT-013 F-EXT-014 F-EXT-016 F-EXT-017 F-EXT-018 F-EXT-020 F-EXT-024 F-EXT-025 F-EXT-026
// covers: F-EXT-027 F-EXT-029 F-TOOL-003
test('EXT-01 workshop: count, search, filters, gallery/list and toggle without F5', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const all = await extensions(api)
  const gen = await extension(api, 'generate-test-data')
  const doc = await extension(api, 'doc-transcription')
  const restore = await snapshotExtension(api, 'generate-test-data')
  try {
    // Skeleton (pendingComponent) while the loader waits for `GET /extensions`.
    await page.goto('/profile')
    await waitHydrated(page)
    // Same matcher in `route` and `unroute`: `unroute` compares functions by identity, so a
    // fresh arrow left the route active.
    const isExtensions = (u: URL): boolean => u.pathname === '/extensions'
    await page.route(isExtensions, async (r) => {
      await new Promise((res) => setTimeout(res, 1500))
      await r.fallback()
    })
    const list = waitApi(page, 'GET', /^\/extensions$/)
    await openFromSidebar(page, 'Extensões')
    await expect
      .soft(page.getByRole('heading', { name: 'Extensões' }).first())
      .toBeVisible()
    await list
    await page.unroute(isExtensions)
    await expect(page.getByTestId('extensions-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page).toHaveTitle(/Extensões/)
    await a11y('extensions')

    const badge = page.getByTestId('extensions-count-badge')
    await expect(badge).toHaveText(`${all.length} de ${all.length}`)

    // Gallery (default) grouped by package, in alphabetical order.
    const pkgs = [...new Set(all.map((e) => e.pkg))].sort()
    const headings = await page
      .getByTestId('extensions-page')
      .locator('section > h2')
      .allInnerTexts()
    expect.soft(headings.map((h) => h.toLowerCase())).toEqual(pkgs)
    const genCard = card(page, gen)
    await expect.soft(genCard).toContainText(gen.name)
    await expect.soft(genCard).toContainText(`v${gen.version}`)
    // The technical id (pkg/id) left the card body.
    await expect
      .soft(genCard)
      .not.toContainText(`${gen.pkg}/${gen.extensionId}`)
    await expect.soft(genCard).toContainText('Ferramenta')

    // Local search (no request) + clear.
    const search = page.getByTestId('extensions-search-input')
    await expect
      .soft(search)
      .toHaveAttribute('placeholder', 'Buscar por nome, descrição ou pacote…')
    await search.fill('CLONE-TABLE')
    await expect.soft(badge).toHaveText(`1 de ${all.length}`)
    await search.fill('zzz-nada-e2e')
    await expect.soft(page.getByText('Nenhum resultado')).toBeVisible()
    await expect
      .soft(
        page.getByText(
          'Ajuste a busca ou os filtros para encontrar extensões.',
        ),
      )
      .toBeVisible()
    await page.getByRole('button', { name: 'Limpar busca' }).click()
    await expect(search).toHaveValue('')
    await expect.soft(badge).toHaveText(`${all.length} de ${all.length}`)

    // Type (multi) and Status (single).
    const count = (fn: (e: (typeof all)[number]) => boolean): number =>
      all.filter(fn).length
    await page.getByTestId('extensions-type-plugin').click()
    await expect
      .soft(badge)
      .toHaveText(`${count((e) => e.type === 'PLUGIN')} de ${all.length}`)
    await page.getByTestId('extensions-type-tool').click()
    await expect
      .soft(badge)
      .toHaveText(`${count((e) => e.type !== 'MODULE')} de ${all.length}`)
    await page.getByTestId('extensions-type-plugin').click()
    await page.getByTestId('extensions-type-tool').click()
    await page.getByTestId('extensions-type-module').click()
    await expect
      .soft(badge)
      .toHaveText(`${count((e) => e.type === 'MODULE')} de ${all.length}`)
    await page.getByTestId('extensions-type-module').click()
    await page.getByTestId('extensions-status-enabled').click()
    await expect
      .soft(badge)
      .toHaveText(`${count((e) => e.enabled)} de ${all.length}`)
    await page.getByTestId('extensions-status-disabled').click()
    await expect
      .soft(badge)
      .toHaveText(`${count((e) => !e.enabled)} de ${all.length}`)
    await page.getByTestId('extensions-status-all').click()
    await expect.soft(badge).toHaveText(`${all.length} de ${all.length}`)

    // Disabling the tool on the card: toast and it disappears from /tools and the sidebar without F5.
    await setOn(page, gen)
    const toggle = page.getByTestId(`extension-toggle-${gen._id}`)
    let res = waitApi(
      page,
      'PATCH',
      new RegExp(`/extensions/${gen._id}/toggle$`),
    )
    await toggle.click()
    expect((await res).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: 'Extensão desativada' }),
      )
      .toBeVisible()
    await expect.soft(toggle).toHaveAttribute('aria-checked', 'false')
    await expandTools(page)
    await expect
      .soft(
        page.getByTestId('app-sidebar').getByRole('link', { name: gen.name }),
        'ferramenta desligada some da sidebar',
      )
      .toHaveCount(0)
    await expect
      .soft(
        page.getByTestId('app-sidebar').getByRole('link', { name: doc.name }),
      )
      .toBeVisible()
    await openFromSidebar(page, 'Ferramentas')
    await expect(page.getByTestId('tools-page')).toBeVisible()
    await expect
      .soft(
        page.getByTestId('tool-card-generate-test-data'),
        'ferramenta desligada some de /tools sem F5',
      )
      .toHaveCount(0)

    // "Lista" view: columns, row and the row switch turning it back on.
    await page.goto('/extensions')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Exibição' }).click()
    await page.getByTestId('extensions-view-table').click()
    const table = page.getByTestId('extensions-table-view')
    await expect(table).toBeVisible()
    for (const col of [
      'Extensão',
      'Tipo',
      'Pacote',
      'Versão',
      'Autor',
      'Escopo',
      'Status',
      'Ações',
    ])
      await expect
        .soft(table.getByRole('columnheader', { name: col, exact: true }))
        .toBeVisible()
    const row = page.getByTestId(`extension-table-row-${gen._id}`)
    await expect.soft(row).toContainText(`v${gen.version}`)
    await expect.soft(row).toContainText(gen.pkg)
    await expect.soft(row).toContainText(gen.extensionId)
    res = waitApi(page, 'PATCH', new RegExp(`/extensions/${gen._id}/toggle$`))
    await page.getByTestId(`extension-table-toggle-${gen._id}`).click()
    expect((await res).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: 'Extensão ativada' }),
      )
      .toBeVisible()
    // The "Ferramentas" sidebar has the tool as a child again (without F5).
    await expandTools(page)
    await expect
      .soft(
        page.getByTestId('app-sidebar').getByRole('link', { name: gen.name }),
        'religada volta a sidebar sem F5',
      )
      .toHaveCount(1, { timeout: 15_000 })

    // configRoute "Configurar" (row) leads to the tool route.
    await page.getByTestId(`extension-table-config-route-${doc._id}`).click()
    await expect.soft(page).toHaveURL(/\/tools\/core\/doc-transcription/)

    // The display mode does not persist: F5 goes back to gallery.
    await page.goto('/extensions')
    await waitHydrated(page)
    await expect.soft(page.getByTestId('extensions-table-view')).toHaveCount(0)
    await page.getByTestId(`extension-config-route-${doc._id}`).click()
    await expect.soft(page).toHaveURL(/\/tools\/core\/doc-transcription/)
  } finally {
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-EXT-015 F-EXT-019 F-EXT-020
test('EXT-01a empty states and unavailable extension (simulated response) + toggle error', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  allowDupKeyWarning(errors)
  const api = await master()
  const all = await extensions(api)
  const ghost = {
    ...defined(all.find((e) => e.extensionId === 'print-table')),
    available: false,
    enabled: true,
  }
  errors.allow({
    kind: 'http',
    status: 500,
    url: /\/extensions\/[^/]+\/toggle$/,
  })
  errors.allow({ kind: 'toast-error' })

  // Unavailable: red warning and switch disabled (active and unavailable does not turn off).
  // The loader runs on SSR on a full load: the simulated response only applies on client navigation.
  await page.goto('/profile')
  await waitHydrated(page)
  await page.route(
    (u) => u.pathname === '/extensions',
    (r) => {
      if (r.request().method() === 'GET')
        return r.fulfill({
          json: all.map((e) => {
            if (e._id === ghost._id) return ghost
            return e
          }),
        })
      return r.fallback()
    },
  )
  await openFromSidebar(page, 'Extensões')
  const ghostCard = page.getByTestId(`extension-card-${ghost._id}`)
  await expect(ghostCard).toContainText(
    'Indisponível: o manifest não foi encontrado no boot atual',
  )
  await expect
    .soft(
      page.getByTestId(`extension-toggle-${ghost._id}`),
      'switch de indisponivel ativa (extension-card.tsx:123)',
    )
    .toBeDisabled()

  // Toggle error: error toast, switch reverts.
  const target = defined(all.find((e) => e.extensionId === 'welcome'))
  await force500(page, new RegExp(`/extensions/${target._id}/toggle$`), 'PATCH')
  await page.getByTestId(`extension-toggle-${target._id}`).click()
  await expect
    .soft(page.locator('[data-sonner-toast][data-type="error"]').first())
    .toBeVisible({ timeout: 15_000 })
  await page.unrouteAll({ behavior: 'ignoreErrors' })

  // No registered extension.
  await page.goto('/profile')
  await waitHydrated(page)
  await page.route(
    (u) => u.pathname === '/extensions',
    (r) => {
      if (r.request().method() === 'GET') return r.fulfill({ json: [] })
      return r.fallback()
    },
  )
  await openFromSidebar(page, 'Extensões')
  await expect.soft(page.getByText('Nenhuma extensão registrada')).toBeVisible()
  await expect.soft(page.getByText(/Adicione manifestos em/)).toBeVisible()
  await expect
    .soft(page.getByTestId('extensions-count-badge'))
    .toHaveText('0 de 0')
  expect
    .soft(
      await extension(api, 'welcome').then((e) => e.enabled),
      'o 500 simulado nao pode ter mudado o estado',
    )
    .toBe(target.enabled)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-EXT-007 F-EXT-022 F-EXT-028
test('EXT-01b without MANAGE_TOOLS redirects; with MANAGE_TOOLS and without MANAGE_PLUGINS it does not see "Configurar"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  allowDupKeyWarning(errors)
  const api = await master()
  const printTable = await extension(api, 'print-table')
  const reg = await browser.newContext({
    storageState: statePath('registered'),
  })
  const user = await disposableUser(['MANAGE_TOOLS'])
  const tools = await browser.newContext({ storageState: user.state })
  try {
    const p1 = await reg.newPage()
    await p1.goto('/extensions')
    await waitHydrated(p1)
    await expect.soft(p1).not.toHaveURL(/\/extensions$/, { timeout: 20_000 })
    await expect.soft(p1.getByTestId('extensions-page')).toHaveCount(0)
    await expect
      .soft(
        p1.getByTestId('app-sidebar').getByRole('link', { name: 'Extensões' }),
      )
      .toHaveCount(0)

    const p2 = await tools.newPage()
    await p2.goto('/profile')
    await waitHydrated(p2)
    await openFromSidebar(p2, 'Extensões')
    await expect(p2.getByTestId('extensions-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(p2.getByTestId(`extension-card-${printTable._id}`))
      .toContainText('Escopo')
    await expect
      .soft(
        p2.getByTestId(`extension-configure-${printTable._id}`),
        'Configurar exige MANAGE_PLUGINS',
      )
      .toHaveCount(0)
    await p2.getByRole('button', { name: 'Exibição' }).click()
    await p2.getByTestId('extensions-view-table').click()
    await expect
      .soft(p2.getByTestId(`extension-table-configure-${printTable._id}`))
      .toHaveCount(0)
  } finally {
    await reg.close()
    await tools.close()
    await user.cleanup()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-EXT-003 F-EXT-004 F-EXT-021 F-EXT-022 F-EXT-028 F-EXT-030 F-EXT-031 F-EXT-032 F-EXT-033
// covers: F-EXT-034 F-EXT-035 F-PLG-001
test('EXT-02 "Imprimir tabela" plugin scope: sheet, specific tables, all and effect on the bar', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  allowDupKeyWarning(errors)
  const api = await master()
  const ext = await extension(api, 'print-table')
  const restore = await withExtension(api, 'print-table')
  const a = await scratch(api, 'EscopoA')
  const b = await scratch(api, 'EscopoB')
  try {
    await openArea(page, 'Extensões', 'extensions-page')
    const sheet = page.getByRole('dialog', { name: `Escopo de ${ext.name}` })
    const open = async (): Promise<void> => {
      await page.getByTestId(`extension-configure-${ext._id}`).click()
      await expect(sheet).toBeVisible()
    }
    // Closes with Cancel, Esc, outside click and X.
    await open()
    await expect
      .soft(
        sheet.getByText('Defina em quais tabelas este plugin deve aparecer.'),
      )
      .toBeVisible()
    await a11y('extensions-scope-sheet')
    await page.keyboard.press('Escape')
    await exerciseDialogClose(page, open, `Escopo de ${ext.name}`)
    await open()
    await sheet.getByRole('button', { name: 'Fechar' }).click()
    await expect.soft(sheet).toBeHidden()

    // Specific without a table: Salvar disabled.
    await open()
    await sheet.getByRole('radio', { name: 'Tabelas específicas' }).check()
    const save = page.getByTestId('extension-scope-save-btn')
    const input = sheet.locator('#table-scope-tables')
    // Clears what was already picked (chips).
    while (
      await sheet
        .getByRole('button', { name: /^Remover|^Remove/ })
        .first()
        .isVisible()
        .catch(() => false)
    )
      await sheet
        .getByRole('button', { name: /^Remover|^Remove/ })
        .first()
        .click()
    await expect.soft(save, 'especifico sem tabela nao salva').toBeDisabled()
    await pickTable(page, input, a.name)
    await expect(
      sheet,
      'clicar na opcao do combobox nao fecha o sheet',
    ).toBeVisible()
    await sheet
      .getByText('Defina em quais tabelas este plugin deve aparecer.')
      .click()
    const res = waitApi(
      page,
      'PATCH',
      new RegExp(`/extensions/${ext._id}/table-scope$`),
    )
    await save.click()
    const r = await res
    expect(r.status()).toBeLessThan(300)
    expect.soft(r.request().postDataJSON()).toMatchObject({
      mode: 'specific',
      tableIds: expect.arrayContaining([a._id]),
    })
    await expectToast(page, 'success', 'Escopo atualizado')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'O plugin foi reconfigurado.',
        }),
      )
      .toBeVisible()
    await expect.soft(sheet).toBeHidden()
    const scope = (await extension(api, 'print-table')).tableScope
    await expect
      .soft(card(page, ext))
      .toContainText(selectedTablesLabel(scope.tableIds.length))

    // Effect: shows only on the picked table.
    await page.addInitScript(() => {
      window.__printed = 0
      window.print = (): void => {
        window.__printed += 1
      }
    })
    await page.goto(`/tables/${a.slug}`)
    await waitHydrated(page)
    const print = page.getByTestId('plugin-print-table')
    await expect(print).toBeVisible({ timeout: 30_000 })
    await expect.soft(print).toContainText(`Imprimir ${a.name}`)
    await print.click()
    expect.soft(await page.evaluate(() => window.__printed)).toBe(1)
    await page.goto(`/tables/${b.slug}`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByTestId('plugin-print-table'),
        'fora do escopo nao aparece',
      )
      .toHaveCount(0)

    // Two tables -> plural; then "Todas as tabelas".
    await page.goto('/extensions')
    await waitHydrated(page)
    await open()
    await pickTable(page, sheet.locator('#table-scope-tables'), b.name)
    await sheet
      .getByText('Defina em quais tabelas este plugin deve aparecer.')
      .click()
    await save.click()
    await expectToast(page, 'success', 'Escopo atualizado')
    const n = (await extension(api, 'print-table')).tableScope.tableIds.length
    await expect
      .soft(card(page, ext))
      .toContainText(`${n} tabelas selecionadas`)

    await page.getByRole('button', { name: 'Exibição' }).click()
    await page.getByTestId('extensions-view-table').click()
    await page.getByTestId(`extension-table-configure-${ext._id}`).click()
    await expect(sheet).toBeVisible()
    await sheet.getByRole('radio', { name: 'Todas as tabelas' }).check()
    await expect.soft(sheet.locator('#table-scope-tables')).toHaveCount(0)
    const res2 = waitApi(
      page,
      'PATCH',
      new RegExp(`/extensions/${ext._id}/table-scope$`),
    )
    await save.click()
    expect
      .soft((await res2).request().postDataJSON())
      .toEqual({ mode: 'all', tableIds: [] })
    await expect
      .soft(page.getByTestId(`extension-table-row-${ext._id}`))
      .toContainText('Todas as tabelas')
    await page.goto(`/tables/${b.slug}`)
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('plugin-print-table'))
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await restore()
    await drop(api, a.slug)
    await drop(api, b.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-EXT-022 F-EXT-023 F-EXT-036 F-EXT-037 F-EXT-038 F-EXT-039 F-EXT-040 F-EXT-041 F-EXT-042
// covers: F-EXT-043 F-EXT-044 F-EXT-045 F-EXT-046 F-EXT-047 F-EXT-048 F-EXT-049 F-EXT-050 F-EXT-051
// covers: F-EXT-052 F-EXT-053
test('EXT-02a "Configurar Controle de Acesso a Linhas" (core:row-access) on a disposable table', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  allowDupKeyWarning(errors)
  errors.allow({
    kind: 'toast-error',
    text: /Validação|Algumas tabelas falharam/,
  })
  const api = await master()
  const ext = await extension(api, 'row-access')
  const restore = await withExtension(api, 'row-access')
  const t = await scratch(api, 'RowAccess')
  try {
    await openArea(page, 'Extensões', 'extensions-page')
    const sheet = page.getByRole('dialog', {
      name: 'Configurar Controle de Acesso a Linhas',
    })
    const open = async (): Promise<void> => {
      await page.getByTestId(`extension-configure-${ext._id}`).click()
      await expect(sheet).toBeVisible()
    }
    await open()
    await a11y('row-access-sheet')
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(
      page,
      open,
      'Configurar Controle de Acesso a Linhas',
    )
    await open()

    const save = page.getByTestId('row-access-save-btn')
    await expect.soft(save).toHaveText(/Salvar em 0 tabela\(s\)/)
    await expect.soft(save, 'sem tabela alvo nao salva').toBeDisabled()
    await pickTable(page, sheet.locator('#row-access-tables'), t.name)
    await sheet.getByText(/^Aplica a mesma configuração/).click()
    await expect
      .soft(
        sheet.getByText(
          '1 tabela selecionada. A config será aplicada em todas via 1 chamada (bulk).',
        ),
      )
      .toBeVisible()
    await expect.soft(save).toHaveText(/Salvar em 1 tabela\(s\)/)

    // Visibility values.
    const draft = sheet.getByLabel('Novo valor de visibilidade')
    const add = sheet.getByRole('button', { name: 'Adicionar', exact: true })
    await expect.soft(add).toBeDisabled()
    await draft.fill('1abc')
    await add.click()
    await expect
      .soft(
        sheet.getByText(
          'Use apenas letras maiúsculas, números e underscore (UPPER_SNAKE_CASE).',
        ),
      )
      .toBeVisible()
    // Default levels are English since 5fbeebb74 (INTERNAL); 'interno' is now a new value.
    await draft.fill('internal')
    await add.click()
    await expect
      .soft(sheet.getByText("'INTERNAL' já está na lista."))
      .toBeVisible()
    await draft.fill('confidencial')
    await draft.press('Enter')
    await expect
      .soft(sheet.getByRole('button', { name: 'Remover CONFIDENCIAL' }))
      .toBeVisible()
    for (const v of ['EXTRA_A', 'EXTRA_B', 'EXTRA_C']) {
      await draft.fill(v)
      await add.click()
    }
    await expect.soft(draft, 'com 8 valores o input trava').toBeDisabled()
    await expect
      .soft(sheet.getByText('2 a 8 valores. UPPER_SNAKE_CASE.'))
      .toBeVisible()
    for (const v of [
      'EXTRA_A',
      'EXTRA_B',
      'EXTRA_C',
      'CONFIDENCIAL',
      'CONFIDENTIAL',
      'RESTRICTED',
    ])
      await sheet.getByRole('button', { name: `Remover ${v}` }).click()
    await expect
      .soft(
        sheet.getByRole('button', { name: 'Remover PUBLIC' }),
        'com 2 valores o X fica desabilitado',
      )
      .toBeDisabled()

    // Matrix and default value.
    await expect
      .soft(sheet.getByRole('columnheader', { name: 'Grupo' }))
      .toBeVisible()
    await expect
      .soft(
        sheet.getByText(
          'MASTER e ADMINISTRATOR sempre têm acesso a todos os valores',
        ),
      )
      .toBeVisible()
    const cell = sheet
      .getByRole('checkbox', { name: 'Grupo "Registrado" vê INTERNAL' })
      .or(sheet.getByRole('checkbox', { name: /vê INTERNAL$/ }).first())
      .first()
    await cell.click()
    await expect.soft(cell).toBeChecked()
    const def = sheet.locator('#row-access-default-value')
    await def.click()
    await page.getByRole('option', { name: 'INTERNAL' }).click()
    await expect.soft(def).toContainText('INTERNAL')

    // Visibility by group field: invalid slug -> inline error and "Validação" toast.
    await sheet
      .locator('label', { hasText: /^\s*Ativa\s*$/ })
      .nth(1)
      .click()
    const slug = sheet.locator('#field-visibility-slug')
    await expect.soft(slug).toHaveAttribute('placeholder', 'grupos-acesso')
    await slug.fill('Grupo X')
    await expect
      .soft(sheet.getByText('letras minúsculas, números e hífens'))
      .toBeVisible()
    await save.click()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'fieldVisibility.fieldSlug: slug de campo inválido.',
        }),
      )
      .toBeVisible()
    await sheet
      .locator('label', { hasText: /^\s*Ativa\s*$/ })
      .nth(1)
      .click()
    await expect.soft(slug).toHaveCount(0)

    // Creator bypass (checked by default).
    const bypass = sheet.getByRole('checkbox', {
      name: /Criadores sempre veem/,
    })
    await expect.soft(bypass).toBeChecked()

    // Time window: each mode and its fields.
    await sheet
      .getByRole('radio', { name: 'Intervalo fixo (createdAt-fixed)' })
      .check()
    await sheet.locator('#fixed-from').fill('01/01/2026')
    await sheet.locator('#fixed-to').fill('31/12/2026')
    await expect.soft(sheet.locator('#fixed-to')).toHaveValue('31/12/2026')
    await sheet
      .getByRole('radio', { name: 'Campos de data na row (field-range)' })
      .check()
    await expect
      .soft(sheet.locator('#valid-from-slug'))
      .toHaveValue('valid-from')
    await sheet.locator('#valid-from-slug').fill('Invalido X')
    await expect
      .soft(sheet.getByText('letras minúsculas, números e hífens').first())
      .toBeVisible()
    await sheet.locator('#valid-until-slug').fill('ate agora')
    await expect
      .soft(
        sheet.getByText(
          'Os campos DATE serão criados automaticamente nas tabelas selecionadas se ainda não existirem.',
        ),
      )
      .toBeVisible()
    await sheet
      .getByRole('radio', { name: 'Últimos N dias (createdAt-sliding)' })
      .check()
    const days = sheet.locator('#sliding-days')
    await expect.soft(days).toHaveValue('30')
    await days.fill('0')
    // Base UI NumberField clamps to `min` on blur.
    await days.blur()
    await expect.soft(days, 'vazio/0 vira 1').toHaveValue('1')
    await days.fill('45')

    // Save: bulk on one table.
    const res = waitApi(
      page,
      'PATCH',
      new RegExp(`/extensions/${ext._id}/bulk-table-settings$`),
    )
    await save.click()
    const r = await res
    const body = typed<{
      tableSettings: Record<
        string,
        {
          visibility: { values: Array<string>; defaultValue: string }
          dateWindow: { mode: string; slidingDays: number }
        }
      >
    }>(r.request().postDataJSON())
    expect.soft(Object.keys(body.tableSettings)).toEqual([t._id])
    expect
      .soft(body.tableSettings[t._id]?.visibility.defaultValue)
      .toBe('INTERNAL')
    expect
      .soft(body.tableSettings[t._id]?.dateWindow)
      .toMatchObject({ mode: 'createdAt-sliding', slidingDays: 45 })
    // The configuration is valid (the final window is createdAt-sliding) and the table exists:
    // nothing is left out (bulk-configure-table-settings.use-case.ts counts `skipped`).
    const json = typed<{ skipped?: number }>(await r.json().catch(() => ({})))
    expect
      .soft(
        { ok: r.ok(), skipped: json.skipped },
        'configuracao aplicada na tabela',
      )
      .toEqual({ ok: true, skipped: 0 })
    await expect
      .soft(toast(page, 'success', 'Configuração salva'))
      .toBeVisible()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Aplicada em 1 tabela.',
        }),
      )
      .toBeVisible()

    // The card lists "Tabelas configuradas" and reopens the sheet with the table already in it.
    // A save with nothing skipped closes the sheet by itself (row-access-config-sheet.tsx onSuccess ->
    // close()); clicking "Cancelar" raced the exit animation ("element is not stable", then detached).
    await expect(sheet).toBeHidden()
    const cfg = card(page, ext)
    await expect.soft(cfg).toContainText('Tabelas configuradas')
    const edit = cfg.getByRole('button', { name: t.name })
    await expect
      .soft(edit)
      .toHaveAttribute('title', `Editar config de "${t.name}"`)
    await edit.click()
    await expect(sheet).toBeVisible()
    await expect.soft(save).toHaveText(/Salvar em 1 tabela\(s\)/)
    await expect.soft(sheet.locator('#sliding-days')).toHaveValue('45')
    await sheet.getByRole('button', { name: 'Fechar' }).click()
    await expect.soft(sheet).toBeHidden()
  } finally {
    await restore()
    await drop(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
