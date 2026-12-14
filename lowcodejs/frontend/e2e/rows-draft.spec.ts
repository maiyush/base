import { statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import { clickOutside, reopenIfClosed, waitApi } from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { alnum } from './support/env'
import { typed } from './support/narrow'
import {
  allowRowNoise,
  blurSave,
  drop,
  dropRow,
  findRows,
  nobody,
  openNewRow,
  regGroup,
  scratch,
  textbox,
} from './support/rows'
import { expect, test } from './support/test'

// Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
test.beforeEach(({ page }) => trackCoverageGaps(page))

/**
 * ROW-02 (docs/USER-FLOWS.md 2.14) — draft: "Descartar este rascunho?" when leaving a
 * new record without the required fields (`TC/row-auto-save-form.tsx:450-568,706-727`).
 */
test.use({ storageState: statePath('master') })

const SLUG = 'e2e-todos-campos'
const AUTO_SAVE = /\/tables\/e2e-todos-campos\/rows\/auto-save$/

// covers: F-ROW-019 F-ROW-022 F-ROW-023 F-ROW-027 F-ROW-005
test('ROW-02 draft: keep goes back to the list with the badge, discard deletes', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const longo1 = alnum('Manter')
  const longo2 = alnum('Descartar')
  let kept: string | undefined
  let discarded: string | undefined
  try {
    // 1) Keep draft.
    // No eager-create: the draft is born on the first auto-save.
    await openNewRow(page, SLUG)
    let draft = waitApi(page, 'PATCH', AUTO_SAVE)
    // The draft is only born with one required field filled; the other one (Texto) is still missing, and the
    // draft stays discardable.
    await textbox(page, 'Nome (obrigatório)').fill(longo1)
    await page.getByRole('textbox', { name: 'Longo' }).fill(longo1)
    await blurSave(page)
    kept = typed<{ _id: string }>(await (await draft).json())._id
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Descartar este rascunho?',
    })
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText(
        'O registro foi salvo como rascunho e ainda não foi concluído. Descartar apaga o que já foi preenchido.',
      )
    await a11y('row-discard-draft')
    // AlertDialog: Esc closes (cancels); outside click does not close.
    await page.keyboard.press('Escape')
    await expect
      .soft(dlg, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
      .toBeHidden()
    // If Esc closed it, reopen: the outside click needs an open dialog to count.
    await reopenIfClosed(dlg, () =>
      page.getByRole('button', { name: 'Cancelar', exact: true }).click(),
    )
    await clickOutside(page)
    // A dismiss flips the popup to `data-closed` in the click handler, before the exit
    // animation: readable right away, no fixed wait.
    await expect
      .soft(dlg, 'AlertDialog fechou no clique fora')
      .not.toHaveAttribute('data-closed')
    await expect.soft(dlg, 'AlertDialog fechou no clique fora').toBeVisible()
    await reopenIfClosed(dlg, () =>
      page.getByRole('button', { name: 'Cancelar', exact: true }).click(),
    )
    await dlg.getByRole('button', { name: 'Manter rascunho' }).click()
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    await page
      .getByRole('button', { name: 'Última página', exact: true })
      .click()
    const line = page
      .getByTestId('table-list-view')
      .locator('tbody tr', { hasText: longo1 })
      .first()
    await expect
      .soft(line, 'rascunho mantido aparece na lista')
      .toBeVisible({ timeout: 20_000 })
    await expect.soft(line.getByText('Rascunho')).toBeVisible()
    // The creator opens the draft in edit mode (no `mode`).
    await line.click()
    await expect
      .soft(page.getByRole('heading', { name: 'Editar registro' }))
      .toBeVisible()
    await expect
      .soft(page.getByText('Rascunho', { exact: true }).first())
      .toBeVisible()
    // In view mode, the detail badge (F-ROW-027). The old URL with `mode=view` is the
    // requested read: redirects to /row/<id> without reopening the draft form.
    await page.goto(`/tables/${SLUG}/row?_id=${kept}&mode=view`)
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByTestId('row-detail-page')
          .getByText('Rascunho', { exact: true }),
      )
      .toBeVisible()

    // 2) Discard (the header back arrow goes through the same guard).
    await openNewRow(page, SLUG)
    draft = waitApi(page, 'PATCH', AUTO_SAVE)
    // The draft is only born with one required field filled; the other one (Texto) is still missing, and the
    // draft stays discardable.
    await textbox(page, 'Nome (obrigatório)').fill(longo2)
    await page.getByRole('textbox', { name: 'Longo' }).fill(longo2)
    await blurSave(page)
    discarded = typed<{ _id: string }>(await (await draft).json())._id
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect(dlg).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/tables/${SLUG}/rows/${discarded}$`),
    )
    await dlg.getByRole('button', { name: 'Descartar' }).click()
    expect.soft((await del).ok()).toBe(true)
    await expect.soft(dlg).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    expect
      .soft(
        await findRows(api, SLUG, 'longo', longo2),
        'descartado nao existe mais',
      )
      .toEqual([])
    discarded = undefined
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, kept)
    await dropRow(api, SLUG, discarded)
  }
})

test('ROW-02a user without REMOVE_ROW discarding their own draft: the dialog must not get stuck', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(
    api,
    'SemRemover',
    // Obs required: with only Nome filled the draft is born and stays discardable.
    [{ name: 'Obs', type: 'TEXT_SHORT', required: true }],
    {
      CREATE_ROW: regGroup(),
      UPDATE_ROW: regGroup(),
      REMOVE_ROW: nobody(),
    },
  )
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    errors.allow({ kind: 'http', status: 403 })
    errors.allow({ kind: 'toast-error' })
    await openNewRow(page, t.slug)
    const draft = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/rows/auto-save$`),
    )
    await textbox(page, 'Nome (obrigatório)').fill('so nome')
    await page.keyboard.press('Tab')
    expect.soft((await draft).ok()).toBe(true)
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Descartar este rascunho?',
    })
    await expect(dlg).toBeVisible()
    const del = waitApi(page, 'DELETE', new RegExp(`/tables/${t.slug}/rows/`))
    await dlg.getByRole('button', { name: 'Descartar' }).click()
    const status = (await del).status()
    // Product decision (FE-050, b86573c7b): DELETE requires REMOVE_ROW for the
    // draft too; without it (REMOVE_ROW: nobody, above) the API rejects (403), the draft stays and
    // the screen warns and leaves the alert.
    expect.soft(status, 'recusa do descarte sem REMOVE_ROW').toBe(403)
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]'),
        'recusa do descarte sem aviso',
      )
      .toBeVisible()
    await expect
      .soft(dlg, 'dialog preso aberto depois da falha do descarte')
      .toBeHidden({ timeout: 5_000 })
  } finally {
    await ctx.close()
    await drop(api, t.slug)
  }
})

test('ROW-02b browser Back does not open the dialog and the draft stays (documented behavior)', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const longo = alnum('Back')
  let rowId: string | undefined
  try {
    await openNewRow(page, SLUG)
    const draft = waitApi(page, 'PATCH', AUTO_SAVE)
    await textbox(page, 'Nome (obrigatório)').fill(longo)
    await page.getByRole('textbox', { name: 'Longo' }).fill(longo)
    await blurSave(page)
    rowId = typed<{ _id: string }>(await (await draft).json())._id
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    await expect.soft(page.getByRole('alertdialog')).toHaveCount(0)
    const rows = await findRows(api, SLUG, 'longo', longo)
    expect.soft(rows, 'rascunho continua salvo depois do Back').toHaveLength(1)
    expect.soft(rows[0]?.status).toBe('draft')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, rowId)
  }
})

// covers: F-ROW-007
test('ROW-02c a draft by another user opens in read mode; one by the creator opens in edit mode', async ({
  browser,
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(
    api,
    'Rascunho',
    [{ name: 'Obs', type: 'TEXT_SHORT' }],
    {
      CREATE_ROW: regGroup(),
      UPDATE_ROW: regGroup(),
      REMOVE_ROW: regGroup(),
    },
  )
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const other = await ctx.newPage()
  try {
    const res = await api.patch(`/tables/${t.slug}/rows/auto-save`, {
      data: { obs: 'rascunho do master' },
    })
    expect(res.ok()).toBe(true)
    const id = typed<{ _id: string; status: string }>(await res.json())._id
    // Creator (master), no `mode`: edit.
    await page.goto(`/tables/${t.slug}/row/${id}`)
    await waitHydrated(page)
    await expect
      .soft(page.getByRole('heading', { name: 'Editar registro' }))
      .toBeVisible({ timeout: 30_000 })
    // Another user with UPDATE_ROW, no `mode`: view.
    await other.goto(`/tables/${t.slug}/row/${id}`)
    await waitHydrated(other)
    await expect
      .soft(
        other.getByTestId('row-detail-view'),
        'rascunho alheio abre em leitura',
      )
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(other.getByRole('heading', { name: 'Editar registro' }))
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    await drop(api, t.slug)
  }
})

// Auditoria 2026-10-26: com os obrigatorios preenchidos o rascunho deixava de
// ser "descartavel", e o Cancelar saia sem perguntar, deixando o rascunho orfao.
test('ROW-02c Cancelar com os obrigatórios preenchidos também pergunta', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const nome = alnum('Completo')
  let rowId: string | undefined
  try {
    await openNewRow(page, SLUG)
    const draft = waitApi(page, 'PATCH', AUTO_SAVE)
    await textbox(page, 'Nome (obrigatório)').fill(nome)
    await textbox(page, 'Texto (obrigatório)').fill(nome)
    await blurSave(page)
    rowId = typed<{ _id: string }>(await (await draft).json())._id
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Descartar este rascunho?',
    })
    await expect(dlg).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/tables/${SLUG}/rows/${rowId}$`),
    )
    await dlg.getByRole('button', { name: 'Descartar' }).click()
    expect.soft((await del).ok()).toBe(true)
    rowId = undefined
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
  } finally {
    await dropRow(api, SLUG, rowId)
  }
})
