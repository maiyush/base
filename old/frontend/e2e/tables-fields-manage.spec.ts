import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import {
  createRow,
  getTable,
  listRows,
  master,
  ok,
  putTable,
} from './support/api'
import { waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  exerciseAlertDialog,
  exerciseDialogClose,
  expectToast,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  dragUp,
  dropTable,
  headers,
  headersBehindSheet,
  item,
  openSheet,
  openTable,
  scratchTable,
  sheet,
} from './support/tables'
import { expect, test } from './support/test'

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * FLD-03 and FLD-04 (docs/USER-FLOWS.md 2.13) — "Gerenciar campos" sheet
 * (`$slug/-components/field-management/*`) and field trash. Disposable tables.
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-005 F-TCFG-006 F-FMG-001 F-FMG-002 F-FMG-003 F-FMG-004 F-FMG-005 F-FMG-007 F-FMG-008 F-FMG-009
// covers: F-FMG-010 F-FMG-012 F-FMG-014 F-FMG-015
test('FLD-03 order, visibility and width through the sheet reflect on the list without F5 and persist', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Gerenciar', [
    { name: 'Alfa', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
    { name: 'Beta', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
    { name: 'Gama', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  try {
    await openTable(page, t.slug)
    const before = await headers(page)
    await exerciseDialogClose(page, () => openSheet(page), 'Gerenciar campos', {
      cancel: null,
    })
    await openSheet(page)
    await a11y('field-management-sheet')
    for (const tab of ['Lista', 'Filtros', 'Formulários', 'Detalhes'])
      await expect
        .soft(sheet(page).getByRole('tab', { name: tab }))
        .toBeVisible()
    await expect
      .soft(sheet(page).getByRole('tab', { name: /^Lixeira/ }))
      .toBeDisabled()
    await expect.soft(sheet(page).getByText('Visíveis')).toBeVisible()
    // System fields (status/trashed) do not show.
    await expect.soft(item(page, 'Gama')).toBeVisible()

    // Order: Gama (3rd non-native) to the top by keyboard (dnd-kit KeyboardSensor).
    const handle = item(page, 'Gama').getByRole('button', {
      name: 'Arrastar campo',
    })
    await dragUp(
      page,
      handle,
      item(page, 'Alfa').getByRole('button', { name: 'Arrastar campo' }),
    )
    const save = sheet(page).getByRole('button', { name: 'Salvar ordem' })
    await expect(save).toBeVisible()
    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await save.click()
    expect((await put).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Ordem atualizada com sucesso')
    const after = await headersBehindSheet(page)
    expect
      .soft(
        after.findIndex((h) => h.includes('Gama')),
        `ordem nao mudou na lista sem F5: ${before.join('|')} -> ${after.join('|')}`,
      )
      .toBeLessThan(after.findIndex((h) => h.includes('Alfa')))

    // Eye: hiding Beta in the listing -> column disappears.
    const hide = waitApi(page, 'PUT', /\/fields\/[^/]+$/)
    await item(page, 'Beta')
      .getByRole('button', { name: 'Ocultar campo' })
      .click()
    expect((await hide).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo oculto em listagem')
    expect
      .soft(
        (await headersBehindSheet(page)).some((x) => x.includes('Beta')),
        'Beta segue na lista sem F5',
      )
      .toBe(false)
    await expect.soft(sheet(page).getByText('Ocultos')).toBeVisible()

    // Width: 200 px on the list (500 ms debounce).
    const width = waitApi(page, 'PUT', /\/fields\/[^/]+$/)
    const input = item(page, 'Alfa').getByRole('textbox')
    await input.fill('200')
    expect((await width).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Largura atualizada para 200px')
    // The Formulários tab uses %. Tabs by keyboard: the success toasts sit over the tab bar
    // (TASKS 2.23).
    await sheet(page).getByRole('tab', { name: 'Formulários' }).press('Enter')
    const wForm = waitApi(page, 'PUT', /\/fields\/[^/]+$/)
    await item(page, 'Alfa').getByRole('textbox').fill('80')
    await wForm
    await expectToast(page, 'success', 'Largura atualizada para 80%')
    // Filtros tab: the eye changes showInFilter.
    await sheet(page).getByRole('tab', { name: 'Filtros' }).press('Enter')
    const fil = waitApi(page, 'PUT', /\/fields\/[^/]+$/)
    // A created field is born outside the filters (showInFilter false): the eye shows it.
    await item(page, 'Gama')
      .getByRole('button', { name: 'Mostrar campo' })
      .click()
    await fil
    await expectToast(page, 'success', 'Campo visível em filtros')
    await sheet(page).getByRole('tab', { name: 'Detalhes' }).press('Enter')
    await expect.soft(item(page, 'Alfa').getByRole('textbox')).toBeVisible()

    // The pencil leads to the field detail.
    await sheet(page).getByRole('tab', { name: 'Lista' }).press('Enter')
    await item(page, 'Alfa').getByRole('link', { name: 'Editar campo' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/field/`))

    // F5 keeps everything.
    await openTable(page, t.slug)
    await expect(page.getByRole('columnheader', { name: /Alfa/ })).toBeVisible()
    const h = await headers(page)
    expect
      .soft(
        h.some((x) => x.includes('Beta')),
        'Beta voltou apos F5',
      )
      .toBe(false)
    expect
      .soft(h.findIndex((x) => x.includes('Gama')))
      .toBeLessThan(h.findIndex((x) => x.includes('Alfa')))
    const saved = await getTable(api, t.slug)
    const alfa = defined(saved.fields.find((f) => f.slug === 'alfa'))
    expect.soft(alfa.widthInList).toBe(200)
    expect.soft(alfa.widthInForm).toBe(80)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-03a width without an upper limit: 99999 must not break the list', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Largura', [
    { name: 'Largo', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  try {
    await openTable(page, t.slug)
    await openSheet(page)
    const w = waitApi(page, 'PUT', /\/fields\/[^/]+$/)
    await item(page, 'Largo').getByRole('textbox').fill('99999')
    const r = await w
    await page.keyboard.press('Escape')
    const saved = defined(
      (await getTable(api, t.slug)).fields.find((f) => f.slug === 'largo'),
    )
    expect
      .soft(
        r.status() >= 400 || Number(saved.widthInList) <= 2000,
        `largura aceita sem limite: ${saved.widthInList}`,
      )
      .toBe(true)
    const box = await page
      .getByRole('columnheader', { name: /Largo/ })
      .boundingBox()
    expect.soft(box?.width ?? 0, 'coluna estourou a tela').toBeLessThan(3000)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-03b initial list width (widthInList 10) must not become a 10 px column', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Largura10', [
    { name: 'Estreito', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  try {
    await createRow(api, t.slug, { nome: 'Linha 1', estreito: 'ValorVisivel' })
    await openTable(page, t.slug)
    const box = await page
      .getByRole('columnheader', { name: /Estreito/ })
      .boundingBox()
    expect
      .soft(box?.width ?? 0, 'coluna nova nasce com ~10 px')
      .toBeGreaterThan(40)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-03c Formulários tab order applies on the record form', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E OrdemForm', [
    { name: 'Primeiro', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
    { name: 'Segundo', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  try {
    await openTable(page, t.slug)
    await openSheet(page)
    await sheet(page).getByRole('tab', { name: 'Formulários' }).click()
    const handle = item(page, 'Segundo').getByRole('button', {
      name: 'Arrastar campo',
    })
    await dragUp(
      page,
      handle,
      item(page, 'Primeiro').getByRole('button', { name: 'Arrastar campo' }),
    )
    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await sheet(page).getByRole('button', { name: 'Salvar ordem' }).click()
    await put
    await page.keyboard.press('Escape')
    await page.goto(`/tables/${t.slug}/row/new`)
    await waitHydrated(page)
    await expect(page.getByText('Segundo').first()).toBeVisible({
      timeout: 30_000,
    })
    const labels = await page
      .locator('[data-slot="field-label"]')
      .allInnerTexts()
    const i2 = labels.findIndex((l) => l.includes('Segundo'))
    const i1 = labels.findIndex((l) => l.includes('Primeiro'))
    expect
      .soft(i2, `ordem do form nao aplicada: ${labels.join('|')}`)
      .toBeLessThan(i1)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-093 F-FLD-108 F-FMG-006 F-FMG-016 F-FMG-017 F-FMG-018 F-FMG-019 F-FMG-020 F-FMG-021
test('FLD-04 field trash: send from the detail, restore and delete permanently through the sheet', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E LixoCampo', [
    { name: 'Descartavel', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  const fld = defined(t.fields.find((f) => f.slug === 'descartavel'))
  try {
    const row = await createRow(api, t.slug, {
      nome: 'Linha 1',
      descartavel: 'ValorGuardado',
    })
    await page.goto(`/tables/${t.slug}/field/${fld._id}`)
    await waitHydrated(page)
    await page.getByTestId('field-edit-btn').click()
    await page.getByRole('switch', { name: 'Enviar para lixeira' }).click()
    await expect
      .soft(page.getByRole('switch', { name: 'Obrigatoriedade' }))
      .toBeDisabled()
    const put = waitApi(page, 'PUT', new RegExp(`/fields/${fld._id}$`))
    await page.getByTestId('field-update-submit-btn').click()
    const r = await put
    expect(r.status()).toBeLessThan(300)
    expect
      .soft(typed<{ trashed: boolean }>(r.request().postDataJSON()).trashed)
      .toBe(true)
    await expectToast(page, 'warning', 'Campo enviado para lixeira')
    // After saving, the detail reloads the field (GET 404 for a trashed field).
    errors.allow({ kind: 'http', status: 404, url: /\/fields\// })
    errors.allow({ kind: 'error-screen' })
    errors.allow({
      kind: 'console',
      text: /404|Campo não encontrado|Error in route match/,
    })
    await expect
      .soft(
        page.getByText('Este campo está na lixeira'),
        'campo na lixeira: detalhe cai em "Houve um erro ao buscar dados do campo"',
      )
      .toBeVisible()
    await expect.soft(page.getByTestId('field-edit-btn')).toHaveCount(0)

    // The column disappears; the sheet shows "Lixeira (1)".
    await openTable(page, t.slug)
    await expect
      .soft(page.getByRole('columnheader', { name: /Descartavel/ }))
      .toHaveCount(0)
    await openSheet(page)
    await sheet(page).getByRole('tab', { name: 'Lixeira (1)' }).click()
    const trashed = sheet(page)
      .locator('div')
      .filter({ has: page.getByTitle('Restaurar campo') })
      .filter({ hasText: 'Descartavel' })
      .last()
    await expect(trashed).toBeVisible()
    // Restore: AlertDialog (Esc/outside do not close).
    const restoreOpen = (): Promise<void> =>
      trashed.getByTitle('Restaurar campo').click()
    const dlg = await exerciseAlertDialog(
      page,
      restoreOpen,
      'Restaurar o campo Descartavel?',
      { leaveOpen: true },
    )
    await expect
      .soft(dlg)
      .toContainText(
        'O campo volta a ser exibido na lista, no formulário, nos detalhes e nos filtros.',
      )
    const rs = waitApi(
      page,
      'PATCH',
      new RegExp(`/fields/${fld._id}/unarchive$`),
    )
    await dlg.getByRole('button', { name: 'Restaurar' }).click()
    expect((await rs).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo restaurado')
    await page.keyboard.press('Escape')
    await expect
      .soft(
        page.getByRole('columnheader', { name: /Descartavel/ }),
        'coluna nao voltou sem F5',
      )
      .toBeVisible()
    const back = (await listRows(api, t.slug)).data.find(
      (x) => x._id === row._id,
    )
    expect
      .soft(back?.descartavel, 'valor do registro nao voltou com o campo')
      .toBe('ValorGuardado')

    // Delete permanently (challenge). The table sheet does not show a success toast.
    await ok(await api.patch(`/tables/${t.slug}/fields/${fld._id}/archive`))
    await openTable(page, t.slug)
    await openSheet(page)
    await sheet(page)
      .getByRole('tab', { name: /^Lixeira/ })
      .click()
    await trashed
      .getByRole('button', { name: 'Editar campo' })
      .or(trashed.getByRole('button', { name: 'Editar campo' }))
      .first()
      .isVisible()
    await trashed.getByTitle('Excluir permanentemente').click()
    const del = alertDialog(
      page,
      'Excluir o campo Descartavel permanentemente?',
    )
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText('1 item será excluído permanentemente.')
    await solveCaptcha(del)
    const d = waitApi(page, 'DELETE', new RegExp(`/fields/${fld._id}$`))
    await del.getByTestId('permanent-delete-confirm').click()
    expect((await d).status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="success"]').first(),
        'exclusao permanente sem toast de sucesso',
      )
      .toBeVisible({ timeout: 5000 })
    expect
      .soft((await getTable(api, t.slug)).fields.some((f) => f._id === fld._id))
      .toBe(false)
    // Without non-native fields in the trash: the tab goes back to disabled.
    await expect
      .soft(sheet(page).getByRole('tab', { name: /^Lixeira/ }))
      .toBeDisabled()
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-04a with UPDATE_FIELD and without REMOVE_FIELD: "Excluir permanentemente" must not show only to give 403', async ({
  browser,
  errors,
}) => {
  const api = await master()
  const u = await disposableUser([
    'UPDATE_FIELD',
    'VIEW_TABLE',
    'VIEW_ROW',
    'VIEW_FIELD',
  ])
  const t = await scratchTable(api, 'E2E SemRemover', [
    { name: 'Velho', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  const fld = defined(t.fields.find((f) => f.slug === 'velho'))
  const g = { kind: 'GROUP', group: u.groupId }
  const nobody = { kind: 'NOBODY', group: null }
  await putTable(api, t.slug, {
    permissions: {
      VIEW_TABLE: g,
      UPDATE_TABLE: nobody,
      CREATE_FIELD: nobody,
      UPDATE_FIELD: g,
      REMOVE_FIELD: nobody,
      VIEW_FIELD: g,
      CREATE_ROW: nobody,
      UPDATE_ROW: nobody,
      REMOVE_ROW: nobody,
      VIEW_ROW: g,
    },
  })
  await ok(await api.patch(`/tables/${t.slug}/fields/${fld._id}/archive`))
  const ctx = await browser.newContext({ storageState: u.state })
  const page = await ctx.newPage()
  const forbidden: Array<string> = []
  page.on('response', (r) => {
    if (r.status() === 403) forbidden.push(r.url())
  })
  try {
    await openTable(page, t.slug)
    await openSheet(page)
    await sheet(page)
      .getByRole('tab', { name: /^Lixeira/ })
      .click()
    const del = sheet(page).getByTitle('Excluir permanentemente')
    await expect
      .soft(del, 'sem REMOVE_FIELD e o botao de excluir aparece')
      .toHaveCount(0)
    // Without the button (the expected outcome) there is no click to measure; with it (finding above), the click
    // must not end in 403.
    test.skip(
      (await del.count()) === 0,
      'botao de excluir ausente (o esperado): nao ha clique a medir',
    )
    await del.first().click()
    const dlg = page.getByRole('alertdialog')
    await solveCaptcha(dlg)
    const gone = waitApi(page, 'DELETE', /\/fields\//)
    await dlg.getByTestId('permanent-delete-confirm').click()
    await gone
    expect
      .soft(
        forbidden.filter((x) => x.includes('/fields/')),
        'botao visivel terminou em 403',
      )
      .toEqual([])
  } finally {
    await ctx.close()
    await dropTable(api, t.slug)
    await u.cleanup()
  }
  void errors
})

test('FLD-04b native field does not go to the trash', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E NativoLixo')
  const native = defined(t.fields.find((f) => f.native))
  try {
    const r = await api.patch(`/tables/${t.slug}/fields/${native._id}/archive`)
    expect.soft(r.status()).toBeGreaterThanOrEqual(400)
    expect
      .soft(typed<{ code?: string }>(await r.json()).code)
      .toBe('NATIVE_FIELD_CANNOT_BE_TRASHED')
    await page.goto(`/tables/${t.slug}/field/${native._id}`)
    await waitHydrated(page)
    await page.getByTestId('field-edit-btn').click()
    await expect
      .soft(
        page.getByRole('switch', { name: 'Enviar para lixeira' }),
        'campo nativo oferece "Enviar para lixeira"',
      )
      .toHaveCount(0)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
