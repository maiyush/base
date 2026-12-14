import { statePath } from './support/actors'
import { listRows, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickIfVisible,
  force500,
  reopenIfClosed,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { defined } from './support/narrow'
import {
  allowRowNoise,
  checkAlertStaysOpen,
  createAlnumRows,
  drop,
  listRow,
  listRowAction,
  nobody,
  resetLixeira,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * ROW-08 (docs/USER-FLOWS.md 2.14) — trash (UPDATE_ROW) × permanent deletion
 * (REMOVE_ROW), on the list (`TC/table-views/table-list-view.tsx`) and on the detail
 * (`TC/row-detail-view.tsx`). `e2e-lixeira` table (reset with `resetTrashTable`).
 */
test.use({ storageState: statePath('master') })

const SLUG = 'e2e-lixeira'

// covers: F-ROW-028 F-ROW-029 F-ROW-030 F-ROW-032 F-ROW-033 F-ROW-034 F-ROW-035 F-ROW-051
test('ROW-08 trash on the list: send, see trash, restore and delete permanently with captcha', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  await resetLixeira(api)
  try {
    const rows = (await listRows(api, SLUG)).data
    const [a, b] = rows.map((r) => String(r.titulo ?? r.nome))
    await openTable(page, SLUG)
    await expect(listRow(page, defined(a))).toBeVisible({ timeout: 20_000 })

    // Send to trash (AlertDialog).
    const trashDlg = page.getByRole('alertdialog', {
      name: /^Enviar .+ para a lixeira\?$/,
    })
    const openTrash = (): Promise<void> =>
      listRowAction(page, defined(a), 'Enviar para lixeira')
    await openTrash()
    await expect
      .soft(trashDlg)
      .toContainText(
        'Ao confirmar essa ação, o registro será enviado para a lixeira.',
      )
    await checkAlertStaysOpen(page, trashDlg, openTrash)
    await openTrash()
    const trash = waitApi(page, 'PATCH', /\/rows\/[^/]+\/archive$/)
    await trashDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await trash).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro enviado para lixeira.',
        }),
      )
      .toBeVisible()
    await expect
      .soft(listRow(page, defined(a)), 'lista atualiza sem F5')
      .toHaveCount(0)

    // See trash.
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(page).toHaveURL(/trashed=true/)
    // FE-097: "Ver lixeira" keeps the screen `perPage` instead of forcing 50.
    await expect.soft(page).not.toHaveURL(/perPage=50/)
    await expect(listRow(page, defined(a))).toBeVisible({ timeout: 20_000 })
    await a11y('row-trash-list')
    // Restore.
    const restoreDlg = page.getByRole('alertdialog', {
      name: /^Restaurar .+ da lixeira\?$/,
    })
    await listRowAction(page, defined(a), 'Restaurar')
    await expect(restoreDlg).toBeVisible()
    const restore = waitApi(page, 'PATCH', /\/rows\/[^/]+\/unarchive$/)
    await restoreDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await restore).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro restaurado.',
        }),
      )
      .toBeVisible()
    await expect.soft(listRow(page, defined(a))).toHaveCount(0)

    // Delete permanently (captcha) a record from the trash.
    const idB = defined(rows[1])._id
    await api.patch(`/tables/${SLUG}/rows/${idB}/archive`)
    await page.reload()
    await waitHydrated(page)
    await expect(listRow(page, defined(b))).toBeVisible({ timeout: 20_000 })
    const openDelete = (): Promise<void> =>
      listRowAction(page, defined(b), 'Excluir permanentemente')
    await openDelete()
    const del = page.getByTestId('delete-row-singular-dialog')
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText('1 item será excluído permanentemente.')
    await expect.soft(del).toContainText('Esta ação não pode ser desfeita.')
    await expect
      .soft(page.getByTestId('permanent-delete-confirm'))
      .toBeDisabled()
    await del.getByRole('button', { name: 'Gerar nova pergunta' }).click()
    await page.locator('#permanent-delete-captcha').fill('99999')
    await expect
      .soft(
        page.getByTestId('permanent-delete-confirm'),
        'resposta errada nao habilita',
      )
      .toBeDisabled()
    await page.keyboard.press('Escape')
    await expect
      .soft(del, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    await reopenIfClosed(del, openDelete)
    await page.getByTestId('permanent-delete-cancel').click()
    await expect.soft(del).toBeHidden()
    await openDelete()
    await solveCaptcha(del)
    const delReq = waitApi(page, 'DELETE', new RegExp(`/rows/${idB}$`))
    await page.getByTestId('permanent-delete-confirm').click()
    expect.soft((await delReq).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro excluído permanentemente.',
        }),
      )
      .toBeVisible()
    await expect.soft(listRow(page, defined(b))).toHaveCount(0)
    // "Sair da lixeira".
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect.soft(page).not.toHaveURL(/trashed=true/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await resetLixeira(api)
  }
})

// covers: F-ROW-028 F-ROW-029 F-ROW-030 F-ROW-032 F-ROW-033 F-ROW-034 F-ROW-035
test('ROW-08 trash on the detail: warning, restore, send and delete (delete-row-dialog) going back to the list', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  await resetLixeira(api)
  try {
    const row = defined((await listRows(api, SLUG)).data[2])
    await api.patch(`/tables/${SLUG}/rows/${row._id}/archive`)
    await page.goto(`/tables/${SLUG}/row/${row._id}`)
    await waitHydrated(page)
    const view = page.getByTestId('row-detail-view')
    await expect(view).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByText('Este registro está na lixeira'))
      .toBeVisible()
    await expect.soft(page.getByTestId('row-edit-btn')).toHaveCount(0)
    // Restore.
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click()
    const restoreDlg = page.getByRole('alertdialog', {
      name: /^Restaurar .+ da lixeira\?$/,
    })
    await expect
      .soft(restoreDlg)
      .toContainText('Ao confirmar, o registro será restaurado da lixeira.')
    await checkAlertStaysOpen(page, restoreDlg, () =>
      page.getByRole('button', { name: 'Restaurar', exact: true }).click(),
    )
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click()
    const restore = waitApi(page, 'PATCH', /\/unarchive$/)
    await restoreDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await restore).ok()).toBe(true)
    await expect
      .soft(
        page.getByText('Este registro está na lixeira'),
        'detalhe atualiza sem F5',
      )
      .toHaveCount(0)
    // Send to trash from the detail.
    await page.getByRole('button', { name: 'Enviar para lixeira' }).click()
    const trashDlg = page.getByRole('alertdialog', {
      name: /^Enviar .+ para a lixeira\?$/,
    })
    await expect
      .soft(trashDlg)
      .toContainText('Ao confirmar, o registro será enviado para a lixeira.')
    const trash = waitApi(page, 'PATCH', /\/archive$/)
    await trashDlg.getByRole('button', { name: 'Confirmar' }).click()
    expect.soft((await trash).ok()).toBe(true)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro enviado para lixeira.',
        }),
      )
      .toBeVisible()
    // FE-081: sending to the trash from the detail goes back to the list (before, the detail reloaded and hit the error).
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    await page.goto(`/tables/${SLUG}/row/${row._id}`)
    await waitHydrated(page)
    await expect(page.getByText('Este registro está na lixeira')).toBeVisible({
      timeout: 30_000,
    })
    // Delete permanently from the detail → back to the list.
    await page.getByRole('button', { name: 'Excluir permanentemente' }).click()
    const del = page.getByTestId('delete-row-dialog')
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText('O registro será excluído de vez. Não dá para desfazer.')
    await solveCaptcha(del)
    const delReq = waitApi(page, 'DELETE', new RegExp(`/rows/${row._id}$`))
    await page.getByTestId('permanent-delete-confirm').click()
    expect.soft((await delReq).ok()).toBe(true)
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Registro excluído permanentemente.',
        }),
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await resetLixeira(api)
  }
})

// covers: F-ROW-055
test('ROW-08 permissions: UPDATE_ROW without REMOVE_ROW sees trash/restore without delete; REMOVE_ROW without UPDATE_ROW', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  // Table action access is the intersection: the group needs the global capability AND the
  // binding. REGISTERED has neither UPDATE_ROW nor REMOVE_ROW (user-group.service.ts), so the
  // binding on it never grants; MANAGER has both and the binding decides.
  const mgr = (): { kind: 'GROUP'; group: string } => ({
    kind: 'GROUP',
    group: seed().groups.MANAGER,
  })
  const onlyUpdate = await scratch(api, 'SoAtualiza', [], {
    UPDATE_ROW: mgr(),
    REMOVE_ROW: nobody(),
  })
  const onlyRemove = await scratch(api, 'SoRemove', [], {
    UPDATE_ROW: nobody(),
    REMOVE_ROW: mgr(),
  })
  const ctx = await browser.newContext({ storageState: statePath('manager') })
  const page = await ctx.newPage()
  try {
    const [u1] = await createAlnumRows(api, onlyUpdate.slug, 2, 'Upd')
    await api.patch(`/tables/${onlyUpdate.slug}/rows/${u1}/archive`)
    const [r1] = await createAlnumRows(api, onlyRemove.slug, 2, 'Rem')
    await api.patch(`/tables/${onlyRemove.slug}/rows/${r1}/archive`)

    // UPDATE_ROW without REMOVE_ROW.
    await openTable(page, onlyUpdate.slug)
    await expect(
      page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }),
    ).toBeVisible()
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(listRow(page, 'Upd1')).toBeVisible({ timeout: 20_000 })
    await listRow(page, 'Upd1').getByRole('button', { name: 'Ações' }).click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Restaurar' }))
      .toBeVisible()
    await expect
      .soft(
        page.getByRole('menuitem', { name: 'Excluir permanentemente' }),
        'sem REMOVE_ROW nao exclui',
      )
      .toBeHidden()
    await page.keyboard.press('Escape')
    await expect
      .soft(page.getByRole('button', { name: 'Esvaziar lixeira' }))
      .toHaveCount(0)

    // REMOVE_ROW without UPDATE_ROW.
    await openTable(page, onlyRemove.slug)
    await expect(listRow(page, 'Rem2')).toBeVisible({ timeout: 20_000 })
    await expect
      .soft(
        page.getByRole('checkbox', { name: /Selecionar registro/ }),
        'sem barra de lote',
      )
      .toHaveCount(0)
    await expect
      .soft(
        page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }),
        'REMOVE_ROW sem caminho para a lixeira pela UI (table-view.tsx:490-493)',
      )
      .toBeVisible()
    await openTable(page, onlyRemove.slug, '?trashed=true')
    // Deleting for good is MASTER only (6c4ef84a, `canPurgeRow` in
    // `hooks/use-table-permission.ts`): REMOVE_ROW alone does not empty the trash.
    await expect
      .soft(page.getByRole('button', { name: 'Esvaziar lixeira' }))
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    await drop(api, onlyUpdate.slug)
    await drop(api, onlyRemove.slug)
  }
})

test('ROW-08a 5xx on trash/restore/delete: the user gets feedback', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  await resetLixeira(api)
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'toast-error' })
  try {
    const rows = (await listRows(api, SLUG)).data
    const title = String(defined(rows[0]).titulo)
    await openTable(page, SLUG)
    await force500(page, /\/rows\/[^/]+\/(archive|unarchive|restore)$/, 'PATCH')
    await listRowAction(page, title, 'Enviar para lixeira')
    const dlg = page.getByRole('alertdialog', {
      name: /^Enviar .+ para a lixeira\?$/,
    })
    await dlg.getByRole('button', { name: 'Confirmar' }).click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]'),
        '5xx no trash sem onError: nenhum retorno (table-list-view.tsx)',
      )
      .toBeVisible({ timeout: 10_000 })
    await clickIfVisible(dlg.getByRole('button', { name: 'Cancelar' }))
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await resetLixeira(api)
  }
})
