import { statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  exerciseAlertDialog,
  expectToast,
  force500,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import { allowSessionSwitchNoise } from './support/session'
import {
  createdSlug,
  dropTable,
  listFiltered,
  row,
  scratchTable,
  solveCaptchaIfAsked,
  tableRowAction,
} from './support/tables'
import { expect, test } from './support/test'

/**
 * TBL-06 (docs/USER-FLOWS.md 2.12) — tables trash: "Ações" menu (`table-actions-cell.tsx`),
 * bulk (`table-tables.tsx:178-307`), empty (`empty-trash-dialog.tsx`) and the detail actions
 * (`$slug/-components/table-detail-actions.tsx`). Only tables created by the test itself.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  await trackCoverageGaps(page)
})

// covers: F-TBL-009 F-TBL-034 F-TBL-035 F-TBL-036 F-TBL-037 F-TBL-038 F-TBL-039
test('TBL-06 delete -> trash -> restore -> delete permanently (with challenge)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Lixo')
  try {
    await listFiltered(page, t.name)
    await expect(row(page, t.name)).toBeVisible()

    // "Enviar a tabela <name> para a lixeira?" AlertDialog: Esc/outside do not close, Cancel closes, Confirm runs.
    const trash = await exerciseAlertDialog(
      page,
      () => tableRowAction(page, t.name, 'Excluir'),
      `Enviar a tabela ${t.name} para a lixeira?`,
      { leaveOpen: true },
    )
    await expect
      .soft(trash)
      .toContainText(
        'Ao confirmar essa ação, a tabela será enviada para a lixeira',
      )
    await expect.soft(page.getByTestId('trash-table-dialog')).toBeVisible()
    const trashed = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/archive$`),
    )
    await page.getByTestId('trash-table-confirm-btn').click()
    expect((await trashed).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela enviada para lixeira.')
    await expect.soft(page).toHaveURL(/perPage=50/)
    await expect.soft(row(page, t.name)).toHaveCount(0)

    // Trashed table opened by URL: handled state, never a blank screen/generic error.
    errors.allow({ kind: 'http', status: 404, url: new RegExp(t.slug) })
    errors.allow({ kind: 'http', status: 403, url: new RegExp(t.slug) })
    errors.allow({ kind: 'error-screen' })
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    // Anchor: the route settled on its 404 screen (asserted below) before the body is read.
    await page
      .getByText('Página não encontrada')
      .or(page.getByText('Algo deu errado'))
      .first()
      .waitFor()
    // The "not found" screen of a hard load does not sit inside `private-layout`: reads the document.
    const body = await page
      .locator('body')
      .innerText()
      .catch(() => '')
    expect
      .soft(body.trim().length, 'tabela na lixeira abre tela vazia')
      .toBeGreaterThan(20)
    await expect
      .soft(
        page.getByText('Página não encontrada'),
        'tabela na lixeira aberta pela URL sem "nao encontrada"',
      )
      .toBeVisible()
    await expect
      .soft(
        page.getByText('Algo deu errado'),
        'tabela na lixeira aberta pela URL: 500 e "Algo deu errado"',
      )
      .toHaveCount(0)

    // "Ver lixeira" -> trashed=true.
    await listFiltered(page, t.name)
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(page).toHaveURL(/trashed=true/)
    await expect(row(page, t.name)).toBeVisible()
    await expect
      .soft(page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }))
      .toContainText('Sair da lixeira')

    // Restore (non-destructive ActionDialog).
    await tableRowAction(page, t.name, 'Restaurar')
    const restore = alertDialog(
      page,
      `Restaurar a tabela ${t.name} da lixeira?`,
    )
    await expect(restore).toBeVisible()
    await expect
      .soft(restore)
      .toContainText(
        'Ao confirmar essa ação, a tabela será restaurada da lixeira',
      )
    const restored = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/unarchive$`),
    )
    await page.getByTestId('restore-table-confirm-btn').click()
    expect((await restored).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela restaurada.')
    await expect
      .soft(row(page, t.name), 'lista da lixeira nao atualizou apos restaurar')
      .toHaveCount(0)

    // Delete permanently (in the trash): numeric challenge.
    await api.patch(`/tables/${t.slug}/archive`)
    await listFiltered(page, t.name, true)
    await tableRowAction(page, t.name, 'Excluir')
    const del = page.getByTestId('delete-table-dialog')
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText(`Excluir a tabela ${t.name} permanentemente?`)
    await expect
      .soft(del)
      .toContainText('1 item será excluído permanentemente.')
    await expect.soft(del).toContainText('Esta ação não pode ser desfeita.')
    await expect
      .soft(del.getByRole('button', { name: 'Excluir permanentemente' }))
      .toBeDisabled()
    await del.locator('#permanent-delete-captcha').fill('99999')
    await expect
      .soft(del.getByRole('button', { name: 'Excluir permanentemente' }))
      .toBeDisabled()
    await del.getByRole('button', { name: 'Gerar nova pergunta' }).click()
    await solveCaptcha(del)
    const deleted = waitApi(page, 'DELETE', new RegExp(`/tables/${t.slug}$`))
    await del.getByRole('button', { name: 'Excluir permanentemente' }).click()
    expect((await deleted).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela excluída permanentemente.')
    await expect.soft(page).toHaveURL(/perPage=50/)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-040 F-TBL-041 F-TBL-042 F-TBL-043 F-TBL-044
test('TBL-06a bulk: send 2 to the trash, restore and delete permanently', async ({
  page,
  errors,
}) => {
  const api = await master()
  const prefix = uniq('E2E Lote ').slice(0, 22)
  const a = await scratchTable(api, `${prefix} A`)
  const b = await scratchTable(api, `${prefix} B`)
  try {
    await listFiltered(page, prefix)
    await expect(row(page, a.name)).toBeVisible()
    await row(page, a.name)
      .getByRole('checkbox', { name: 'Selecionar linha' })
      .click()
    await expect.soft(page.getByText('1 item selecionado')).toBeVisible()
    await page.getByRole('button', { name: 'Limpar seleção' }).click()
    await expect.soft(page.getByText('1 item selecionado')).toHaveCount(0)

    await page.getByRole('checkbox', { name: 'Selecionar todas' }).click()
    await expect(page.getByText('2 itens selecionados')).toBeVisible()
    const bulk = await exerciseAlertDialog(
      page,
      () => page.getByRole('button', { name: 'Enviar para lixeira' }).click(),
      'Enviar 2 tabelas para a lixeira?',
      { leaveOpen: true },
    )
    await expect
      .soft(bulk)
      .toContainText(
        'Ao confirmar essa ação, 2 tabelas serão enviadas para a lixeira.',
      )
    const res = waitApi(page, 'PATCH', /\/tables\/bulk-archive$/)
    await bulk.getByRole('button', { name: 'Confirmar' }).click()
    expect((await res).status()).toBeLessThan(300)
    await expectToast(page, 'success', '2 tabelas enviadas para lixeira.')
    await expect.soft(row(page, a.name)).toHaveCount(0)

    // In the trash: restore both.
    await listFiltered(page, prefix, true)
    await page.getByRole('checkbox', { name: 'Selecionar todas' }).click()
    await page.getByRole('button', { name: 'Restaurar' }).click()
    const rest = alertDialog(page, 'Restaurar 2 tabelas da lixeira?')
    await expect(rest).toBeVisible()
    await expect
      .soft(rest)
      .toContainText('2 tabelas serão restauradas da lixeira')
    const r2 = waitApi(page, 'PATCH', /\/tables\/bulk-unarchive$/)
    await rest.getByRole('button', { name: 'Confirmar' }).click()
    expect((await r2).status()).toBeLessThan(300)
    await expectToast(page, 'success', '2 tabelas restauradas.')

    // Back to the trash and delete permanently in bulk (one DELETE per table).
    await api.patch('/tables/bulk-archive', { data: { ids: [a._id, b._id] } })
    await listFiltered(page, prefix, true)
    await page.getByRole('checkbox', { name: 'Selecionar todas' }).click()
    await page.getByRole('button', { name: 'Excluir permanentemente' }).click()
    const del = page.getByTestId('bulk-delete-tables-dialog')
    await expect(del).toBeVisible()
    await expect
      .soft(del)
      .toContainText('2 itens serão excluídos permanentemente.')
    await solveCaptcha(del)
    let deletes = 0
    page.on('request', (r) => {
      if (
        r.method() === 'DELETE' &&
        /\/tables\/[^/]+$/.test(new URL(r.url()).pathname)
      )
        deletes += 1
    })
    await page.getByTestId('permanent-delete-confirm').click()
    await expectToast(page, 'success', '2 tabelas excluídas permanentemente.')
    expect.soft(deletes).toBe(2)
  } finally {
    await dropTable(api, a.slug)
    await dropTable(api, b.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-06b bulk restore with an already taken slug warns "nao foram restauradas"', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 409, url: /\/tables$/ })
  const api = await master()
  const t = await scratchTable(api, 'E2E Ocupado')
  let other: string | null = null
  try {
    await api.patch(`/tables/${t.slug}/archive`)
    // Another active table with the same slug.
    const dup = await api.post('/tables', {
      data: { name: `${t.name} X`, slug: t.slug, style: 'LIST' },
    })
    other = await createdSlug(dup)
    // The API reserves the slug of the trashed table: the "slug taken" case is unreachable.
    test.skip(
      other !== t.slug,
      `slug reservado pela lixeira (POST /tables -> ${dup.status()})`,
    )
    await listFiltered(page, t.name, true)
    await row(page, t.name)
      .first()
      .getByRole('checkbox', { name: 'Selecionar linha' })
      .click()
    await page.getByRole('button', { name: 'Restaurar' }).click()
    await alertDialog(page, /^Restaurar \d+ tabelas? da lixeira\?$/)
      .getByRole('button', { name: 'Confirmar' })
      .click()
    await expectToast(
      page,
      'warning',
      /não foi restaurada|não foram restauradas/,
    )
  } finally {
    // `dropTable` ignores the `null` from when the API rejected the second table.
    await dropTable(api, other)
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-045 F-TBL-046
test('TBL-06c empty trash: challenge and toast (isolated response so as not to wipe the others trash)', async ({
  page,
  errors,
}) => {
  // DELETE /tables/purge wipes the WHOLE workspace trash, including tables of other
  // specs in progress: the response is simulated; the dialog, the challenge and the toast are the real ones.
  // The button is disabled on an empty trash: one trashed table of its own enables it.
  const api = await master()
  const t = await scratchTable(api, 'E2E Esvaziar')
  expect((await api.patch(`/tables/${t.slug}/archive`)).ok()).toBe(true)
  let called = 0
  await page.route(
    (u) => u.pathname === '/tables/purge',
    async (r) => {
      called += 1
      await r.fulfill({ status: 200, json: { deleted: 3 } })
    },
  )
  await listFiltered(page, '', true)
  await expect(page).toHaveURL(/trashed=true/)
  const open = (): Promise<void> =>
    page.getByRole('button', { name: 'Esvaziar lixeira' }).click()
  await exerciseAlertDialog(page, open, 'Esvaziar lixeira', { leaveOpen: true })
  const dlg = page.getByTestId('empty-trash-tables-dialog')
  // Wording changed in f924eb167 (fix(i18n): avisos de exclusão mais diretos).
  await expect
    .soft(dlg)
    .toContainText('Todas as tabelas na lixeira serão excluídas de vez')
  await expect.soft(dlg).toContainText('Esta ação não pode ser desfeita.')
  await expect.soft(page.getByTestId('permanent-delete-confirm')).toBeDisabled()
  await solveCaptcha(dlg)
  await page.getByTestId('permanent-delete-confirm').click()
  await expectToast(page, 'success', 'Lixeira esvaziada.')
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]', {
          hasText: '3 tabelas excluídas permanentemente',
        })
        .first(),
    )
    .toBeVisible()
  expect.soft(called).toBe(1)
  // Outside the trash the button does not exist.
  await listFiltered(page, '')
  await expect
    .soft(page.getByRole('button', { name: 'Esvaziar lixeira' }))
    .toHaveCount(0)
  await dropTable(api, t.slug)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-06d 500 on bulk-trash: the user needs feedback', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Bulk500')
  errors.allow({ kind: 'http', status: 500, url: /bulk-archive/ })
  try {
    await force500(page, /\/tables\/bulk-archive$/, 'PATCH')
    await listFiltered(page, t.name)
    await row(page, t.name)
      .getByRole('checkbox', { name: 'Selecionar linha' })
      .click()
    await page.getByRole('button', { name: 'Enviar para lixeira' }).click()
    await alertDialog(page, /^Enviar \d+ tabelas? para a lixeira\?$/)
      .getByRole('button', { name: 'Confirmar' })
      .click()
    // No onError (table-tables.tsx:115-125): no error toast shows.
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]').first(),
        '500 no bulk-trash sem retorno ao usuario',
      )
      .toBeVisible({ timeout: 10_000 })
    errors.allow({ kind: 'toast-error' })
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TCFG-029 F-TCFG-030 F-TCFG-031 F-TCFG-032 F-TCFG-033 F-TCFG-034
test('TBL-06e from the detail: trash, restore and delete permanently (no challenge)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Detalhe Lixo')
  try {
    await page.goto(`/tables/${t.slug}/detail`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    const trashOpen = (): Promise<void> =>
      page.getByRole('button', { name: 'Enviar para lixeira' }).click()
    await exerciseAlertDialog(
      page,
      trashOpen,
      `Enviar a tabela ${t.name} para a lixeira?`,
      { leaveOpen: true },
    )
    const tr = waitApi(page, 'PATCH', new RegExp(`/tables/${t.slug}/archive$`))
    await page.getByTestId('trash-table-confirm-btn').click()
    expect((await tr).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela enviada para lixeira.')
    await expect.soft(page).toHaveURL(/\/tables\?.*perPage=50/)

    // Trashed table detail: "Restaurar" and "Excluir permanentemente" (table-detail-actions.tsx:91-177).
    // GET /tables/:slug answers 404 for a trashed table: if the detail does not open, the actions are unreachable.
    errors.allow({
      kind: 'http',
      status: 404,
      url: new RegExp(`/tables/${t.slug}`),
    })
    errors.allow({ kind: 'error-screen' })
    errors.allow({
      kind: 'console',
      text: /Error in route match|404|não encontrad/i,
    })
    await page.goto(`/tables/${t.slug}/detail`)
    await waitHydrated(page)
    const restoreBtn = page.getByRole('button', { name: 'Restaurar' })
    await expect
      .soft(
        restoreBtn,
        'detalhe de tabela na lixeira nao abre (GET 404): "Restaurar"/"Excluir permanentemente" inalcancaveis',
      )
      .toBeVisible({ timeout: 20_000 })
    test.skip(
      !(await restoreBtn.isVisible()),
      'detalhe de tabela na lixeira nao abre (medido acima): sem "Restaurar"',
    )
    await restoreBtn.click()
    const rs = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/unarchive$`),
    )
    await page.getByTestId('restore-table-confirm-btn').click()
    expect((await rs).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela restaurada.')
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}/detail`))

    await api.patch(`/tables/${t.slug}/archive`)
    await page.reload()
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Excluir permanentemente' }).click()
    const dlg = page.getByTestId('delete-table-dialog')
    await expect(dlg).toBeVisible()
    // Inconsistency: from the list it asks for the challenge; from the detail, it does not.
    await expect
      .soft(
        dlg.locator('#permanent-delete-captcha'),
        'excluir pelo detalhe nao pede desafio (a lista pede)',
      )
      .toBeVisible()
    await page.getByTestId('delete-table-cancel-btn').click()
    await expect.soft(dlg).toBeHidden()
    await page.getByRole('button', { name: 'Excluir permanentemente' }).click()
    const del = waitApi(page, 'DELETE', new RegExp(`/tables/${t.slug}$`))
    const confirm = page.getByTestId('delete-table-confirm-btn')
    await solveCaptchaIfAsked(dlg)
    await confirm.click()
    expect((await del).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela excluída permanentemente.')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
