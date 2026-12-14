import { statePath } from './support/actors'
import { createRow, master } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, toast, waitApi } from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { alnum, uniq } from './support/env'
import { defined, typed } from './support/narrow'
import {
  allowRowNoise,
  createAlnumRows,
  drop,
  listRow,
  openNewRow,
  openRelationshipManagers,
  scratch,
  scratchRelation,
  textbox,
} from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable, openTable, scratchTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  cloneTemplate,
  column,
  gotoTable,
  groupTable,
} from './support/views'

/**
 * Coverage (zz-coverage gate): table, record and view elements that the area specs
 * only opened after a failing step, or never opened. Each test builds the state through the API
 * and opens the element directly.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  allowShellDups(errors)
  allowViewNoise(errors)
  allowSessionSwitchNoise(errors)
})

test('VIEW-KANBAN-05a new list with color, list sort/direction and AI access validity', async ({
  page,
  errors,
}) => {
  const api = await master()
  // Without the template: the KANBAN_TEMPLATE fields are `locked` (PUT = 403 FIELD_LOCKED).
  const t = await scratchTable(
    api,
    'E2E VKC',
    [
      { name: 'Titulo', type: 'TEXT_SHORT' },
      {
        name: 'Lista',
        type: 'DROPDOWN',
        dropdown: [
          { id: 'todo', label: 'A fazer' },
          { id: 'done', label: 'Feito' },
        ],
      },
    ],
    'KANBAN',
  )
  try {
    await createRow(api, t.slug, {
      nome: 'CardA',
      titulo: 'CardA',
      lista: ['todo'],
    })
    await gotoTable(page, t.slug, 'table-kanban-view')

    // "Adicionar lista": Nome + Cor (input type=color).
    await page.getByRole('button', { name: 'Adicionar outra lista' }).click()
    const add = page.getByTestId('kanban-add-list-dialog')
    await expect(add).toBeVisible()
    await add.getByLabel('Nome').fill(uniq('Revisao'))
    await add.getByLabel('Cor').fill('#22c55e')
    await expect.soft(add.getByText('#22c55e')).toBeVisible()
    const putField = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/[0-9a-f]{24}$`),
    )
    await add.getByTestId('kanban-add-list-btn').click()
    expect((await putField).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'success', 'Lista adicionada')).toBeVisible()

    // Configure list: Ordenar por + Direcao.
    await column(page, 'todo').locator('[title="Configurar lista"]').click()
    await page.getByLabel('Ordenar por').click()
    await page.getByRole('option', { name: /^T[ií]tulo$/ }).click()
    await page.getByLabel('Direção').click()
    await page.getByRole('option', { name: 'Descendente (Z-A, 9-0)' }).click()
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/[0-9a-f]{24}$`),
    )
    await page.getByRole('button', { name: 'Salvar' }).click()
    const body = typed<{ dropdown: Array<Record<string, unknown>> }>(
      (await put).request().postDataJSON(),
    )
    expect
      .soft(body.dropdown.find((o) => o.id === 'todo')?.sortDirection)
      .toBe('desc')

    // Conectar IA: Validade.
    await page
      .getByRole('button', { name: 'Configuração', exact: true })
      .click()
    await page.getByRole('menuitem', { name: 'Conectar IA' }).click()
    const modal = page.getByTestId('ai-access-modal')
    await expect(modal).toBeVisible()
    await modal.getByLabel('Validade').click()
    await page.getByRole('option').last().click()
    await expect.soft(modal.getByLabel('Validade')).not.toHaveText(/90/)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ---------------------------------------------------------------- records

// Both forms have no submit button (they save on blur / on the "Aplicar" click): Enter on a
// single text field form is the browser implicit submission.
test('ROW-09d mass editing: Enter on the value submits the bulk-edit-value-form form', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'LoteEnter', [
    { name: 'Obs', type: 'TEXT_SHORT' },
  ])
  try {
    for (let i = 1; i <= 2; i++)
      await createRow(api, t.slug, { nome: `Enter${i}` })
    await openTable(page, t.slug)
    await expect(listRow(page, 'Enter2')).toBeVisible({ timeout: 20_000 })
    for (const i of [0, 1])
      await page
        .getByRole('checkbox', { name: /^Selecionar registro / })
        .nth(i)
        .click()
    await page
      .getByRole('button', { name: 'Editar campo', exact: true })
      .click()
    await page.getByTestId('bulk-edit-field-select').click()
    await page.getByRole('option', { name: 'Obs' }).click()
    const form = page.getByTestId('bulk-edit-value-form')
    await expect(form).toBeVisible()
    const upd = waitApi(page, 'PATCH', /\/rows\/bulk-update$/)
    await form.getByRole('textbox').fill('viaenter')
    await form.getByRole('textbox').press('Enter')
    const body = typed<{ ids: Array<string>; data: Record<string, unknown> }>(
      (await upd).request().postDataJSON(),
    )
    expect.soft(body.ids).toHaveLength(2)
    expect.soft(body.data).toEqual({ obs: 'viaenter' })
  } finally {
    await page.goto('about:blank').catch(() => null)
    await drop(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-01j new record: Enter on the only field submits the auto-save-row-form form without leaving the screen', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'AutoEnter')
  try {
    await openNewRow(page, t.slug)
    const nameValue = textbox(page, 'Nome (obrigatório)')
    await nameValue.fill(alnum('Enter'))
    await nameValue.press('Enter')
    // onSubmit only calls preventDefault: stays on the record screen.
    await expect.soft(page.getByTestId('auto-save-row-form')).toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await drop(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-06d unlink from the detail: "Desvincular este registro?" and the link DELETE', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const rel = await scratchRelation(api)
  try {
    const [tgt] = await createAlnumRows(api, rel.target.slug, 1, 'Dv')
    const [src] = await createAlnumRows(api, rel.source.slug, 1, 'Src')
    const relationshipId = defined(
      defined(rel.source.fields.find((f) => f.slug === rel.relField))
        .relationship?.relationshipId,
    )
    const res = await api.post(
      `/tables/${rel.source.slug}/relationships/${relationshipId}/links`,
      {
        data: { side: 'source', recordId: src, otherId: tgt },
      },
    )
    expect(res.ok()).toBe(true)
    await page.goto(`/tables/${rel.source.slug}/row/${src}`)
    await waitHydrated(page)
    await openRelationshipManagers(page)
    const table = page.locator('[data-slot="relationship-rows-data-table"]')
    await expect(table).toBeVisible({ timeout: 30_000 })
    await table.getByRole('button', { name: 'Remover vínculo' }).first().click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Desvincular este registro?',
    })
    await expect(dlg).toBeVisible()
    const del = waitApi(page, 'DELETE', /\/links\/[^/]+$/)
    await dlg.getByRole('button', { name: 'Desvincular' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await drop(api, rel.source.slug)
    await drop(api, rel.target.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-03d groups on the detail: remove an item through the table ("Remover este item?")', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const g = await groupTable(api)
  try {
    await page.goto(`/tables/${g.slug}/row/${g.id}`)
    await waitHydrated(page)
    const box = page.getByTestId('group-rows-table')
    // Descricao column without list permission: the item row is the only one in the body.
    const row = box.getByRole('rowgroup').nth(1).getByRole('row').first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await row.getByRole('button').last().click()
    const del = page.getByRole('alertdialog', { name: 'Remover este item?' })
    await expect(del).toBeVisible()
    const delReq = waitApi(
      page,
      'DELETE',
      new RegExp(`/rows/${g.id}/groups/itens/[^/]+$`),
    )
    await page.getByTestId('group-row-delete-btn').click()
    expect.soft((await delReq).ok()).toBe(true)
    await expect
      .soft(box.getByRole('rowgroup').nth(1).getByRole('button'))
      .toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await drop(api, g.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('ROW-03e groups on the edit form: "Remover o item 1?" removes the inline item', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const g = await groupTable(api)
  try {
    await page.goto(`/tables/${g.slug}/row/${g.id}/edit`)
    await waitHydrated(page)
    const inline = page.getByTestId('group-rows-inline')
    await expect(inline.getByText(/^Item 1(?!\d)/)).toBeVisible({
      timeout: 30_000,
    })
    await inline.getByRole('button', { name: 'Remover o item 1' }).click()
    const dlg = page.getByRole('alertdialog', { name: 'Remover o item 1?' })
    await expect(dlg).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/rows/${g.id}/groups/itens/[^/]+$`),
    )
    await dlg.getByRole('button', { name: 'Remover' }).click()
    expect.soft((await del).ok()).toBe(true)
    await expect.soft(inline.getByText(/^Item 1(?!\d)/)).toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await drop(api, g.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ---------------------------------------------------------------- document

test('VIEW-DOCUMENT-01c section created through the API: "Excluir seção" through the tree menu', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await cloneTemplate(api, 'DOCUMENT_TEMPLATE', 'E2E VDC', 'DOCUMENT')
  const fieldId = defined(t.fields.find((x) => x.type === 'CATEGORY'))._id
  try {
    const res = await api.post(`/tables/${t.slug}/fields/${fieldId}/category`, {
      data: { label: 'Capitulo Um', parentId: null },
    })
    expect(res.ok()).toBe(true)
    await gotoTable(page, t.slug, 'table-document-view')
    const sidebar = page.getByTestId('document-sidebar')
    const row = sidebar
      .locator('[data-slot="document-sidebar-tree-node"]', {
        has: page.getByRole('button', { name: 'Capitulo Um', exact: true }),
      })
      .first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await row.hover()
    await row.getByRole('button', { name: 'Ações da seção' }).click()
    await page.getByRole('menuitem', { name: 'Excluir' }).click()
    const a = page.getByRole('alertdialog', {
      name: /^Excluir a seção ".+"\?$/,
    })
    await expect(a).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/fields/${fieldId}/category/[^/]+$`),
    )
    await a.getByRole('button', { name: 'Excluir' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'success', 'Seção excluída')).toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ---------------------------------------------------------------- calendar and forum

test('VIEW-CALENDAR-02a event created through the API: delete through the dialog ("Excluir ...?" AlertDialog)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await cloneTemplate(api, 'CALENDAR_TEMPLATE', 'E2E VCC', 'CALENDAR')
  const sp = (ymd: string, hm: string): string =>
    new Date(`${ymd}T${hm}:00-03:00`).toISOString()
  try {
    const title = alnum('Evento')
    const row = await createRow(api, t.slug, {
      titulo: title,
      'data-inicio': sp('2026-11-10', '10:00'),
      'data-termino': sp('2026-11-10', '11:00'),
    })
    await gotoTable(page, t.slug, 'table-calendar-view', `?rowId=${row._id}`)
    const d = page.getByTestId('calendar-event-dialog')
    await expect(d).toBeVisible()
    await d.getByRole('button', { name: 'Excluir', exact: true }).click()
    const a = page.getByRole('alertdialog', { name: `Excluir "${title}"?` })
    await expect(a).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/tables/${t.slug}/rows/${row._id}$`),
    )
    await a
      .getByRole('button', { name: /^Excluir/ })
      .last()
      .click()
    expect.soft((await del).status()).toBeLessThan(300)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('VIEW-FORUM-01c channel created through the API: "Excluir <canal>?" through the sidebar', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = alnum('Canal')
  const row = await createRow(api, 'e2e-forum', {
    canal: name,
    privacidade: ['publico'],
  })
  try {
    await gotoTable(page, 'e2e-forum', 'table-forum-view')
    const btn = page
      .getByTestId('forum-sidebar')
      .getByRole('button', { name: new RegExp(`^#?\\s*${name}`) })
      .first()
    await expect(btn).toBeVisible({ timeout: 30_000 })
    await btn.hover()
    // Sibling of the channel button, on the same row (FE-026).
    await btn
      .locator('xpath=..')
      .getByRole('button', { name: 'Excluir canal' })
      .click()
    const a = page.getByRole('alertdialog', { name: `Excluir ${name}?` })
    await expect(a).toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/tables/e2e-forum/rows/${row._id}`),
    )
    await a
      .getByRole('button', { name: /^Excluir/ })
      .last()
      .click()
    expect.soft((await del).status()).toBeLessThan(300)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await api
      .patch(`/tables/e2e-forum/rows/${row._id}/archive`)
      .catch(() => null)
    await api.delete(`/tables/e2e-forum/rows/${row._id}`).catch(() => null)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
