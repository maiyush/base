import { statePath } from './support/actors'
import { createField, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  captchaAnswer,
  exerciseAlertDialog,
  waitApi,
} from './support/base-ui'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  PUB3,
  allowViewNoise,
  gotoTable,
  headerCell,
  openTableFromMenu,
  roundTripStyle,
  scratchList,
} from './support/views'

/**
 * VIEW-LIST-01 (docs/USER-FLOWS.md 2.15) — List view (`TVW/table-list-view.tsx`,
 * `components/common/data-table/*`, `hooks/use-table-keyboard-navigation.ts`).
 * Read on `e2e-todos-campos`; whatever changes state (style, new field, trash) goes on a
 * disposable table.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

// Ensures the disposable table was not left behind even if the test crashed midway.
test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VL ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VL ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-VIEW-001 F-VIEW-010 F-VIEW-011 F-VIEW-012 F-VIEW-013 F-VIEW-014 F-VIEW-015 F-VIEW-017
// covers: F-VIEW-020 F-VIEW-021 F-VIEW-022 F-VIEW-029 F-VIEW-030 F-VIEW-031 F-VIEW-032 F-VIEW-033 F-TV-006
test('VIEW-LIST-01 list: render, open row, keyboard, column width and order persist', async ({
  page,
  errors,
  a11y,
}) => {
  const slug = 'e2e-todos-campos'
  // lib/local-store.ts storeKey: `lowcodejs:table-state:v1:<persistKey>` (was `dt:<persistKey>`, migrated by 5534d3052).
  const STORE_KEY = `lowcodejs:table-state:v1:list-view:${slug}`
  await openTableFromMenu(page, 'E2E Todos Campos', 'table-list-view')
  // `role="grid"` sits on the <table> itself since a4346ea09 (not on the data-table wrapper div).
  const grid = page.getByTestId('table-list-view').getByRole('grid')
  await expect(grid).toBeVisible()
  await expect.soft(grid).toHaveAttribute('role', 'grid')
  await expect.soft(page.getByTestId('data-table-header')).toBeVisible()
  await expect
    .soft(
      page
        .getByTestId('data-table-header')
        .getByTestId('column-header-order-texto')
        .first(),
    )
    .toBeVisible()
  await a11y('view-list')

  // Pinned columns: _select at the start (master has UPDATE_ROW), _actions at the end with "Novo campo".
  await expect
    .soft(page.getByRole('checkbox', { name: 'Selecionar todos' }))
    .toBeVisible()
  await expect
    .soft(page.getByRole('link', { name: 'Novo campo' }))
    .toBeVisible()
  const firstRow = page.getByTestId('table-row-0')
  await expect(firstRow).toBeVisible()
  // Field cell: the "Itens" group shows only the text (no sorting test-id).
  await expect
    .soft(page.getByTestId('column-header-order-itens'))
    .toHaveCount(0)

  // Clicking the row opens the record.
  await firstRow.locator('td').nth(2).click()
  await expect(page).toHaveURL(/\/tables\/e2e-todos-campos\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })

  // Keyboard on the grid: focus, arrows, Home/End, Esc, Enter opens.
  await grid.focus()
  await page.keyboard.press('ArrowDown')
  await expect.soft(grid.locator('td[data-focused]')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('End')
  const endCell = grid.locator('td[data-focused]')
  await expect.soft(endCell).toHaveCount(1)
  await page.keyboard.press('Home')
  await expect
    .soft(page.getByTestId('table-row-1').locator('td').first())
    .toHaveAttribute('data-focused', /.*/)
  await page.keyboard.press('ArrowUp')
  await expect
    .soft(page.getByTestId('table-row-0').locator('td').first())
    .toHaveAttribute('data-focused', /.*/)
  // Space: TanStack selection is not on in this list (does not check the bulk checkbox).
  await page.keyboard.press(' ')
  await expect
    .soft(page.getByRole('checkbox', { name: /^Selecionar registro / }).first())
    .not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect.soft(grid.locator('td[data-focused]')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.soft(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
  await page.goBack()
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })

  // Width: drag the `resize-handle` +80 px; persists after F5; double click restores.
  const th = headerCell(page, 'texto')
  const before = defined(await th.boundingBox()).width
  await th.hover()
  const handle = th.getByTestId('resize-handle')
  const hb = defined(await handle.boundingBox())
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await page.mouse.down()
  await page.mouse.move(hb.x + 40, hb.y + hb.height / 2, { steps: 4 })
  await page.mouse.move(hb.x + 80, hb.y + hb.height / 2, { steps: 4 })
  await page.mouse.up()
  const after = defined(await th.boundingBox()).width
  expect.soft(after - before, 'coluna nao alargou ~80 px').toBeGreaterThan(50)
  // The storage write has a 300 ms debounce (use-persisted-table-state.ts).
  await expect
    .configure({ soft: true })
    .poll(
      async () =>
        (await page.evaluate((k) => localStorage.getItem(k), STORE_KEY)) ?? '',
      { message: 'largura nao foi para o localStorage' },
    )
    .toContain('columnSizing')
  await page.reload()
  await waitHydrated(page)
  await expect(headerCell(page, 'texto')).toBeVisible({ timeout: 30_000 })
  expect
    .soft(
      Math.abs(
        defined(await headerCell(page, 'texto').boundingBox()).width - after,
      ),
      'largura nao persistiu no F5',
    )
    .toBeLessThan(6)
  await headerCell(page, 'texto').hover()
  await headerCell(page, 'texto').getByTestId('resize-handle').dblclick()
  expect
    .soft(
      Math.abs(
        defined(await headerCell(page, 'texto').boundingBox()).width - before,
      ),
      'duplo clique nao voltou a largura',
    )
    .toBeLessThan(6)

  // Reorder a column through "Arrastar coluna" (dnd-kit, 5 px) — the order persists in the same storage.
  const inteiroId = defined(
    await page
      .getByTestId('data-table-header')
      .locator('[data-testid^="drag-handle-"]')
      .nth(1)
      .getAttribute('data-testid'),
  )
  const firstId = defined(
    await page
      .getByTestId('data-table-header')
      .locator('[data-testid^="drag-handle-"]')
      .first()
      .getAttribute('data-testid'),
  )
  const src = page.getByTestId(inteiroId)
  await src.locator('xpath=ancestor::th').hover()
  const sb = defined(await src.boundingBox())
  const tb = defined(
    await page.getByTestId(firstId).locator('xpath=ancestor::th').boundingBox(),
  )
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++)
    await page.mouse.move(sb.x - ((sb.x - tb.x) * i) / 10, sb.y + sb.height / 2)
  await page.mouse.up()
  // The storage write has a 300 ms debounce (use-persisted-table-state.ts).
  await expect
    .configure({ soft: true })
    .poll(
      async () =>
        (await page.evaluate((k) => localStorage.getItem(k), STORE_KEY)) ?? '',
      { message: 'ordem de coluna nao persistiu' },
    )
    .toMatch(/columnOrder"\s*:\s*\[\s*"/)
  // Clears this browser preference (affects no one, but leaves the next test clean).
  await page.evaluate((k) => localStorage.removeItem(k), STORE_KEY)

  // Column sort menu: Ascending/Descending -> URL order-texto, and goes back to
  // page 1 (FE-154, c70681354; the same ROW-12d checks).
  await page.goto(`/tables/${slug}?page=2`)
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  const sortBtn = page
    .getByTestId('data-table-header')
    .getByTestId('column-header-order-texto')
    .first()
    .getByRole('button')
    .last()
  await sortBtn.click()
  await page.getByTestId('sort-asc-btn').click()
  await expect.soft(page).toHaveURL(/order-texto=asc/)
  await expect.soft(page).not.toHaveURL(/page=2/)
  await sortBtn.click()
  // The sorted page replaces the rows when it arrives; opening "Ações" before that
  // remounts the row menu and closes it (the menuitems never show).
  const sorted = waitApi(
    page,
    'GET',
    /\/tables\/e2e-todos-campos\/rows\/paginated$/,
  )
  await page.getByTestId('sort-desc-btn').click()
  await expect.soft(page).toHaveURL(/order-texto=desc/)
  await sorted

  // Row "Acoes" menu: Visualizar, Editar.
  await page
    .getByTestId('table-row-0')
    .getByRole('button', { name: 'Ações' })
    .click()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Enviar para lixeira' }))
    .toBeVisible()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Restaurar' }))
    .toBeHidden()
  // `table.row.actions` slot: the "Copiar link" plugin is on but with table scope
  // `none` on this installation -> the slot does not draw the item.
  await expect.soft(page.getByTestId('plugin-copy-record-link')).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await expect.soft(page).toHaveURL(/\/edit$/)
  await page.goBack()
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  await page
    .getByTestId('table-row-0')
    .getByRole('button', { name: 'Ações' })
    .click()
  await page.getByRole('menuitem', { name: 'Visualizar' }).click()
  await expect.soft(page).toHaveURL(/\/row\/[0-9a-f]{24}$/)
  await page.goBack()

  // The column title (for whoever can edit fields) leads to the field edit; "Novo campo" to the form.
  await page
    .getByTestId('data-table-header')
    .getByTestId('column-header-order-texto')
    .getByRole('button', { name: 'Texto', exact: true })
    .click()
  await expect
    .soft(page)
    .toHaveURL(/\/tables\/e2e-todos-campos\/field\/[0-9a-f]{24}/)
  await page.goBack()
  await page.getByRole('link', { name: 'Novo campo' }).click()
  await expect.soft(page).toHaveURL(/\/field\/new/)

  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-019 F-VIEW-018 F-TV-017
test.describe('without row permission', () => {
  test.use({ storageState: statePath('registered') })

  test('VIEW-LIST-01a without row permission: "Abrir registro", no selection, no Novo campo, no Exibicao', async ({
    page,
    errors,
  }) => {
    await gotoTable(page, 'e2e-todos-campos', 'table-list-view')
    const open = page.getByRole('link', { name: 'Abrir registro' })
    await expect.soft(open.first()).toBeVisible()
    await expect
      .soft(page.getByRole('checkbox', { name: 'Selecionar todos' }))
      .toHaveCount(0)
    await expect
      .soft(page.getByRole('link', { name: 'Novo campo' }))
      .toHaveCount(0)
    await expect
      .soft(
        page
          .getByTestId('data-table')
          .getByRole('button', { name: 'Ações', exact: true }),
      )
      .toHaveCount(0)
    // Without UPDATE_TABLE the style selector does not even render; without UPDATE_FIELD the title is not a link.
    await expect
      .soft(page.getByRole('button', { name: /Exibição/ }))
      .toHaveCount(0)
    await expect
      .soft(
        page
          .getByTestId('data-table-header')
          .getByTestId('column-header-order-texto')
          .getByRole('button', { name: 'Texto', exact: true }),
      )
      .toHaveCount(0)
    await open.first().click()
    await expect(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// covers: F-VIEW-034 F-TV-005
test('VIEW-LIST-01b virtualization with 100 rows: scroll and open the last one', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const t = await scratchList(api, 101)
  try {
    let rowsReq = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && /\/rows\/paginated/.test(r.url()))
        rowsReq += 1
    })
    await gotoTable(page, t.slug, 'table-list-view', '?perPage=100')
    await expect.soft(page.getByTestId('table-row-0')).toBeVisible()
    // One rows request per opening (only after table + setting).
    expect
      .soft(rowsReq, 'mais de uma request de linhas ao abrir')
      .toBeLessThanOrEqual(1)
    const grid = page.getByTestId('table-list-view').getByTestId('data-table')
    // Each scroll renders the next window of rows; retry until the last one is drawn.
    await expect(async () => {
      await grid.evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      await expect(page.getByTestId('table-row-99')).toBeVisible({
        timeout: 500,
      })
    }).toPass({ timeout: 15_000 })
    await page.getByTestId('table-row-99').locator('td').nth(2).click()
    await expect(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-035 F-VIEW-016 F-VIEW-023 F-VIEW-024 F-VIEW-025 F-VIEW-026 F-VIEW-027 F-VIEW-028
test('VIEW-LIST-01c empty, trash from the row (alert dialogs), new field becomes a column, style switch', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await scratchList(api, 2)
  try {
    await gotoTable(page, t.slug, 'table-list-view')
    // Send to trash: AlertDialog (Esc/outside do not close) -> Confirm.
    const row0 = page.getByTestId('table-row-0')
    const openTrash = async (): Promise<void> => {
      await row0.getByRole('button', { name: 'Ações' }).click()
      await page.getByRole('menuitem', { name: 'Enviar para lixeira' }).click()
    }
    const a = await exerciseAlertDialog(
      page,
      openTrash,
      /^Enviar .+ para a lixeira\?$/,
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(
          'Ao confirmar essa ação, o registro será enviado para a lixeira.',
        ),
      )
      .toBeVisible()
    const trash = waitApi(page, 'PATCH', /\/rows\/[0-9a-f]{24}\/archive$/)
    await a.getByRole('button', { name: 'Confirmar' }).click()
    expect((await trash).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro enviado para lixeira.',
        }),
      )
      .toBeVisible()
    await expect.soft(page.getByTestId('table-row-1')).toHaveCount(0)

    // In the trash: Restore (alert) and Delete permanently (captcha).
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(page).toHaveURL(/trashed=true/)
    const trashedRow = page.getByTestId('table-row-0')
    await expect(trashedRow).toBeVisible({ timeout: 20_000 })
    await trashedRow.getByRole('button', { name: 'Ações' }).click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Editar' }))
      .toBeHidden()
    await page.keyboard.press('Escape')
    const openRestore = async (): Promise<void> => {
      await trashedRow.getByRole('button', { name: 'Ações' }).click()
      await page.getByRole('menuitem', { name: 'Restaurar' }).click()
    }
    const r = await exerciseAlertDialog(
      page,
      openRestore,
      /^Restaurar .+ da lixeira\?$/,
      { leaveOpen: true },
    )
    const restore = waitApi(page, 'PATCH', /\/unarchive$/)
    await r.getByRole('button', { name: 'Confirmar' }).click()
    expect((await restore).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro restaurado.',
        }),
      )
      .toBeVisible()
    // Empty trash: the trash own empty state (rows-empty.tsx).
    await expect
      .soft(page.getByText('A lixeira está vazia').first())
      .toBeVisible()

    // Delete permanently: sends another one to the trash through the API and deletes it through the screen.
    await ok(await api.patch(`/tables/${t.slug}/rows/${t.rows[1]}/archive`))
    await page.reload()
    await waitHydrated(page)
    await page
      .getByTestId('table-row-0')
      .getByRole('button', { name: 'Ações' })
      .click()
    await page
      .getByRole('menuitem', { name: 'Excluir permanentemente' })
      .click()
    const del = page.getByTestId('delete-row-singular-dialog')
    await expect(del).toBeVisible()
    await expect
      .soft(del.getByText(/^Excluir .+ permanentemente\?$/))
      .toBeVisible()
    await expect
      .soft(del.getByTestId('permanent-delete-confirm'))
      .toBeDisabled()
    const ans = captchaAnswer(await del.getByText(/Quanto é/).innerText())
    await del.getByPlaceholder('Digite a resposta').fill(String(ans))
    const hard = waitApi(page, 'DELETE', /\/rows\/[0-9a-f]{24}$/)
    await del.getByTestId('permanent-delete-confirm').click()
    expect((await hard).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro excluído permanentemente.',
        }),
      )
      .toBeVisible()
    await expect.soft(alertDialog(page)).toHaveCount(0)
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()

    // Selection checkbox (_select column) checks and unchecks.
    const cb = page
      .getByRole('checkbox', { name: /^Selecionar registro / })
      .first()
    await cb.click()
    await expect.soft(cb).toBeChecked()
    await expect.soft(page).not.toHaveURL(/\/row\//)
    await cb.click()

    // A created field becomes a column with a coherent width (no F5 besides navigating back).
    await createField(api, t.slug, {
      name: 'Coluna Nova',
      type: 'TEXT_SHORT',
      permissions: PUB3,
    })
    await page.reload()
    await waitHydrated(page)
    const fresh = headerCell(page, 'coluna-nova')
    await expect.soft(fresh).toBeVisible({ timeout: 20_000 })
    expect
      .soft((await fresh.boundingBox())?.width ?? 0, 'coluna nova sem largura')
      .toBeGreaterThan(40)

    // Empty list: "Nenhum registro encontrado".
    await ok(await api.patch(`/tables/${t.slug}/rows/${t.rows[0]}/archive`))
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page.getByTestId('data-table').getByText('Nenhum registro encontrado'),
      )
      .toBeVisible()
    await a11y('view-list-vazia')

    // Base test: switches to Gallery and back through the selector; same URL; F5.
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Lista', style: 'LIST' },
      { label: 'Galeria', style: 'GALLERY' },
    )
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-VIEW-036 F-VIEW-037
test('VIEW-LIST-01d mobile: list as cards, Enter opens; draft with badge', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchList(api, 2)
  try {
    // Draft: POST .../rows/auto-save creates a record with draft status.
    await ok(
      await api.patch(`/tables/${t.slug}/rows/auto-save`, {
        data: { nome: 'Rascunho E2E' },
      }),
    )
    // List skeleton while the rows load (artificial delay on the listing).
    await page.route(/\/rows\/paginated/, async (route) => {
      await new Promise((r) => setTimeout(r, 1500))
      await route.continue()
    })
    await gotoTable(page, t.slug)
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible()
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.unroute(/\/rows\/paginated/)
    await expect
      .soft(page.getByTestId('table-list-view').getByText('Rascunho').first())
      .toBeVisible()

    await page.setViewportSize({ width: 375, height: 812 })
    const card = page.getByTestId('table-card-0')
    await expect(card).toBeVisible()
    await expect
      .soft(page.getByTestId('table-list-view').getByTestId('data-table'))
      .toBeHidden()
    await expect.soft(card.locator('dl')).toBeVisible()
    await expect
      .soft(
        card
          .locator('[data-slot="data-table-mobile-card-title"]')
          .getByTestId('row-open-link'),
        'titulo do card e o link do registro',
      )
      .toBeVisible()
    // The card title link is the keyboard stop of the card.
    await card.getByTestId('row-open-link').focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/row\/[0-9a-f]{24}/)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
