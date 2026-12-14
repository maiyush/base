import { statePath } from './support/actors'
import { createField, createRow, getTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  clickIfVisible,
  exerciseAlertDialog,
  exerciseDialogClose,
  exerciseLeftSheetClose,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  docClone,
  dragBySteps,
  gotoTable,
  node,
  nodeRow,
  openTableFromMenu,
  roundTripStyle,
  sidebar,
} from './support/views'

/**
 * VIEW-DOCUMENT-01 (docs/USER-FLOWS.md 2.15) — Document view (`TVW/table-document-view.tsx`,
 * `-components/document/*`). Read on `e2e-documento` (index Introducao > Visao geral; Referencia);
 * create/rename/drag/delete section on a DOCUMENT_TEMPLATE copy (the tree starts empty).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

const PUB3 = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VD ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VD ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
  void dragBySteps
})

// covers: F-VIEW-003 F-TV-020 F-DOC-001 F-DOC-002 F-DOC-003 F-DOC-004 F-DOC-005 F-DOC-006 F-DOC-007 F-DOC-008 F-DOC-010
// covers: F-DOC-013 F-DOC-014 F-DOC-015 F-DOC-031 F-DOC-034 F-DOC-035 F-DOC-036 F-DOC-037 F-DOC-038 F-DOC-041 F-DOC-042 F-DOC-043
test('VIEW-DOCUMENT-01 document: tree, filter by section, resizable panel, print, edit record', async ({
  page,
  errors,
  a11y,
}) => {
  await page.route(
    /\/tables\/e2e-documento\/rows\/paginated/,
    async (route) => {
      await new Promise((r) => setTimeout(r, 1200))
      await route.continue()
    },
  )
  await openTableFromMenu(page, 'E2E Documento')
  await expect
    .soft(page.locator('[data-slot="skeleton"]').first())
    .toBeVisible()
  await expect(page.getByTestId('table-document-view')).toBeVisible({
    timeout: 30_000,
  })
  await page.unroute(/\/tables\/e2e-documento\/rows\/paginated/)
  await expect.soft(page.getByTestId('pagination')).toHaveCount(0)
  await expect.soft(sidebar(page)).toContainText('Índice')
  await a11y('view-document')

  // Print-only summary and print-only title in the DOM.
  await expect
    .soft(
      page
        .getByTestId('document-toc')
        .getByRole('navigation', { name: 'Sumário', includeHidden: true }),
    )
    .toBeAttached()
  await expect.soft(page.locator('h1.print-only')).toHaveText('E2E Documento')

  // Count and articles with section titles; order by the tree (pre-order).
  const main = page.getByTestId('document-main')
  await expect(main).toContainText(/Mostrando \d+ de \d+/)
  const total = Number(
    defined((await main.innerText()).match(/Mostrando (\d+) de (\d+)/))[2],
  )
  await expect
    .soft(main.locator('[data-slot="document-row"]').first())
    .toBeVisible()
  await expect
    .soft(main.locator('[data-slot="document-heading-row"]').first())
    .toBeVisible()

  // Expand/Collapse; selecting "Referencia" filters without a new request; "Todas" goes back.
  const intro = nodeRow(page, 'Introdução')
  await expect(intro).toBeVisible()
  await intro.getByRole('button', { name: /Expandir|Recolher/ }).click()
  await expect.soft(node(page, 'Visão geral')).toBeVisible()
  let rowsReq = 0
  page.on('request', (r) => {
    if (/rows\/paginated/.test(r.url())) rowsReq += 1
  })
  await node(page, 'Referência').click()
  await expect.soft(main).toContainText('Filtro: Referência')
  const shown = Number(
    defined((await main.innerText()).match(/Mostrando (\d+) de/))[1],
  )
  expect.soft(shown).toBeLessThan(total)
  expect.soft(rowsReq, 'filtrar por secao fez request').toBe(0)
  await sidebar(page).getByRole('button', { name: 'Todas' }).click()
  await expect.soft(main).not.toContainText('Filtro:')
  // Selecting the leaf opens the ancestors.
  await intro
    .getByRole('button', { name: 'Recolher' })
    .click()
    .catch(() => null)
  await node(page, 'Introdução').click()
  await expect.soft(main).toContainText('Filtro: Introdução')

  // Separator: keyboard and aria-valuenow. The panel measures in % of the width (react-resizable-panels),
  // so the screen checks the direction of each key and the limits, not pixels.
  const sep = page.getByRole('separator', {
    name: 'Redimensionar painel lateral',
  })
  const size = async (attr = 'aria-valuenow'): Promise<number> =>
    Number(await sep.getAttribute(attr))
  await expect(sep).toHaveAttribute('aria-valuenow', /\d/)
  const start = await size()
  await sep.focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() => size(), { message: 'ArrowRight alarga' })
    .toBeGreaterThan(start)
  const wider = await size()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect
    .poll(() => size(), { message: 'ArrowLeft estreita' })
    .toBeLessThan(wider)
  // The panel is collapsible: Home goes to the collapsed size, the sidebar
  // closes and the separator leaves with it; "Expandir painel" brings it back.
  await page.keyboard.press('Home')
  await expect.soft(sep).toHaveCount(0)
  await sidebar(page).getByRole('button', { name: 'Expandir painel' }).click()
  await expect(sep).toBeVisible()
  await sep.focus()
  await page.keyboard.press('End')
  const max = await size('aria-valuemax')
  await expect.poll(() => size(), { message: 'End vai ao maximo' }).toBe(max)
  // Mouse: drag the separator.
  const sb = defined(await sep.boundingBox())
  await page.mouse.move(sb.x + sb.width / 2, sb.y + 50)
  await page.mouse.down()
  await page.mouse.move(sb.x - 100, sb.y + 50, { steps: 5 })
  await page.mouse.up()
  await expect
    .poll(() => size(), { message: 'arrastar estreita' })
    .toBeLessThan(max)

  // Collapse/Expand panel.
  await sidebar(page).getByRole('button', { name: 'Recolher painel' }).click()
  await expect.soft(sep).toHaveCount(0)
  await expect.soft(node(page, 'Referência')).toHaveCount(0)
  await sidebar(page).getByRole('button', { name: 'Expandir painel' }).click()
  await expect.soft(node(page, 'Referência')).toBeVisible()

  // Print: calls window.print (stub) and restores the theme.
  await page.evaluate(() => {
    window.__printed = 0
    window.print = (): void => {
      window.__printed += 1
    }
  })
  await page.getByTestId('document-print-btn').click()
  expect.soft(await page.evaluate(() => window.__printed)).toBe(1)

  // "Editar registro" -> edit mode; "Adicionar registro nesta secao" should carry the category.
  await sidebar(page).getByRole('button', { name: 'Todas' }).click()
  await main.getByRole('link', { name: 'Editar registro' }).first().click()
  await expect.soft(page).toHaveURL(/\/row\/[0-9a-f]{24}\/edit/)
  await page.goBack()
  await expect(page.getByTestId('table-document-view')).toBeVisible({
    timeout: 30_000,
  })
  await page
    .getByTestId('document-main')
    .getByRole('link', { name: 'Adicionar registro nesta seção' })
    .first()
    .click()
  await expect
    .soft(
      page,
      '"Adicionar registro nesta seção" navega sem ?category= (document-row.tsx:206-224)',
    )
    .toHaveURL(/\/row\/new\?category=/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DOC-009 F-DOC-011 F-DOC-012 F-DOC-016 F-DOC-017 F-DOC-018 F-DOC-019 F-DOC-020 F-DOC-021 F-DOC-022 F-DOC-023
// covers: F-DOC-024 F-DOC-025 F-DOC-026 F-DOC-027 F-DOC-028 F-DOC-029 F-DOC-030 F-DOC-039 F-DOC-040
test('VIEW-DOCUMENT-01a form routes/_private/tables/$slug/-components/document/document-sidebar-add-dialog.tsx: create, rename, drag, delete section', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await docClone(api)
  try {
    await gotoTable(page, t.slug, 'table-document-view')
    await expect
      .soft(page.getByTestId('document-main'))
      .toContainText(
        'Nenhum registro encontrado para este filtro. Limpe o filtro para ver todos.',
      )
    const addRoot = sidebar(page).getByRole('button', {
      name: 'Adicionar seção na raiz',
    })
    await exerciseDialogClose(page, () => addRoot.click(), 'Nova seção')

    // New section at the root: empty disables; Criar -> POST category -> "Secao criada".
    await addRoot.click()
    const d = page.getByTestId('document-add-dialog')
    await expect(d).toBeVisible()
    await expect.soft(d.getByText('Criar seção na raiz.')).toBeVisible()
    await expect.soft(d.getByLabel('Nome')).toBeFocused()
    await a11y('document-nova-secao')
    await expect.soft(d.getByTestId('document-add-btn')).toBeDisabled()
    await d.getByLabel('Nome').fill('   ')
    await expect.soft(d.getByTestId('document-add-btn')).toBeDisabled()
    await d.getByLabel('Nome').fill('Capitulo Um')
    const post = waitApi(
      page,
      'POST',
      new RegExp(`/fields/${t.fieldId}/category$`),
    )
    await d.getByTestId('document-add-btn').click()
    expect
      .soft((await post).request().postDataJSON())
      .toEqual({ label: 'Capitulo Um', parentId: null })
    await expect.soft(toast(page, 'success', 'Seção criada')).toBeVisible()
    // The submit close() clicks "Cancelar" after the mutation resolves; the dialog animates out.
    const closedAfterCreate = async (): Promise<void> => {
      await expect
        .soft(d, 'dialog "Nova seção" continua aberto depois de criar')
        .toBeHidden()
      await clickIfVisible(d.getByRole('button', { name: 'Cancelar' }))
      await expect(d).toBeHidden()
    }
    await closedAfterCreate()
    await expect(node(page, 'Capitulo Um')).toBeVisible()

    // Child item through the "Adicionar sub-item" button (hover) and through the "Criar subsecao" menu.
    await nodeRow(page, 'Capitulo Um').hover()
    await nodeRow(page, 'Capitulo Um')
      .getByRole('button', { name: 'Adicionar sub-item' })
      .click()
    await expect
      .soft(d.getByText('Criar seção dentro de "Capitulo Um".'))
      .toBeVisible()
    await d.getByLabel('Nome').fill('Secao A')
    await d.getByTestId('document-add-btn').click()
    await closedAfterCreate()
    // The nodes are born collapsed (empty openMap, document-sidebar-tree.tsx:350-352): expands the parent.
    const expand = nodeRow(page, 'Capitulo Um').getByRole('button', {
      name: 'Expandir',
    })
    await clickIfVisible(expand)
    await expect(node(page, 'Secao A')).toBeVisible()
    await nodeRow(page, 'Capitulo Um').hover()
    await nodeRow(page, 'Capitulo Um')
      .getByRole('button', { name: 'Ações da seção' })
      .click()
    await page.getByRole('menuitem', { name: 'Criar subseção' }).click()
    await d.getByLabel('Nome').fill('Secao B')
    await d.getByTestId('document-add-btn').click()
    await closedAfterCreate()
    await expect(node(page, 'Secao B')).toBeVisible()

    // Rename through the menu: Enter saves (field PUT) and must not touch permissions/visibility.
    const before = await ok<Record<string, unknown>>(
      await api.get(`/tables/${t.slug}/fields/${t.fieldId}`),
    )
    await nodeRow(page, 'Secao A').hover()
    await nodeRow(page, 'Secao A')
      .getByRole('button', { name: 'Ações da seção' })
      .click()
    await page.getByRole('menuitem', { name: 'Renomear' }).click()
    const input = sidebar(page).getByRole('textbox')
    await input.fill('Secao Renomeada')
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/${t.fieldId}$`),
    )
    await input.press('Enter')
    const putReq = await put
    expect.soft(putReq.status()).toBeLessThan(300)
    await expect(node(page, 'Secao Renomeada')).toBeVisible()
    const after = await ok<Record<string, unknown>>(
      await api.get(`/tables/${t.slug}/fields/${t.fieldId}`),
    )
    for (const k of [
      'permissions',
      'showInList',
      'showInForm',
      'showInDetail',
      'showInFilter',
      'required',
    ])
      expect
        .soft(
          JSON.stringify(after[k]),
          `renomear secao mudou "${k}" do campo CATEGORY (document-sidebar.tsx:184-207)`,
        )
        .toBe(JSON.stringify(before[k]))
    // Double click renames; Esc cancels.
    await node(page, 'Secao B').dblclick()
    await sidebar(page).getByRole('textbox').fill('Nao vale')
    await sidebar(page).getByRole('textbox').press('Escape')
    await expect.soft(node(page, 'Secao B')).toBeVisible()

    // Drag "Secao B" before "Capitulo Um" (root): field PUT; "Modo organizacao".
    await nodeRow(page, 'Secao B').hover()
    const handle = nodeRow(page, 'Secao B').getByRole('button', {
      name: 'Arrastar Secao B',
    })
    const hb = defined(await handle.boundingBox())
    const tb = defined(await nodeRow(page, 'Capitulo Um').boundingBox())
    const dragPut = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/${t.fieldId}$`),
      15_000,
    ).catch(() => null)
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
    await page.mouse.down()
    // (hb.x+10, hb.y+10) is the icon center itself (~20 px): a null move does not pass the
    // 4 px activationConstraint of the PointerSensor (document-sidebar.tsx:174).
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 12, {
      steps: 3,
    })
    await expect
      .soft(sidebar(page).getByText(/Modo organização ativo/))
      .toBeVisible()
    for (let i = 1; i <= 10; i++)
      await page.mouse.move(tb.x + 60, hb.y + ((tb.y + 3 - hb.y) * i) / 10)
    await page.mouse.up()
    expect.soft(await dragPut, 'arrastar a secao nao gravou').not.toBeNull()
    await page.keyboard.press('Escape')

    // Create article -> record form with ?category=.
    await nodeRow(page, 'Secao Renomeada').hover()
    await nodeRow(page, 'Secao Renomeada')
      .getByRole('button', { name: 'Ações da seção' })
      .click()
    await page.getByRole('menuitem', { name: 'Criar artigo' }).click()
    await expect.soft(page).toHaveURL(/\/row\/new\?category=/)
    await page.goBack()
    await expect(page.getByTestId('table-document-view')).toBeVisible({
      timeout: 30_000,
    })

    // Article with 2+ extra fields: collapsible "Mais informacoes".
    await createField(api, t.slug, {
      name: 'Autor',
      type: 'TEXT_SHORT',
      permissions: PUB3,
    })
    await createField(api, t.slug, {
      name: 'Versao',
      type: 'TEXT_SHORT',
      permissions: PUB3,
    })
    const tree = await getTable(api, t.slug)
    const cat = defined(
      defined(tree.fields.find((f) => f._id === t.fieldId)).category,
    )
    const leaf = defined(cat[0]).id
    const title =
      tree.fields.find((f) => f.type === 'TEXT_SHORT' && f.slug === 'titulo')
        ?.slug ?? 'titulo'
    const body = defined(tree.fields.find((f) => f.type === 'TEXT_LONG')).slug
    await createRow(api, t.slug, {
      [defined(tree.fields.find((f) => f.type === 'CATEGORY')).slug]: [leaf],
      [title]: 'ArtigoE2E',
      [body]: 'Corpo do artigo',
      autor: 'Fulano',
      versao: 'v1',
    })
    await page.reload()
    await waitHydrated(page)
    const main = page.getByTestId('document-main')
    await expect(main.getByText('Corpo do artigo')).toBeVisible({
      timeout: 30_000,
    })
    const more = main.getByRole('button', { name: 'Mais informações' })
    await expect.soft(more).toBeVisible()
    await more.click()
    await expect.soft(main.getByText('Fulano')).toBeVisible()

    // "Editar categoria" (gear) -> field edit.
    await sidebar(page).getByRole('link', { name: 'Editar categoria' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/field/${t.fieldId}`))
    await page.goBack()
    await expect(page.getByTestId('table-document-view')).toBeVisible({
      timeout: 30_000,
    })

    // Delete section: AlertDialog (Esc/outside do not close) -> DELETE -> "Secao excluida".
    const openDel = async (): Promise<void> => {
      await nodeRow(page, 'Capitulo Um').hover()
      await nodeRow(page, 'Capitulo Um')
        .getByRole('button', { name: 'Ações da seção' })
        .click()
      await page.getByRole('menuitem', { name: 'Excluir' }).click()
    }
    const a = await exerciseAlertDialog(
      page,
      openDel,
      'Excluir a seção "Capitulo Um"?',
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(/A seção "Capitulo Um" e suas subseções serão excluídas/),
      )
      .toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/fields/${t.fieldId}/category/[^/]+$`),
    )
    await a.getByRole('button', { name: 'Excluir' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'success', 'Seção excluída')).toBeVisible()
    await expect.soft(node(page, 'Capitulo Um')).toHaveCount(0)
    await expect
      .soft(page.getByTestId('document-delete-section-dialog'))
      .toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DOC-032 F-DOC-033 F-DOC-044 F-DOC-045
test('VIEW-DOCUMENT-01b mobile (Indice in a Sheet) and a DOCUMENT table without a CATEGORY field does not break; style switch', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await docClone(api)
  try {
    await ok(
      await api.post(`/tables/${t.slug}/fields/${t.fieldId}/category`, {
        data: { label: 'Parte1', parentId: null },
      }),
    )
    await gotoTable(page, t.slug, 'table-document-view')
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Documento', style: 'DOCUMENT' },
      { label: 'Lista', style: 'LIST' },
    )

    // Mobile: the "Indice" button opens the Sheet; picking a section closes it; "Fechar" closes; Esc closes.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.reload()
    await waitHydrated(page)
    const btn = page.getByRole('button', { name: 'Índice' })
    await expect(btn).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByRole('separator', { name: 'Redimensionar painel lateral' }),
      )
      .toHaveCount(0)
    // 0.12: Fechar, Esc and outside click close; then pick a section (main action).
    await exerciseLeftSheetClose(page, () => btn.click(), /Indice|Índice/, {
      cancel: /^Fechar$/,
    })
    await btn.click()
    const sheet = page.getByRole('dialog', { name: /Indice|Índice/ })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Parte1', exact: true }).click()
    await expect.soft(sheet).toBeHidden({ timeout: 5000 })
    await expect
      .soft(page.getByTestId('document-main'))
      .toContainText('Filtro: Parte1')
    await btn.click()
    await sheet.getByRole('button', { name: 'Fechar' }).last().click()
    await expect.soft(sheet).toBeHidden()
    await btn.click()
    await page.keyboard.press('Escape')
    await expect.soft(sheet).toBeHidden()
    await page.setViewportSize({ width: 1440, height: 900 })

    // Without CATEGORY: no index (the view only has sections with the category field), nothing breaks.
    await ok(await api.patch(`/tables/${t.slug}/fields/${t.fieldId}/archive`))
    await page.reload()
    await waitHydrated(page)
    await expect(page.getByTestId('table-document-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page.getByTestId('document-main')).toBeVisible()
    await expect.soft(sidebar(page)).toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
