import { statePath } from './support/actors'
import { listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  countRequests,
  exerciseDialogClose,
  expectNoRawValue,
  pickComboOption,
  pickOption,
  reopenIfClosed,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { defined, typed } from './support/narrow'
import {
  allowRowNoise,
  box,
  bulkTable,
  createRow,
  drop,
  listRow,
  scratch,
  select3,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * ROW-09 (docs/USER-FLOWS.md 2.14) — selection, bulk actions, mass editing and empty
 * trash (`TC/table-views/row-bulk-actions-bar.tsx`, `bulk-edit-field-dialog.tsx`,
 * `use-row-selection.tsx`, `TC/empty-trash-dialog.tsx`). Disposable table.
 */
test.use({ storageState: statePath('master') })

// covers: F-ROW-039 F-ROW-040 F-ROW-041 F-ROW-042 F-ROW-043 F-ROW-044 F-ROW-045 F-ROW-046 F-ROW-047
// covers: F-ROW-048 F-ROW-049 F-ROW-050 F-ROW-055 F-ROW-056
test('ROW-09 selection, mass editing (value and clear), trash, restore, delete and empty in bulk', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await bulkTable(api)
  try {
    await openTable(page, t.slug)
    await expect(listRow(page, 'Lote5')).toBeVisible({ timeout: 20_000 })
    // Select all / clear.
    const all = page.getByRole('checkbox', { name: 'Selecionar todos' })
    await all.click()
    await expect.soft(page.getByText('5 registros selecionados')).toBeVisible()
    await all.click()
    await expect.soft(page.getByText(/registros? selecionados?/)).toHaveCount(0)
    await box(page, 0).click()
    await expect.soft(page.getByText('1 registro selecionado')).toBeVisible()
    await expect.soft(all).toHaveAttribute('aria-checked', 'mixed')
    await page.getByRole('button', { name: 'Limpar seleção' }).click()
    await expect.soft(page.getByText('1 registro selecionado')).toHaveCount(0)

    // Mass edit field.
    await select3(page)
    const openBulk = async (): Promise<void> => {
      await page
        .getByRole('button', { name: 'Editar campo', exact: true })
        .click()
    }
    const dlg = page.getByRole('dialog', { name: 'Editar campo em massa' })
    await openBulk()
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText(
        '3 registros selecionados. Escolha um campo e o novo valor a ser aplicado.',
      )
    await a11y('row-bulk-edit')
    await page.keyboard.press('Escape')
    await expect(dlg).toBeHidden()
    // 0.12: Cancel, Esc and outside click close.
    await exerciseDialogClose(page, openBulk, 'Editar campo em massa')
    await openBulk()
    const select = page.getByTestId('bulk-edit-field-select')
    await select.click()
    // So TEXT_SHORT, DATE, DROPDOWN, CATEGORY, USER, USER_GROUP.
    await expect
      .soft(page.getByRole('option', { name: 'Situacao' }))
      .toBeVisible()
    await expect.soft(page.getByRole('option', { name: 'Obs' })).toBeVisible()
    await expect
      .soft(
        page.getByRole('option', { name: 'Longo' }),
        'TEXT_LONG nao e editavel em massa',
      )
      .toHaveCount(0)
    await page.getByRole('option', { name: 'Situacao' }).click()
    await expectNoRawValue(select)
    await expect(page.getByTestId('bulk-edit-value-form')).toBeVisible()
    await pickComboOption(page, 'Selecione situacao', 'Fechado')
    const upd = waitApi(page, 'PATCH', /\/rows\/bulk-update$/)
    await page.getByTestId('bulk-edit-submit-btn').click()
    const body = typed<{ ids: Array<string>; data: Record<string, unknown> }>(
      (await upd).request().postDataJSON(),
    )
    expect.soft(body.ids).toHaveLength(3)
    expect.soft(body.data).toEqual({ situacao: ['fechado'] })
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '3 registros atualizados.',
        }),
      )
      .toBeVisible()
    await expect.soft(dlg).toBeHidden()
    await expect
      .soft(page.getByText('3 registros selecionados'), 'selecao limpa')
      .toHaveCount(0)
    await expect
      .soft(
        listRow(page, 'Lote1').getByTestId('dropdown-cell'),
        'edicao em massa nao atualiza a lista (bulk-edit-field-dialog.tsx:237-255)',
      )
      .toContainText('Fechado', { timeout: 5_000 })
    const fresh = (await listRows(api, t.slug)).data.filter((r) =>
      ['Lote1', 'Lote2', 'Lote3'].includes(String(r.nome)),
    )
    expect
      .soft(fresh.map((r) => r.situacao))
      .toEqual([['fechado'], ['fechado'], ['fechado']])

    // bulk-edit-value-form: empty on a required field, invalid and valid (persisted after F5).
    await page.reload()
    await waitHydrated(page)
    await select3(page)
    await openBulk()
    const patches = countRequests(page, 'PATCH', /\/rows\/bulk-update$/)
    await pickOption(page, page.getByTestId('bulk-edit-field-select'), 'Nome')
    await page.getByTestId('bulk-edit-value-form').getByRole('textbox').fill('')
    await page.getByTestId('bulk-edit-submit-btn').click()
    await expect
      .soft(
        page
          .getByTestId('bulk-edit-value-form')
          .getByText('Nome é obrigatório'),
        'vazio num obrigatorio: mensagem no campo',
      )
      .toBeVisible()
    await pickOption(
      page,
      page.getByTestId('bulk-edit-field-select'),
      'Contato',
    )
    await page
      .getByTestId('bulk-edit-value-form')
      .getByRole('textbox')
      .fill('nao-e-email')
    await page.getByTestId('bulk-edit-submit-btn').click()
    await expect
      .soft(
        page.getByTestId('bulk-edit-value-form').getByText('E-mail inválido'),
        'invalido: mensagem no campo',
      )
      .toBeVisible()
    expect.soft(patches(), 'vazio/invalido nao mandam PATCH').toBe(0)
    await page
      .getByTestId('bulk-edit-value-form')
      .getByRole('textbox')
      .fill('lote@e2e.local')
    const updMail = waitApi(page, 'PATCH', /\/rows\/bulk-update$/)
    await page.getByTestId('bulk-edit-submit-btn').click()
    expect.soft((await updMail).ok()).toBe(true)
    await expect.soft(dlg).toBeHidden()
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(listRow(page, 'Lote1'), 'valido persistiu (F5)')
      .toContainText('lote@e2e.local', { timeout: 20_000 })
    const mails = (await listRows(api, t.slug)).data.filter((r) =>
      ['Lote1', 'Lote2', 'Lote3'].includes(String(r.nome)),
    )
    expect
      .soft(mails.map((r) => r.contato))
      .toEqual(['lote@e2e.local', 'lote@e2e.local', 'lote@e2e.local'])

    // Clear (empty value) asks for a second confirmation.
    await select3(page)
    await openBulk()
    await pickOption(page, page.getByTestId('bulk-edit-field-select'), 'Obs')
    await page.getByTestId('bulk-edit-submit-btn').click()
    await expect
      .soft(dlg.getByRole('alert'))
      .toHaveText(
        'O campo "Obs" vai ficar vazio em 3 registros. Clique de novo para confirmar.',
      )
    await expect
      .soft(page.getByTestId('bulk-edit-submit-btn'))
      .toHaveText('Limpar em 3 registros')
    const clear = waitApi(page, 'PATCH', /\/rows\/bulk-update$/)
    await page.getByTestId('bulk-edit-submit-btn').click()
    expect.soft((await clear).ok()).toBe(true)

    // Bulk send to trash.
    await select3(page)
    await page.getByRole('button', { name: 'Enviar para lixeira' }).click()
    const trashDlg = page.getByRole('alertdialog', {
      name: 'Enviar 3 registros para a lixeira?',
    })
    await expect(trashDlg).toBeVisible()
    await expect
      .soft(trashDlg)
      .toContainText(
        'Ao confirmar essa ação, 3 registros serão enviados para a lixeira.',
      )
    await page.keyboard.press('Escape')
    await expect
      .soft(trashDlg, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    await reopenIfClosed(trashDlg, () =>
      page.getByRole('button', { name: 'Enviar para lixeira' }).click(),
    )
    const bt = waitApi(page, 'PATCH', /\/rows\/bulk-archive$/)
    await trashDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await bt).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '3 registros enviados para lixeira.',
        }),
      )
      .toBeVisible()
    await expect.soft(listRow(page, 'Lote1')).toHaveCount(0)

    // Bulk restore.
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(listRow(page, 'Lote1')).toBeVisible({ timeout: 20_000 })
    await select3(page)
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click()
    const resDlg = page.getByRole('alertdialog', {
      name: 'Restaurar 3 registros da lixeira?',
    })
    await expect
      .soft(resDlg)
      .toContainText(
        'Ao confirmar essa ação, 3 registros serão restaurados da lixeira.',
      )
    const br = waitApi(page, 'PATCH', /\/rows\/bulk-unarchive$/)
    await resDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await br).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '3 registros restaurados.',
        }),
      )
      .toBeVisible()
    await expect
      .soft(
        page.getByRole('button', { name: 'Editar campo', exact: true }),
        'na lixeira nao ha "Editar campo"',
      )
      .toHaveCount(0)

    // Bulk delete permanently (2).
    const ids = (await listRows(api, t.slug)).data.map((r) => r._id)
    await api.patch(`/tables/${t.slug}/rows/bulk-archive`, {
      data: { ids: ids.slice(0, 3) },
    })
    await page.reload()
    await waitHydrated(page)
    await expect(box(page, 2)).toBeVisible({ timeout: 20_000 })
    await box(page, 0).click()
    await box(page, 1).click()
    await page.getByRole('button', { name: 'Excluir permanentemente' }).click()
    const bd = page.getByTestId('bulk-delete-rows-dialog')
    await expect(bd).toBeVisible()
    await expect.soft(bd).toContainText('Excluir 2 registros permanentemente?')
    await expect
      .soft(bd)
      .toContainText('2 itens serão excluídos permanentemente.')
    await solveCaptcha(bd)
    const bdel = waitApi(page, 'DELETE', /\/rows\/bulk-delete$/)
    await page.getByTestId('permanent-delete-confirm').click()
    expect.soft((await bdel).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '2 registros excluídos permanentemente.',
        }),
      )
      .toBeVisible()

    // Empty trash (1 is left in the trash).
    await page.getByRole('button', { name: 'Esvaziar lixeira' }).click()
    const et = page.getByTestId('empty-trash-rows-dialog')
    await expect(et).toBeVisible()
    await expect
      .soft(et)
      .toContainText(
        'Todos os registros na lixeira serão excluídos de vez. Não dá para desfazer.',
      )
    await expect.soft(et).toContainText('Esta ação não pode ser desfeita.')
    await page.keyboard.press('Escape')
    await expect
      .soft(et, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    await reopenIfClosed(et, () =>
      page.getByRole('button', { name: 'Esvaziar lixeira' }).click(),
    )
    await solveCaptcha(et)
    const emp = waitApi(page, 'DELETE', /\/rows\/purge$/)
    await page.getByTestId('permanent-delete-confirm').click()
    expect.soft((await emp).ok()).toBe(true)
    const tt = page.locator('[data-sonner-toast]', {
      hasText: 'Lixeira esvaziada.',
    })
    await expect.soft(tt).toBeVisible()
    await expect.soft(tt).toContainText('1 registro excluído permanentemente')

    // Selection resets when switching page/trash.
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(box(page, 0)).toBeVisible({ timeout: 20_000 })
    await box(page, 0).click()
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect
      .soft(
        page.getByText('1 registro selecionado'),
        'selecao zera ao trocar a lixeira',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-09a mass editing updates the list without F5', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await bulkTable(api)
  try {
    await openTable(page, t.slug)
    await expect(listRow(page, 'Lote1')).toBeVisible({ timeout: 20_000 })
    await box(page, 0).click()
    await page
      .getByRole('button', { name: 'Editar campo', exact: true })
      .click()
    await pickOption(
      page,
      page.getByTestId('bulk-edit-field-select'),
      'Situacao',
    )
    await pickComboOption(page, 'Selecione situacao', 'Fechado')
    const upd = waitApi(page, 'PATCH', /\/rows\/bulk-update$/)
    await page.getByTestId('bulk-edit-submit-btn').click()
    expect((await upd).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '1 registro atualizado.',
        }),
      )
      .toBeVisible()
    await expect
      .soft(
        listRow(page, 'Lote1').getByTestId('dropdown-cell'),
        'lista mostra o valor antigo ate F5',
      )
      .toContainText('Fechado', { timeout: 5_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-09b only TEXT_SHORT, DATE, DROPDOWN, CATEGORY, USER and USER_GROUP are mass editable', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'SoLongo', [
    { name: 'Longo', type: 'TEXT_LONG' },
    { name: 'Data', type: 'DATE' },
    { name: 'Resp', type: 'USER' },
  ])
  try {
    await createRow(api, t.slug, { nome: 'Um' })
    await openTable(page, t.slug)
    await box(page, 0).click()
    await page
      .getByRole('button', { name: 'Editar campo', exact: true })
      .click()
    await page.getByTestId('bulk-edit-field-select').click()
    for (const ok of ['Nome', 'Data', 'Resp'])
      await expect.soft(page.getByRole('option', { name: ok })).toBeVisible()
    await expect
      .soft(page.getByRole('option', { name: 'Longo' }))
      .toHaveCount(0)
    await page.keyboard.press('Escape')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-09c partial failure warns "N registros não puderam ser atualizados"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await bulkTable(api)
  errors.allow({ kind: 'toast-error' })
  try {
    await openTable(page, t.slug)
    await expect(listRow(page, 'Lote1')).toBeVisible({ timeout: 20_000 })
    await page.route(
      (u) => /\/rows\/bulk-update$/.test(u.pathname),
      async (route) => {
        const { ids } = typed<{ ids: Array<string> }>(
          route.request().postDataJSON(),
        )
        await route.fulfill({
          status: 200,
          json: {
            modified: 1,
            errors: {
              [defined(ids[1])]: 'falhou',
              [defined(ids[2])]: 'falhou',
            },
          },
        })
      },
    )
    await select3(page)
    await page
      .getByRole('button', { name: 'Editar campo', exact: true })
      .click()
    await pickOption(
      page,
      page.getByTestId('bulk-edit-field-select'),
      'Situacao',
    )
    await pickComboOption(page, 'Selecione situacao', 'Fechado')
    await page.getByTestId('bulk-edit-submit-btn').click()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '1 registro atualizado.',
        }),
      )
      .toBeVisible()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="warning"]', {
          hasText: '2 registros não puderam ser atualizados',
        }),
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})
