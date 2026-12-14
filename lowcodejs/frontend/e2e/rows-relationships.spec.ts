import type { Locator } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { master } from './support/api'
import type { TableDoc } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickIfVisible,
  clickOutside,
  countRequests,
  exerciseDialogClose,
  nextFrame,
  pickComboOption,
  reopenIfClosed,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { WS_A, alnum } from './support/env'
import { scopeExtension } from './support/extensions'
import { defined, typed } from './support/narrow'
import {
  allowRowNoise,
  card,
  createAlnumRows,
  createRow,
  drop,
  dropRow,
  fieldGroupByLabel,
  getRow,
  link,
  openDetail,
  openRelationshipManagers,
  putTable,
  relTable,
  scratch,
  scratchRelation,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

type RelationshipRef = {
  table: { _id: string; slug: string }
  field: { _id: string; slug: string }
  order: string
  mirror: { multiple: boolean; visible: boolean }
}

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * ROW-06 (docs/USER-FLOWS.md 2.14) — N:N relationships in "manage" mode (links table
 * on the detail, "Vincular existente"/"Adicionar item" sheets, inline repeater
 * on the form). Disposable tables: source (`ligados`) → target.
 */
test.use({ storageState: statePath('master') })

// covers: F-ROW-036 F-REL-001 F-REL-002 F-REL-004 F-REL-005 F-REL-006 F-REL-007 F-REL-008 F-REL-009 F-REL-010
// covers: F-REL-011 F-REL-012 F-REL-013 F-REL-014 F-CELL-007
test('ROW-06 links table on the detail: link 3, unlink, create new, edit — form routes/_private/tables/$slug/-components/relationship-management/relationship-item-sheet.tsx', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    const targets = await createAlnumRows(api, rel.target.slug, 4, 'Tgt')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    await openDetail(page, rel.source.slug, defined(src))
    const table = relTable(page)
    await expect
      .soft(
        table.getByText(
          'Nenhum item vinculado. Use "Vincular existente" ou "Criar novo".',
        ),
      )
      .toBeVisible()

    // "Vincular existente" sheet: debounced search and "Vincular" per row.
    const openSheet = async (): Promise<Locator> => {
      await table.getByRole('button', { name: 'Vincular existente' }).click()
      const s = page.getByRole('dialog', { name: 'Vincular existente' })
      await expect(s).toBeVisible()
      return s
    }
    // 0.12: no Cancel button; Esc and outside click close.
    await exerciseDialogClose(page, openSheet, 'Vincular existente', {
      cancel: null,
    })
    const sheet = await openSheet()
    await a11y('row-link-existing')
    const search = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${rel.target.slug}/rows/paginated$`),
    )
    await sheet.getByPlaceholder('Buscar…').fill('Tgt')
    expect.soft((await search).url()).toContain('search=Tgt')
    for (const n of [1, 2, 3]) {
      const row = sheet.getByRole('row', { name: new RegExp(`Tgt${n}`) })
      const post = waitApi(page, 'POST', /\/relationships\/[^/]+\/links$/)
      await row.getByRole('button', { name: 'Vincular' }).click()
      expect.soft((await post).status()).toBe(201)
      await expect
        .soft(
          row.getByRole('button', { name: 'Vincular' }),
          `Tgt${n} ja vinculado ainda oferece "Vincular" (sem invalidacao)`,
        )
        .toHaveCount(0)
    }
    await sheet.getByPlaceholder('Buscar…').fill('nada-disso-existe')
    await expect
      .soft(sheet.getByText('Nenhum registro encontrado'))
      .toBeVisible()
    await page.keyboard.press('Escape')
    for (const n of [1, 2, 3]) {
      await expect
        .soft(
          table.getByRole('row', { name: new RegExp(`Tgt${n}`) }),
          `Tgt${n} vinculado nao aparece sem F5 (relationship-select-existing-sheet.tsx:136-146)`,
        )
        .toBeVisible()
    }
    await page.reload()
    await waitHydrated(page)
    // The managers start collapsed: "Gerenciar" opens the table again after the reload.
    await openRelationshipManagers(page)
    for (const n of [1, 2, 3])
      await expect(
        table.getByRole('row', { name: new RegExp(`Tgt${n}`) }),
      ).toBeVisible({ timeout: 20_000 })

    // Unlink (AlertDialog).
    const row3 = table.getByRole('row', { name: /Tgt3/ })
    const dlg = page.getByRole('alertdialog', {
      name: 'Desvincular este registro?',
    })
    await row3.getByRole('button', { name: 'Remover vínculo' }).click()
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText(
        'O registro continua existindo; some apenas o vínculo com este.',
      )
    await page.keyboard.press('Escape')
    await expect
      .soft(dlg, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    await reopenIfClosed(dlg, () =>
      row3.getByRole('button', { name: 'Remover vínculo' }).click(),
    )
    await clickOutside(page)
    // A dismiss flips the popup to `data-closed` in the click handler, before the exit
    // animation: readable right away, no fixed wait.
    await expect
      .soft(dlg, 'AlertDialog fechou no clique fora')
      .not.toHaveAttribute('data-closed')
    await expect.soft(dlg, 'AlertDialog fechou no clique fora').toBeVisible()
    await reopenIfClosed(dlg, () =>
      row3.getByRole('button', { name: 'Remover vínculo' }).click(),
    )
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(dlg).toBeHidden()
    await row3.getByRole('button', { name: 'Remover vínculo' }).click()
    const del = waitApi(page, 'DELETE', /\/links\/[^/]+$/)
    await dlg.getByRole('button', { name: 'Desvincular' }).click()
    expect.soft((await del).ok()).toBe(true)
    await expect
      .soft(
        row3,
        'desvinculado continua na lista sem F5 (relationship-rows-data-table.tsx:141-156)',
      )
      .toHaveCount(0)

    // Create new ("Adicionar item" sheet).
    const item = page.getByRole('dialog', { name: 'Adicionar item' })
    await exerciseDialogClose(
      page,
      () => table.getByRole('button', { name: 'Criar novo' }).click(),
      'Adicionar item',
    )
    await table.getByRole('button', { name: 'Criar novo' }).click()
    await item.getByRole('button', { name: 'Criar' }).click()
    await expect.soft(item.getByText('Nome é obrigatório')).toBeVisible()
    await item
      .getByRole('textbox', { name: 'Nome (obrigatório)' })
      .fill('CriadoNoSheet')
    await item.getByRole('textbox', { name: 'Codigo' }).fill('C1')
    const createdRow = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${rel.target.slug}/rows$`),
    )
    const createdLink = waitApi(page, 'POST', /\/links$/)
    await item.getByRole('button', { name: 'Criar' }).click()
    expect.soft((await createdRow).status()).toBe(201)
    expect.soft((await createdLink).status()).toBe(201)
    await expect.soft(item).toBeHidden()
    await expect
      .soft(
        table.getByRole('row', { name: /CriadoNoSheet/ }),
        'criado + vinculado aparece sem F5',
      )
      .toBeVisible()

    // Edit linked (click on the row → "Editar item" → Save).
    await page.reload()
    await waitHydrated(page)
    await openRelationshipManagers(page)
    await exerciseDialogClose(
      page,
      () => table.getByRole('row', { name: /Tgt1/ }).click(),
      'Editar item',
    )
    await table.getByRole('row', { name: /Tgt1/ }).click()
    const edit = page.getByRole('dialog', { name: 'Editar item' })
    await expect(edit).toBeVisible()
    await edit.getByRole('textbox', { name: 'Codigo' }).fill('EDITADO')
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${rel.target.slug}/rows/${targets[0]}$`),
    )
    await edit.getByRole('button', { name: 'Salvar' }).click()
    expect.soft((await put).ok()).toBe(true)
    await expect.soft(edit).toBeHidden()
    expect
      .soft((await getRow(api, rel.target.slug, defined(targets[0]))).codigo)
      .toBe('EDITADO')

    // The inverse side (mirror) on the target shows the link.
    await page.goto(`/tables/${rel.target.slug}/row/${targets[0]}`)
    await waitHydrated(page)
    await openRelationshipManagers(page)
    await expect
      .soft(
        relTable(page).getByRole('row', { name: /Src1/ }),
        'espelho mostra o vinculo',
      )
      .toBeVisible({ timeout: 30_000 })
    // Cell on the source LIST: N:N manage → "N registros" badge.
    await page.goto(`/tables/${rel.source.slug}`)
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('relationship-cell').first())
      .toContainText(/\d+ registros?/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

// covers: F-ROW-025 F-REL-015 F-REL-016 F-REL-017 F-REL-018 F-REL-019 F-REL-020 F-REL-021 F-REL-022
test('ROW-06 inline repeater on the form: routes/_private/tables/$slug/-components/relationship-management/relationship-rows-inline.tsx reorder, edit card, create and remove', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    const targets = await createAlnumRows(api, rel.target.slug, 3, 'Inl')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Pai')
    for (const t of targets) await link(api, rel, defined(src), t)
    await page.goto(`/tables/${rel.source.slug}/row/${src}/edit`)
    await waitHydrated(page)
    const inline = page.getByTestId('relationship-rows-inline')
    await expect(inline).toBeVisible({ timeout: 30_000 })
    for (const n of [1, 2, 3])
      await expect(card(inline, n)).toBeVisible({ timeout: 20_000 })
    await expect
      .soft(card(inline, 3).getByPlaceholder('Digite nome'))
      .toHaveValue('Inl3')

    // Reorder by keyboard (dnd-kit): 3rd to the top.
    const reorder = waitApi(page, 'PATCH', /\/links\/reorder$/)
    const handle = card(inline, 3).getByRole('button', { name: 'Reordenar' })
    await handle.focus()
    // At a keyboard user's pace: dnd-kit measures the target one frame after each
    // key, and two back-to-back arrows moved only one slot (the 3rd landed in the middle, not at the top).
    for (const key of ['Space', 'ArrowUp', 'ArrowUp', 'Space']) {
      await page.keyboard.press(key)
      await nextFrame(page)
      await nextFrame(page)
    }
    const body = typed<{ items: Array<{ linkId: string; order: number }> }>(
      (await reorder).request().postDataJSON(),
    )
    expect.soft(body.items.map((i) => i.order)).toEqual([0, 1, 2])
    await expect
      .soft(card(inline, 1).getByPlaceholder('Digite nome'))
      .toHaveValue('Inl3')

    // Existing card: auto-save per change → PUT on the related record.
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${rel.target.slug}/rows/`),
    )
    await card(inline, 2).getByPlaceholder('Digite codigo').fill('MUDOU')
    expect.soft((await put).ok()).toBe(true)

    // "Criar novo": the draft card creates (POST row + POST link) when the required fields are filled.
    await inline.getByRole('button', { name: 'Criar novo' }).click()
    await expect(card(inline, 4)).toBeVisible()
    const cRow = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${rel.target.slug}/rows$`),
    )
    const cLink = waitApi(page, 'POST', /\/links$/)
    await card(inline, 4).getByPlaceholder('Digite nome').fill('NovoInline')
    expect.soft((await cRow).status()).toBe(201)
    expect.soft((await cLink).status()).toBe(201)

    // Remove in the repeater: no confirmation.
    const del = waitApi(page, 'DELETE', /\/links\/[^/]+$/)
    await card(inline, 1)
      .getByRole('button', { name: 'Remover vínculo' })
      .click()
    expect.soft((await del).ok()).toBe(true)
    await expect
      .soft(
        inline.getByPlaceholder('Digite nome').first(),
        'lista inline nao atualiza apos desvincular (relationship-rows-inline.tsx:207-218)',
      )
      .not.toHaveValue('Inl3')

    // The repeater "Vincular existente" opens the same sheet.
    await inline.getByRole('button', { name: 'Vincular existente' }).click()
    await expect
      .soft(page.getByRole('dialog', { name: 'Vincular existente' }))
      .toBeVisible()
    await page.keyboard.press('Escape')

    // Repeater pagination (> 10 links): "1 / 2", "Próxima", "Anterior".
    const more = await createAlnumRows(api, rel.target.slug, 9, 'Pag')
    for (const t of more) await link(api, rel, defined(src), t)
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(inline.getByText('1 / 2'))
      .toBeVisible({ timeout: 20_000 })
    await inline.getByRole('button', { name: 'Próxima' }).click()
    await expect.soft(inline.getByText('2 / 2')).toBeVisible()
    await expect
      .soft(
        inline.getByRole('button', { name: 'Reordenar' }),
        'sem reordenar com mais de uma pagina',
      )
      .toHaveCount(0)
    await inline.getByRole('button', { name: 'Anterior' }).click()
    await expect.soft(inline.getByText('1 / 2')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

test('ROW-06a linking through the sheet updates the links list without F5', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    await createAlnumRows(api, rel.target.slug, 1, 'Sem')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    await openDetail(page, rel.source.slug, defined(src))
    await relTable(page)
      .getByRole('button', { name: 'Vincular existente' })
      .click()
    const sheet = page.getByRole('dialog', { name: 'Vincular existente' })
    await sheet
      .getByRole('row', { name: /Sem1/ })
      .getByRole('button', { name: 'Vincular' })
      .click()
    await page.keyboard.press('Escape')
    await expect
      .soft(
        relTable(page).getByRole('row', { name: /Sem1/ }),
        'nenhum handler invalida a query de links',
      )
      .toBeVisible({ timeout: 5_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

test('ROW-06b unlink: the dialog waits for the response and only the button of the link in progress disables', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    const targets = await createAlnumRows(api, rel.target.slug, 2, 'Dv')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    for (const t of targets) await link(api, rel, defined(src), t)
    await openDetail(page, rel.source.slug, defined(src))
    await page.route(
      (u) => /\/links\/[^/]+$/.test(u.pathname),
      async (route) => {
        if (route.request().method() === 'DELETE')
          await new Promise((r) => setTimeout(r, 2_500))
        await route.continue()
      },
    )
    await relTable(page)
      .getByRole('row', { name: /Dv1/ })
      .getByRole('button', { name: 'Remover vínculo' })
      .click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Desvincular este registro?',
    })
    await dlg.getByRole('button', { name: 'Desvincular' }).click()
    await expect
      .soft(
        dlg,
        'dialog fecha antes da resposta (relationship-rows-data-table.tsx:433-436)',
      )
      .toBeVisible()
    await expect
      .soft(
        relTable(page)
          .getByRole('row', { name: /Dv2/ })
          .getByRole('button', { name: 'Remover vínculo' }),
        'todos os botoes de desvincular desabilitam juntos',
      )
      .toBeEnabled()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

test('ROW-06c 5xx when linking the created one: toast and the item sheet does not get stuck', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'toast-error' })
  try {
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    await openDetail(page, rel.source.slug, defined(src))
    await page.route(
      (u) => /\/relationships\/[^/]+\/links$/.test(u.pathname),
      async (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        await route.fulfill({
          status: 500,
          json: { message: 'Erro forçado pelo teste', code: 'E2E_FORCED' },
        })
      },
    )
    await relTable(page).getByRole('button', { name: 'Criar novo' }).click()
    const item = page.getByRole('dialog', { name: 'Adicionar item' })
    await item
      .getByRole('textbox', { name: 'Nome (obrigatório)' })
      .fill('Falha5xx')
    await item.getByRole('button', { name: 'Criar' }).click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]', {
          hasText: 'Não foi possível vincular o registro',
        }),
      )
      .toBeVisible()
    // If open after the error, Cancel must close it; if already closed, it stays closed.
    await clickIfVisible(item.getByRole('button', { name: 'Cancelar' }))
    await expect
      .soft(
        item,
        'sheet de item presa aberta depois do erro (relationship-item-sheet.tsx:236-245)',
      )
      .toBeHidden()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

test('ROW-06d cardinality 1 side with a link: "Vincular existente" and "Criar novo" locked', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  // Own records: the seeded rows of e2e-todos-campos are deleted by other specs.
  const api = await master()
  const nameValue = alnum('Card')
  const { _id: alvoId } = await createRow(api, 'e2e-alvo', {
    nome: nameValue,
    codigo: nameValue,
  })
  let rowId: string | undefined
  try {
    rowId = (
      await createRow(api, 'e2e-todos-campos', {
        nome: nameValue,
        texto: nameValue,
        alvo: [alvoId],
      })
    )._id
    await openDetail(page, 'e2e-todos-campos', rowId)
    const table = relTable(page)
    await expect(table.getByRole('row').nth(1)).toBeVisible()
    await expect
      .soft(table.getByRole('button', { name: 'Vincular existente' }).first())
      .toBeDisabled()
    await expect
      .soft(table.getByRole('button', { name: 'Criar novo' }).first())
      .toBeDisabled()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, 'e2e-todos-campos', rowId)
    await dropRow(api, 'e2e-alvo', alvoId)
  }
})

test('ROW-06e required field: unlinking the last link in the repeater warns "Campo obrigatório"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api, { required: true })
  errors.allow({ kind: 'toast-error', text: /Campo obrigatório/ })
  try {
    const [t1] = await createAlnumRows(api, rel.target.slug, 1, 'Ob')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    await link(api, rel, defined(src), defined(t1))
    await page.goto(`/tables/${rel.source.slug}/row/${src}/edit`)
    await waitHydrated(page)
    const inline = page.getByTestId('relationship-rows-inline')
    await expect(card(inline, 1)).toBeVisible({ timeout: 30_000 })
    const dels = countRequests(page, 'DELETE', /\/links\//)
    await card(inline, 1)
      .getByRole('button', { name: 'Remover vínculo' })
      .click()
    const t = page.locator('[data-sonner-toast][data-type="error"]', {
      hasText: 'Campo obrigatório',
    })
    await expect(t).toBeVisible()
    await expect
      .soft(t)
      .toContainText('Vincule outro registro antes de desvincular este.')
    expect.soft(dels()).toBe(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

test('ROW-06f anonymous on a public form without a saved record: "Salve o registro para adicionar"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  const ctx = await browser.newContext({ storageState: ANON })
  const page = await ctx.newPage()
  try {
    await putTable(api, rel.source.slug, {
      permissions: {
        ...rel.source.permissions,
        VIEW_TABLE: { kind: 'PUBLIC', group: null },
        VIEW_ROW: { kind: 'PUBLIC', group: null },
        CREATE_ROW: { kind: 'PUBLIC', group: null },
      },
    })
    await page.goto(`/w/${WS_A}/tables/${rel.source.slug}/row/new`)
    await waitHydrated(page)
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByText('Salve o registro para adicionar ligados.'),
        'anonimo sem registro deveria ver o aviso (o form sempre passa onEnsureParentRow)',
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

// covers: F-REL-003
test('ROW-06g links beyond the 1st page show the values (not "-")', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    const targets = await createAlnumRows(api, rel.target.slug, 12, 'Pg')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    for (const t of targets) await link(api, rel, defined(src), t)
    await openDetail(page, rel.source.slug, defined(src))
    const table = relTable(page)
    await expect(table.getByTestId('pagination')).toBeVisible({
      timeout: 20_000,
    })
    await table.getByRole('button', { name: 'Próxima página' }).click()
    const firstCell = table.locator('tbody tr').first().locator('td').first()
    await expect(firstCell).toBeVisible()
    await expect
      .soft(
        firstCell,
        'vinculo da pagina 2 renderiza "-" (relationship-rows-data-table.tsx:105-125)',
      )
      .not.toHaveText('-')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
  }
})

// covers: F-RFLD-021 F-RFLD-022
test('ROW-06h cascade relationship (cascade-dropdown plugin): loads config, child depends on the parent', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const estados = await scratch(api, 'Estados', [])
  const eName = defined(estados.fields.find((f) => f.slug === 'nome'))
  // N:1 (multiple mirror): several cities/entries per state. A non-multiple mirror is 1:1 on
  // both databases, and the combobox starts excluding the state already used by another record.
  const relTo = (t: TableDoc, f: { _id: string }): RelationshipRef => ({
    table: { _id: t._id, slug: t.slug },
    field: { _id: f._id, slug: 'nome' },
    order: 'asc',
    mirror: { multiple: true, visible: false },
  })
  const cidades = await scratch(api, 'Cidades', [
    {
      name: 'Estado',
      type: 'RELATIONSHIP',
      relationship: relTo(estados, eName),
    },
  ])
  const cName = defined(cidades.fields.find((f) => f.slug === 'nome'))
  const registration = await scratch(api, 'Cadastro', [
    {
      name: 'Estado',
      type: 'RELATIONSHIP',
      relationship: relTo(estados, eName),
    },
    {
      name: 'Cidade',
      type: 'RELATIONSHIP',
      relationship: relTo(cidades, cName),
    },
  ])
  const restore = await scopeExtension(api, 'cascade-dropdown', [])
  try {
    const para = (await createRow(api, estados.slug, { nome: 'Para' }))._id
    const amapa = (await createRow(api, estados.slug, { nome: 'Amapa' }))._id
    await createRow(api, cidades.slug, { nome: 'Belem', estado: [para] })
    await createRow(api, cidades.slug, { nome: 'Macapa', estado: [amapa] })
    const kEstado = defined(
      registration.fields.find((f) => f.slug === 'estado'),
    )
    const kCidade = defined(
      registration.fields.find((f) => f.slug === 'cidade'),
    )
    const cEstado = defined(cidades.fields.find((f) => f.slug === 'estado'))
    const put = await api.put(
      `/plugins/cascade-dropdown/tables/${registration.slug}/fields/${kCidade._id}/config`,
      {
        data: {
          sourceTableId: cidades._id,
          sourceTableSlug: cidades.slug,
          parentFieldId: kEstado._id,
          parentFieldSlug: 'estado',
          childFieldId: cEstado._id,
          childFieldSlug: 'estado',
          enabled: true,
        },
      },
    )
    expect(put.ok(), await put.text()).toBe(true)
    // Config demorando: "Carregando configuração…".
    await page.route(
      (u) =>
        /\/plugins\/cascade-dropdown\/tables\/.+\/config$/.test(u.pathname),
      async (route) => {
        await new Promise((r) => setTimeout(r, 2_000))
        await route.continue()
      },
    )
    await openTable(page, registration.slug)
    await page.getByRole('link', { name: 'Registro', exact: true }).click()
    await expect
      .soft(page.getByText('Carregando configuração…').first())
      .toBeVisible()
    const cascade = page.getByTestId('table-row-relationship-cascade')
    await expect(cascade).toBeVisible({ timeout: 20_000 })
    const child = cascade.getByRole('combobox')
    await expect.soft(child, 'sem pai: desabilitado').toBeDisabled()
    await expect
      .soft(child)
      .toHaveAttribute('placeholder', /^Selecione .+ primeiro$/)
    // The child options may load as soon as the parent is picked (or only on open): wait from
    // before the pick so either moment is caught.
    const opts = waitApi(
      page,
      'GET',
      /\/plugins\/cascade-dropdown\/source\/.+\/child-options$/,
    )
    await pickComboOption(page, 'Selecione estado', 'Para')
    await expect(child).toBeEnabled()
    await expect.soft(child).toHaveAttribute('placeholder', 'Selecione cidade')
    await child.click()
    expect.soft((await opts).url()).toContain(`parentValue=${para}`)
    await expect.soft(page.getByRole('option', { name: 'Belem' })).toBeVisible()
    await expect
      .soft(
        page.getByRole('option', { name: 'Macapa' }),
        'filho filtrado pelo pai',
      )
      .toHaveCount(0)
    await page.getByRole('option', { name: 'Belem' }).click()
    // Switching the parent clears the child.
    // Once the parent is picked, the combobox accessible name is the chosen label ("Para").
    await pickComboOption(page, 'Para', 'Amapa')
    await expect
      .soft(child, 'trocar o pai limpa o filho')
      .toHaveAttribute('placeholder', 'Selecione cidade')
    await expect.soft(child).toHaveValue('')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await restore()
    await drop(api, registration.slug)
    await drop(api, cidades.slug)
    await drop(api, estados.slug)
  }
})

// covers: F-REL-023
test('ROW-06i single side in "manage" mode: combobox, no repeater', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const target = await scratch(api, 'AlvoUm', [])
  const tName = defined(target.fields.find((f) => f.slug === 'nome'))
  const source = await scratch(api, 'OrigemUm', [
    {
      name: 'Unico',
      type: 'RELATIONSHIP',
      multiple: false,
      relationship: {
        table: { _id: target._id, slug: target.slug },
        field: { _id: tName._id, slug: 'nome' },
        order: 'asc',
        formMode: 'manage',
        mirror: { multiple: true, visible: true, label: 'Origens' },
      },
    },
  ])
  try {
    const [t1] = await createAlnumRows(api, target.slug, 1, 'Um')
    const src = (
      await createRow(api, source.slug, { nome: 'SrcUm', unico: [t1] })
    )._id
    await page.goto(`/tables/${source.slug}/row/${src}/edit`)
    await waitHydrated(page)
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 30_000,
    })
    // FE-177 (cebe81ded): the repeater only mounts on the N:N side (`isManagedRelationship`); the
    // "Este lado aceita apenas um item" warning was dead code and is gone. The single side uses the combobox.
    const group = fieldGroupByLabel(page, 'Unico')
    await expect
      .soft(group.getByRole('combobox'))
      .toBeVisible({ timeout: 10_000 })
    // The picked label sits in the placeholder (and in an overlaid span); the `value` is the search.
    await expect
      .soft(group.getByRole('combobox'))
      .toHaveAttribute('placeholder', 'Um1')
    await expect
      .soft(
        page.getByTestId('relationship-rows-inline'),
        'lado simples nao monta o repetidor',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, source.slug)
    await drop(api, target.slug)
  }
})
