import { statePath } from './support/actors'
import { master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickOutside,
  exerciseDialogClose,
  force500,
  reopenIfClosed,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { alnum } from './support/env'
import { defined, typed } from './support/narrow'
import {
  ALL_FIELDS_SLUG,
  allowRowNoise,
  drop,
  dropRow,
  getRow,
  openNewRow,
  openRelationshipManagers,
  ownRow,
  reloadUntilShown,
  scratch,
  textbox,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * ROW-03 (docs/USER-FLOWS.md 2.14) — detail (`TC/row-detail.tsx`, `TC/row-detail-view.tsx`),
 * editing, "Relacionamentos" and "Grupos" tabs (FIELD_GROUP items: `TC/group-rows/*`).
 */
test.use({ storageState: statePath('master') })

// covers: F-ROW-002 F-ROW-006 F-ROW-010 F-ROW-012 F-ROW-026 F-ROW-031 F-ROW-036 F-ROW-037 F-ROW-038
// covers: F-ROW-052 F-ROW-053 F-REL-001 F-REL-002 F-REL-004 F-CELL-008
test('ROW-03 detail, edit three fields, save and re-edit', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const name = alnum('Detalhe')
  const id = await ownRow(api, name)
  try {
    // Opens from the list (last page: the new record sits at the end of the creation order).
    await openTable(page, ALL_FIELDS_SLUG)
    await page
      .getByRole('button', { name: 'Última página', exact: true })
      .click()
    await expect(page).toHaveURL(/page=/)
    const listUrl = page.url()
    const line = page
      .getByTestId('table-list-view')
      .locator('tbody tr', { hasText: name })
      .first()
    await expect(line).toBeVisible({ timeout: 20_000 })
    // The `row/` route loader fetches the preview; on F5 it runs on SSR (outside the page),
    // so the request is observed on client-side navigation from the list.
    const preview = page
      .waitForResponse(
        (r) => /\/rows\/preview/.test(r.url()) && r.url().includes(id),
        { timeout: 30_000 },
      )
      .catch(() => null)
    // "Ações" menu → Visualizar (no mode).
    await line.getByRole('button', { name: 'Ações' }).click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Editar' }))
      .toBeVisible()
    const tableGet = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${ALL_FIELDS_SLUG}$`),
    ).catch(() => null)
    const rowGet = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${ALL_FIELDS_SLUG}/rows/${id}$`),
    )
    await page.getByRole('menuitem', { name: 'Visualizar' }).click()
    // Record URL is row/$rowId since 02376b440 (row?_id= only redirects).
    await expect(page).toHaveURL(new RegExp(`/row/${id}`))
    expect.soft((await rowGet).ok()).toBe(true)
    await tableGet
    await expect(page.getByTestId('row-detail-page')).toBeVisible()
    await expect.soft(page.getByRole('heading', { name })).toBeVisible()
    await expect.soft(page).toHaveTitle(new RegExp(name))
    const view = page.getByTestId('row-detail-view')
    await expect.soft(view.getByText('detalhe@e2e.local')).toBeVisible()
    await a11y('row-detail-view')

    // "Alvo" relationship field (label in the detail term list): chips with a link; the
    // links table opens through "Gerenciar" (single side with 1 link → locked).
    await expect
      .soft(view.getByRole('term').filter({ hasText: /^Alvo$/ }))
      .toBeVisible()
    await expect
      .soft(
        view
          .locator('[data-slot="relationship-detail-field"]')
          .getByRole('link', { name: /Alvo 1/ }),
      )
      .toBeVisible()
    await openRelationshipManagers(page, view)
    const relTable = view.locator('[data-slot="relationship-rows-data-table"]')
    await expect
      .soft(relTable.getByRole('row', { name: /Alvo 1/ }))
      .toBeVisible()
    await expect
      .soft(relTable.getByRole('columnheader', { name: 'Ações' }))
      .toBeVisible()
    await expect
      .soft(
        relTable.getByRole('button', { name: 'Vincular existente' }).first(),
      )
      .toBeDisabled()
    await expect
      .soft(relTable.getByRole('button', { name: 'Criar novo' }).first())
      .toBeDisabled()
    // "Grupos" tab: FIELD_GROUP items.
    // The section title; the table's USER_GROUP "Grupos" field comes before with the same text.
    await expect
      .soft(view.getByText('Grupos', { exact: true }).last())
      .toBeVisible()
    await expect
      .soft(view.getByTestId('group-rows-table'))
      .toContainText('Item semeado')

    expect
      .soft(
        await preview,
        'GET /rows/preview?_id= no loader (pode ocorrer so no SSR)',
      )
      .toBeTruthy()

    // Edit.
    await page.getByTestId('row-edit-btn').click()
    await expect(page).toHaveURL(/\/edit$/)
    await expect(
      page.getByRole('heading', { name: 'Editar registro' }),
    ).toBeVisible()
    await expect.soft(textbox(page, 'Inteiro')).toHaveValue('10')
    await textbox(page, 'Inteiro').fill('20')
    await textbox(page, 'Email').fill('editado@e2e.local')
    await page.getByRole('textbox', { name: 'Longo' }).fill('longo depois')
    await page.keyboard.press('Tab')
    const put = waitApi(page, 'PUT', new RegExp(`/rows/${id}$`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect.soft((await put).ok()).toBe(true)
    await expect(page).toHaveURL(/\/row\/[0-9a-f]{24}$/)
    await expect
      .soft(
        page.getByTestId('row-detail-view').getByText('editado@e2e.local'),
        'detalhe reflete sem F5',
      )
      .toBeVisible()
    const saved = await getRow(api, ALL_FIELDS_SLUG, id)
    expect
      .soft([saved.inteiro, saved.email, saved.longo])
      .toEqual(['20', 'editado@e2e.local', 'longo depois'])
    // Re-editing shows the saved values.
    await page.getByTestId('row-edit-btn').click()
    await expect.soft(textbox(page, 'Inteiro')).toHaveValue('20')
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect(page).toHaveURL(/\/row\/[0-9a-f]{24}$/)
    // The edit URL directly.
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${id}/edit`)
    await waitHydrated(page)
    await expect
      .soft(page.getByRole('heading', { name: 'Editar registro' }))
      .toBeVisible()
    // Detail footer "Voltar" → list, with the previous page.
    await page.goto(listUrl)
    await waitHydrated(page)
    await page
      .getByTestId('table-list-view')
      .locator('tbody tr', { hasText: name })
      .first()
      .click()
    await expect(page.getByTestId('row-detail-view')).toBeVisible()
    await page
      .getByRole('button', { name: 'Voltar', exact: true })
      .last()
      .click()
    await expect(page).toHaveURL(new RegExp(`/tables/${ALL_FIELDS_SLUG}`))
    await expect
      .soft(page, '"Voltar" perde a pagina/filtro da lista')
      .toHaveURL(/page=/)
    await expect
      .soft(
        page
          .getByTestId('table-list-view')
          .locator('tbody tr', { hasText: 'editado@e2e.local' })
          .first(),
      )
      .toBeAttached()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, ALL_FIELDS_SLUG, id)
  }
})

// covers: F-GROW-001 F-GROW-002 F-GROW-003 F-GROW-004 F-GROW-005 F-GROW-006 F-GROW-007 F-GROW-008 F-GROW-009 F-GROW-010
// covers: F-CELL-014
test('ROW-03 groups on the detail: sheet routes/_private/tables/$slug/-components/group-rows/group-row-form-dialog.tsx add, edit, remove and manage fields', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const name = alnum('Grupo')
  const id = await ownRow(api, name)
  try {
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${id}`)
    await waitHydrated(page)
    const box = page.getByTestId('group-rows-table')
    await expect(box).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(box.getByRole('columnheader', { name: 'Descricao' }))
      .toBeVisible()
    await expect.soft(page.getByTestId('pagination').last()).toBeVisible()

    // Add item (sheet): Cancel, Esc and outside click close.
    const add = box.getByRole('button', { name: 'Adicionar item' })
    const sheet = page.getByTestId('group-row-form-dialog')
    await exerciseDialogClose(page, () => add.click(), 'Adicionar item')
    await add.click()
    await sheet.getByRole('textbox', { name: 'Descricao' }).fill('Item novo')
    await sheet.getByRole('textbox', { name: 'Quantidade' }).fill('3')
    const post = waitApi(page, 'POST', new RegExp(`/rows/${id}/groups/itens$`))
    await page.getByTestId('group-row-submit-btn').click()
    expect.soft((await post).ok()).toBe(true)
    await expect
      .soft(page.locator('[data-sonner-toast]', { hasText: 'Item criado' }))
      .toBeVisible()
    await expect.soft(sheet).toBeHidden()
    await expect
      .soft(
        box.getByRole('row', { name: /Item novo/ }),
        'item novo na tabela sem F5',
      )
      .toBeVisible()
    // If the sheet stayed open / the list did not update (findings above), F5 to continue to edit/remove.
    await reloadUntilShown(
      page,
      box.getByRole('row', { name: /Item novo/ }),
      'item criado (POST ok) nao aparece nem apos F5',
    )

    // Edit (click on the row): Cancel, Esc and outside click close; then Save.
    await exerciseDialogClose(
      page,
      () => box.getByRole('row', { name: /Item novo/ }).click(),
      'Editar item',
    )
    await box.getByRole('row', { name: /Item novo/ }).click()
    await expect(
      sheet.getByRole('heading', { name: 'Editar item' }),
    ).toBeVisible()
    await sheet.getByRole('textbox', { name: 'Descricao' }).fill('Item editado')
    const patch = waitApi(
      page,
      'PATCH',
      new RegExp(`/rows/${id}/groups/itens/[^/]+$`),
    )
    await page.getByTestId('group-row-submit-btn').click()
    expect.soft((await patch).ok()).toBe(true)
    await expect
      .soft(page.locator('[data-sonner-toast]', { hasText: 'Item atualizado' }))
      .toBeVisible()
    await expect
      .soft(
        box.getByRole('row', { name: /Item editado/ }),
        'item editado na tabela sem F5',
      )
      .toBeVisible()
    await reloadUntilShown(
      page,
      box.getByRole('row', { name: /Item editado/ }),
      'item editado (PATCH ok) nao aparece nem apos F5',
    )

    // Remove (AlertDialog).
    const row = box.getByRole('row', { name: /Item editado/ })
    const openDel = async (): Promise<void> => {
      await row.getByRole('button').last().click()
    }
    const del = page.getByRole('alertdialog', { name: 'Remover este item?' })
    await openDel()
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText(
        'O item sai do grupo de campos. Essa ação não pode ser desfeita.',
      )
    await page.keyboard.press('Escape')
    await expect
      .soft(del, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    // If Esc closed it, reopen: the outside click needs an open dialog to count.
    await reopenIfClosed(del, openDel)
    await clickOutside(page)
    // A dismiss flips the popup to `data-closed` in the click handler, before the exit
    // animation: readable right away, no fixed wait.
    await expect
      .soft(del, 'AlertDialog fechou no clique fora')
      .not.toHaveAttribute('data-closed')
    await expect.soft(del, 'AlertDialog fechou no clique fora').toBeVisible()
    await reopenIfClosed(del, openDel)
    await del.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(del).toBeHidden()
    await openDel()
    const delReq = waitApi(
      page,
      'DELETE',
      new RegExp(`/rows/${id}/groups/itens/[^/]+$`),
    )
    await page.getByTestId('group-row-delete-btn').click()
    expect.soft((await delReq).ok()).toBe(true)
    await expect
      .soft(page.locator('[data-sonner-toast]', { hasText: 'Item removido' }))
      .toBeVisible()
    await expect
      .soft(box.getByRole('row', { name: /Item editado/ }))
      .toHaveCount(0)

    // Manage group fields (UPDATE_FIELD).
    const openMg = (): Promise<void> =>
      box.getByRole('button', { name: 'Gerenciar campos' }).click()
    await exerciseDialogClose(page, openMg, /Gerenciar campos - /, {
      cancel: null,
    })
    await openMg()
    const mg = page.getByRole('dialog', { name: /Gerenciar campos - / })
    await expect(mg).toBeVisible()
    await expect.soft(mg.getByRole('tab', { name: 'Lista' })).toBeVisible()
    await expect
      .soft(mg.getByRole('tab', { name: 'Formulários' }))
      .toBeVisible()
    await expect.soft(mg.getByRole('tab', { name: /Lixeira/ })).toBeVisible()
    // Main action: hide "Quantidade" on the group list (column disappears) and show it back.
    const qtd = mg
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'Arrastar campo' }) })
      .filter({ hasText: 'Quantidade' })
      .last()
    for (const [btn, visible] of [
      ['Ocultar campo', false],
      ['Mostrar campo', true],
    ] as const) {
      const put = page.waitForResponse(
        (r) =>
          r.request().method() !== 'GET' && /\/fields\/[^/]+/.test(r.url()),
      )
      await qtd.getByRole('button', { name: btn }).click()
      expect.soft((await put).ok(), `${btn} no grupo`).toBe(true)
      await expect
        .soft(
          page
            .locator('[data-sonner-toast]', {
              hasText: 'Campo atualizado com sucesso',
            })
            .first(),
        )
        .toBeVisible()
      // `includeHidden`: with the modal sheet open the table behind leaves the accessibility
      // tree, and without this "Ocultar" passed with no effect and "Mostrar" never found the column.
      await expect
        .soft(
          box.getByRole('columnheader', {
            name: 'Quantidade',
            includeHidden: true,
          }),
          `coluna apos ${btn}`,
        )
        .toHaveCount(Number(visible))
    }
    await mg.getByRole('tab', { name: 'Formulários' }).click()
    await expect.soft(mg.getByText('Descricao').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.soft(mg).toBeHidden()
    // Group cell on the LIST: "N item/itens".
    const saved = await getRow(api, ALL_FIELDS_SLUG, id)
    expect.soft(Array.isArray(saved.itens)).toBe(true)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, ALL_FIELDS_SLUG, id)
  }
})

// covers: F-GROW-011 F-GROW-012 F-GROW-013 F-GROW-014 F-ROW-024
test('ROW-03 groups on the edit form: routes/_private/tables/$slug/-components/group-rows/group-rows-inline.tsx add inline item and remove', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const name = alnum('Inline')
  const id = await ownRow(api, name)
  try {
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${id}/edit`)
    await waitHydrated(page)
    const inline = page.getByTestId('group-rows-inline')
    await expect(inline).toBeVisible({ timeout: 30_000 })
    await expect.soft(inline.getByText(/^Item 1(?!\d)/)).toBeVisible()
    await inline.getByRole('button', { name: 'Adicionar item' }).click()
    await expect(inline.getByText(/^Item 2(?!\d)/)).toBeVisible()
    const post = waitApi(page, 'POST', new RegExp(`/rows/${id}/groups/itens$`))
    const card2 = inline
      .locator('div', { has: page.getByText(/^Item 2(?!\d)/) })
      .filter({ has: page.getByRole('textbox') })
      .last()
    await card2.getByPlaceholder('Digite descricao').fill('Inline novo')
    expect
      .soft((await post).ok(), 'card novo cria o item por auto-save')
      .toBe(true)
    // Remove item 2 (AlertDialog).
    await inline.getByRole('button', { name: 'Remover o item 2' }).click()
    const dlg = page.getByRole('alertdialog', { name: 'Remover o item 2?' })
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText('O item sai do registro e não vai para a lixeira.')
    await page.keyboard.press('Escape')
    await expect
      .soft(dlg, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    await reopenIfClosed(dlg, () =>
      inline.getByRole('button', { name: 'Remover o item 2' }).click(),
    )
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/rows/${id}/groups/itens/[^/]+$`),
    )
    await dlg.getByRole('button', { name: 'Remover' }).click()
    expect.soft((await del).ok()).toBe(true)
    await expect.soft(inline.getByText(/^Item 2(?!\d)/)).toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, ALL_FIELDS_SLUG, id)
  }
})

// covers: F-ROW-015
test('ROW-03a clearing a field with a default value and saving stores empty, not the default', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Padrao', [
    { name: 'Padrao', type: 'TEXT_SHORT', defaultValue: 'ValorPadrao' },
  ])
  try {
    await openNewRow(page, t.slug)
    // No eager-create: the draft is born on the first auto-save.
    const draft = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/rows/auto-save$`),
    )
    await expect.soft(textbox(page, 'Padrao')).toHaveValue('ValorPadrao')
    await textbox(page, 'Nome (obrigatório)').fill(alnum('Limpo'))
    await textbox(page, 'Padrao').fill('')
    await page.keyboard.press('Tab')
    const id = typed<{ _id: string }>(await (await draft).json())._id
    const put = waitApi(page, 'PUT', new RegExp(`/rows/${id}$`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect.soft((await put).ok()).toBe(true)
    const saved = await getRow(api, t.slug, id)
    expect
      .soft(saved.padrao ?? '', 'campo limpo voltou ao valor padrao')
      .not.toBe('ValorPadrao')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-ROW-009
// FE-138: a record 404 is "Pagina nao encontrada" without "Tentar novamente" (retrying
// repeated the same 404); the `LoadError` with "Tentar novamente" stayed for the error that may go away (5xx).
test('ROW-03b unknown id shows "Página não encontrada"; 5xx shows a handled error with "Tentar novamente"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'http', status: 404 })
  errors.allow({ kind: 'http', status: 400 })
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({
    kind: 'error-screen',
    text: /Página não encontrada|Houve um problema/,
  })
  await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/000000000000000000000000`)
  await waitHydrated(page)
  await expect(page.getByTestId('route-not-found-page')).toBeVisible({
    timeout: 40_000,
  })
  await expect
    .soft(page.getByRole('button', { name: 'Tentar novamente' }))
    .toHaveCount(0)
  await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)

  // 5xx on the record GET: handled error and "Tentar novamente" refetches.
  const api = await master()
  const id = await ownRow(api, alnum('Erro'))
  try {
    await force500(
      page,
      new RegExp(`/tables/${ALL_FIELDS_SLUG}/rows/${id}$`),
      'GET',
    )
    await page.goto(`/tables/${ALL_FIELDS_SLUG}/row/${id}`)
    await waitHydrated(page)
    await expect(page.getByTestId('load-error-page')).toBeVisible({
      timeout: 40_000,
    })
    await expect
      .soft(page.getByText('Houve um erro ao buscar dados do registro'))
      .toBeVisible()
    await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
    const again = page
      .waitForResponse((r) => r.url().includes(id), { timeout: 20_000 })
      .catch(() => null)
    await page
      .getByTestId('load-error-page')
      .getByRole('button', { name: 'Tentar novamente' })
      .click()
    expect.soft(await again, '"Tentar novamente" refaz a consulta').toBeTruthy()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await dropRow(api, ALL_FIELDS_SLUG, id)
  }
})

// covers: F-ROW-008 F-ROW-013 F-ROW-031
test('ROW-03c t-viewer does not see "Editar"; editing by URL gives access denied; private table denies the record', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const s = seed()
  const viewer = await browser.newContext({
    storageState: statePath('t-viewer'),
  })
  const vp = await viewer.newPage()
  const reg = await browser.newContext({
    storageState: statePath('registered'),
  })
  const rp = await reg.newPage()
  try {
    const rowId = defined(s.tables['e2e-membros']).rows[0]
    await vp.goto(`/tables/e2e-membros/row/${rowId}`)
    await waitHydrated(vp)
    await expect(vp.getByTestId('row-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(vp.getByTestId('row-edit-btn')).toHaveCount(0)
    await expect
      .soft(vp.getByRole('button', { name: 'Enviar para lixeira' }))
      .toHaveCount(0)
    await vp.goto(`/tables/e2e-membros/row/${rowId}/edit`)
    await waitHydrated(vp)
    await expect
      .soft(vp.getByTestId('access-denied-page'))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(vp.getByText('Você não tem permissão para acessar esta página.'))
      .toBeVisible()
    // Record of a private table for a non-member: 404 like a missing one (backend.md 4.6).
    const priv = defined(s.tables['e2e-privada']).rows[0]
    await rp.goto(`/tables/e2e-privada/row/${priv}`)
    await waitHydrated(rp)
    await expect
      .soft(rp.getByTestId('route-not-found-page'))
      .toBeVisible({ timeout: 40_000 })
    // Uniform 404 since baadd5d2c: the page says "not found", never "private" (no slug leak).
    await expect
      .soft(rp.getByRole('heading', { name: 'Página não encontrada' }))
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await viewer.close()
    await reg.close()
  }
})
