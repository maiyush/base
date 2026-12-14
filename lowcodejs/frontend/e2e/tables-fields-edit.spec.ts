import { statePath } from './support/actors'
import {
  createField,
  createRow,
  getTable,
  listRows,
  master,
} from './support/api'
import type { FieldDoc } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  expectToast,
  fieldError,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { defined } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  backToEditIfSaved,
  configItem,
  dropTable,
  openConfigMenu,
  openField,
  openTable,
  scratchTable,
} from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * FLD-02 (docs/USER-FLOWS.md 2.13) — field detail and edit `/tables/:slug/field/:fieldId`
 * (`$slug/-components/field-detail.tsx`, `field-form-edit.tsx`, `field-view.tsx`,
 * `field-fields-update.tsx`). Disposable tables; `e2e-kanban` is only read (locked field).
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-007 F-FLD-070 F-FLD-075 F-FLD-081 F-FLD-082 F-FLD-083 F-FLD-084 F-FLD-086 F-FLD-087 F-FLD-088
// covers: F-FLD-089 F-FLD-094 F-FLD-095 F-FLD-096 F-FLD-098 F-FLD-099 F-FLD-100 F-FLD-101 F-FLD-102 F-FLD-103
// covers: F-FLD-105 F-FLD-106
test('FLD-02 edit dropdown from the menu: title, labels, options, required; re-editing shows the saved value', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Editar', [
    {
      name: 'Fase',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'a', label: 'Aberta' },
        { id: 'f', label: 'Fechada' },
      ],
      tip: 'Dica original',
    },
  ])
  const fase = defined(t.fields.find((f) => f.slug === 'fase'))
  try {
    await openTable(page, t.slug)
    await openConfigMenu(page)
    await page.getByRole('menuitem', { name: 'Gerenciar campos' }).hover()
    await page.getByRole('menuitem', { name: /Editar Fase/ }).click()
    await expect(page).toHaveURL(
      new RegExp(`/tables/${t.slug}/field/${fase._id}`),
    )
    await expect.soft(page.getByText('Detalhes do campo')).toBeVisible()
    const view = page.getByTestId('field-detail-view')
    await expect(view).toBeVisible()
    for (const txt of [
      'Título exibido',
      'Slug',
      'Tipo',
      'Configurações',
      'Opções do Dropdown',
      'Dica do campo',
    ])
      await expect.soft(view.getByText(txt).first()).toBeVisible()
    await expect.soft(view).toContainText('Dropdown')
    await expect.soft(view).toContainText('Aberta')
    await expect.soft(view).toContainText('Opcional')
    await a11y('field-detail')

    await page.getByTestId('field-edit-btn').click()
    const form = page.getByTestId('field-update-form')
    await expect(form).toBeVisible()
    await expect
      .soft(
        page.getByTestId('table-field-type-select').getByRole('combobox'),
        'Tipo editavel na edicao',
      )
      .toBeDisabled()
    // Empty -> "Informe o nome", no PUT.
    let puts = 0
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().includes('/fields/')) puts += 1
    })
    await page.getByLabel(/^Título exibido/).fill('')
    await page.getByTestId('field-update-submit-btn').click()
    await expect
      .soft(fieldError(page, 'Informe o título exibido'))
      .toBeVisible()
    expect.soft(puts).toBe(0)
    // Editing does not regenerate the slug.
    await page.getByLabel(/^Título exibido/).fill('Etapa do pedido')
    await expect.soft(page.getByLabel(/^Slug/)).toHaveValue('fase')
    // Invalid on the client: 1-character slug, no PUT.
    await page.getByLabel(/^Slug/).fill('a')
    await page.getByTestId('field-update-submit-btn').click()
    await expect
      .soft(fieldError(page, 'Informe ao menos 2 caracteres'))
      .toBeVisible()
    expect.soft(puts).toBe(0)
    // Invalid on the server: slug of another table field (`nome`) -> 409 FIELD_ALREADY_EXIST on Slug
    // (field/base/update/update.use-case.ts:207-212).
    errors.allow({ kind: 'http', status: 409, url: /\/fields\// })
    errors.allow({ kind: 'console', text: /status of 409/ })
    await page.getByLabel(/^Slug/).fill('nome')
    const conflict = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/${fase._id}$`),
    )
    await page.getByTestId('field-update-submit-btn').click()
    const c = await conflict
    expect.soft(c.status(), 'slug repetido na edicao do campo').toBe(409)
    await backToEditIfSaved(page, c)
    const slugField = page.locator('[data-slot="field-text"]', {
      has: page.getByLabel(/^Slug/),
    })
    await expect
      .soft(
        slugField.locator('[data-slot="field-error"]'),
        '409 FIELD_ALREADY_EXIST nao voltou para o Slug',
      )
      .toBeVisible()
    await page.getByLabel(/^Título exibido/).fill('Etapa do pedido')
    await page.getByLabel(/^Slug/).fill('fase')
    // 'Rotulos por contexto' opens closed (optional, they inherit the title).
    await page.getByRole('button', { name: 'Rótulos por contexto' }).click()
    await page.getByLabel('Na listagem').fill('Etapa')
    await page.getByLabel('Dica do campo').fill('Dica nova')
    const input = page
      .getByTestId('table-field-dropdown-options')
      .getByPlaceholder('Escreva e adicione')
    await input.fill('Cancelada')
    await input.press('Enter')
    await page.getByRole('switch', { name: 'Obrigatoriedade' }).click()
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/${fase._id}$`),
    )
    await page.getByTestId('field-update-submit-btn').click()
    expect((await put).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo atualizado')
    // Stays on screen, in read mode, with the saved value.
    await expect(view).toBeVisible()
    await expect.soft(view).toContainText('Etapa do pedido')
    await expect.soft(view).toContainText('Cancelada')
    await expect.soft(view).toContainText('Obrigatório')
    await expect.soft(view).toContainText('Listagem')
    // Persisted: F5 shows the saved value.
    await page.reload()
    await expect(view).toBeVisible({ timeout: 30_000 })
    await expect.soft(view).toContainText('Etapa do pedido')
    await expect.soft(view).toContainText('Cancelada')

    // Re-editing shows the saved value; Cancel goes back to read mode without navigating.
    await page.getByTestId('field-edit-btn').click()
    await expect
      .soft(page.getByLabel(/^Título exibido/))
      .toHaveValue('Etapa do pedido')
    await page.getByRole('button', { name: 'Rótulos por contexto' }).click()
    await expect.soft(page.getByLabel('Na listagem')).toHaveValue('Etapa')
    await expect
      .soft(page.getByRole('switch', { name: 'Obrigatoriedade' }))
      .toBeChecked()
    await page.getByLabel(/^Título exibido/).fill('Descartado')
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(view).toBeVisible()
    await expect.soft(view).not.toContainText('Descartado')

    // "Voltar" -> table; the header reflects it without F5.
    await page
      .getByRole('button', { name: 'Voltar', exact: true })
      .last()
      .click()
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`))
    await expect
      .soft(page.getByRole('columnheader', { name: /Etapa/ }).first())
      .toBeVisible()
    const saved: Record<string, unknown> = defined(
      (await getTable(api, t.slug)).fields.find((f) => f._id === fase._id),
    )
    expect.soft(saved.required).toBe(true)
    expect.soft(saved.tip).toBe('Dica nova')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-078 F-FLD-097
test('FLD-02a native field: warning and only "Rótulos por contexto" editable', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Nativo')
  const created =
    t.fields.find(
      (f) => f.native && /created|criado/i.test(`${f.slug} ${f.name}`),
    ) ?? defined(t.fields.find((f) => f.native))
  try {
    await openField(page, t.slug, created._id)
    await expect
      .soft(
        page.getByText(
          'Campo nativo: você pode personalizar apenas o rótulo de exibição.',
        ),
      )
      .toBeVisible()
    await page.getByTestId('field-edit-btn').click()
    await expect(page.getByTestId('field-update-form')).toBeVisible()
    await expect.soft(page.getByLabel(/^Título exibido/)).toHaveCount(0)
    await expect.soft(page.getByLabel(/^Slug/)).toHaveCount(0)
    await page.getByLabel('Na listagem').fill('Criado quando')
    const put = waitApi(page, 'PUT', new RegExp(`/fields/${created._id}$`))
    await page.getByTestId('field-update-submit-btn').click()
    expect.soft((await put).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo atualizado')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-077
test('FLD-02b field locked by preset (kanban) shows the warning', async ({
  page,
  errors,
}) => {
  const api = await master()
  const k = await getTable(api, 'e2e-kanban')
  const locked = k.fields.find((f) => f.locked && !f.native)
  expect(locked, 'e2e-kanban sem campo travado').toBeTruthy()
  await openField(page, 'e2e-kanban', defined(locked)._id)
  await expect
    .soft(
      page.getByText(
        'Este campo faz parte de uma predefinição e não pode ser alterado ou removido.',
      ),
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
  // Locked and not a dropdown: no "Editar"; a locked dropdown only edits options.
  test.skip(
    defined(locked).type === 'DROPDOWN',
    'campo travado e dropdown: o "Editar" fica para as opcoes',
  )
  await expect.soft(page.getByTestId('field-edit-btn')).toHaveCount(0)
})

// covers: F-FLD-090 F-FLD-104
test('FLD-02c existing relationship: switching the target table must not silently orphan links', async ({
  page,
  errors,
}) => {
  const api = await master()
  const a = await scratchTable(api, 'E2E Destino A')
  const b = await scratchTable(api, 'E2E Destino B')
  const src = await scratchTable(api, 'E2E Origem')
  const aName = defined(a.fields.find((f) => f.slug === 'nome'))
  try {
    const rel = await createField(api, src.slug, {
      name: 'Destino',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: a._id, slug: a.slug },
        field: { _id: aName._id, slug: 'nome' },
        order: 'asc',
      },
    })
    const target = await createRow(api, a.slug, { nome: 'Alvo A1' })
    const row = await createRow(api, src.slug, {
      nome: 'Origem 1',
      destino: [target._id],
    })
    await openField(page, src.slug, rel._id)
    const view = page.getByTestId('field-detail-view')
    await expect.soft(view).toContainText(`Tabela: ${a.slug}`)
    await expect.soft(view).toContainText('Campo: nome')
    await expect.soft(view).toContainText(/Ordem: Crescente/)
    await page.getByTestId('field-edit-btn').click()
    const tbl = page
      .getByTestId('table-field-relationship-table-select')
      .getByRole('combobox')
    await expect
      .soft(
        tbl,
        'tabela de destino de relacionamento existente continua editavel',
      )
      .toBeDisabled()
    expect.soft(errors.unexpected()).toEqual([])
    // Locked (the expected outcome) there is no switch to measure; open (finding above), the switch must not
    // leave the old link pointing to another table.
    test.skip(
      await tbl.isDisabled(),
      'tabela de destino travada (o esperado): nao ha troca a medir',
    )
    await tbl.click()
    await tbl.fill(b.name)
    await page.getByRole('option', { name: b.name }).first().click()
    const put = waitApi(page, 'PUT', new RegExp(`/fields/${rel._id}$`))
    await page.getByTestId('field-update-submit-btn').click()
    const r = await put
    test.skip(r.status() >= 300, 'a API recusou a troca: nenhum vinculo mudou')
    const rows = await listRows(api, src.slug)
    const got = rows.data.find((x) => x._id === row._id)
    // The old link points to a record of another table: orphan data without a warning.
    expect
      .soft(
        JSON.stringify(got?.destino ?? null),
        'vinculo antigo virou orfao apos trocar a tabela',
      )
      .not.toContain(target._id)
  } finally {
    await dropTable(api, src.slug)
    await dropTable(api, a.slug)
    await dropTable(api, b.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-079 F-FLD-080
test('FLD-02d target table deleted: the relationship leaves the source and the field link lands on "nao encontrada"', async ({
  page,
  errors,
}) => {
  // The "broken relationship" state (warning + "Enviar para lixeira" from F-FLD-079/080) is no longer born
  // here: deleting the target table takes the source field with it (relationship-deletion.service.ts
  // `cleanupTable`: clears the column, sends the field to the trash and detaches it from the table). What is left
  // to check is that nothing is orphaned and that the old field link is handled, not "Algo deu errado".
  const api = await master()
  const dst = await scratchTable(api, 'E2E Quebra Dst')
  const src = await scratchTable(api, 'E2E Quebra Src')
  const dName = defined(dst.fields.find((f) => f.slug === 'nome'))
  try {
    const rel = await createField(api, src.slug, {
      name: 'Ligacao',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: dst._id, slug: dst.slug },
        field: { _id: dName._id, slug: 'nome' },
        order: 'asc',
      },
    })
    await dropTable(api, dst.slug)
    const after = await getTable(api, src.slug)
    expect
      .soft(
        after.fields.some((f) => f._id === rel._id),
        'campo de relacionamento ficou na origem apontando para tabela excluida',
      )
      .toBe(false)
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    await page.goto(`/tables/${src.slug}/field/${rel._id}`)
    await waitHydrated(page)
    await expect(page.getByText('Página não encontrada')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
  } finally {
    await dropTable(api, src.slug)
    await dropTable(api, dst.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-071 F-FLD-072 F-FLD-073 F-FLD-074 F-FLD-085 F-FLD-091 F-FLD-092 F-FLD-076
test('FLD-02e states: unknown field, load error, access denied; HTML, category and group views', async ({
  page,
  browser,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Estados', [
    {
      name: 'Aviso',
      type: 'HTML_CONTENT',
      htmlContent: '<p>Conteudo HTML E2E</p>',
    },
    {
      name: 'Area',
      type: 'CATEGORY',
      category: [
        { id: 'x', label: 'X', children: [] },
        { id: 'y', label: 'Y', children: [] },
      ],
    },
    { name: 'Itens', type: 'FIELD_GROUP' },
  ])
  errors.allow({ kind: 'http', status: 404 })
  errors.allow({ kind: 'http', status: 400 })
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'error-screen' })
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'console', text: /Error in route match|Erro forçado/ })
  try {
    const f = (slug: string): FieldDoc =>
      defined(t.fields.find((x) => x.slug === slug))
    await openField(page, t.slug, f('aviso')._id)
    await expect
      .soft(page.getByTestId('field-detail-view'))
      .toContainText('Conteudo HTML E2E')
    await openField(page, t.slug, f('area')._id)
    await expect
      .soft(page.getByTestId('field-detail-view'))
      .toContainText(/2 categoria\(s\) configurada\(s\)|2 categorias/)
    await openField(page, t.slug, f('itens')._id)
    await expect
      .soft(page.getByText('Detalhes do grupo de campos'))
      .toBeVisible()
    await expect
      .soft(
        page
          .getByText('O grupo de campos é composto por outros campos')
          .first(),
      )
      .toBeVisible()
    await expect
      .soft(page.getByTestId('field-detail-view'))
      .toContainText('Tabela do grupo')

    // Unknown field: handled error state.
    await page.goto(`/tables/${t.slug}/field/0123456789abcdef01234567`)
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByText(
            /Houve um erro ao buscar dados do campo|não encontrad|Algo deu errado/i,
          )
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })

    // Slow load (client navigation) shows a skeleton; 500 on the field shows LoadError.
    await openTable(page, t.slug)
    await page.route(
      (u) => u.pathname === `/tables/${t.slug}/fields/${f('area')._id}`,
      async (r) => {
        await new Promise((res) => setTimeout(res, 1500))
        await r.fulfill({
          status: 500,
          json: {
            message: 'Erro forçado pelo teste',
            status: 500,
            code: 'E2E_FORCED',
          },
        })
      },
    )
    await configItem(page, /Editar Area/, 'Gerenciar campos')
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible({ timeout: 5000 })
    await expect
      .soft(
        page
          .getByText(
            /Houve um erro ao buscar dados do campo|Erro ao buscar dados da tabela|Algo deu errado/,
          )
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await dropTable(api, t.slug)
  }
  // Without UPDATE_FIELD: "Acesso negado".
  const s = await getTable(api, 'e2e-membros')
  const ctx = await browser.newContext({ storageState: statePath('t-viewer') })
  const p2 = await ctx.newPage()
  try {
    await p2.goto(
      `/tables/e2e-membros/field/${defined(s.fields.find((x) => x.slug === 'titulo'))._id}`,
    )
    await waitHydrated(p2)
    await expect
      .soft(
        p2.getByTestId('access-denied-page').or(p2.getByTestId('tables-page')),
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(p2.getByTestId('field-edit-btn')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-02f 5xx when saving the field becomes a toast with "Tentar de novo" and keeps the typed input', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Campo500', [
    { name: 'Obs', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
  ])
  const obs = defined(t.fields.find((f) => f.slug === 'obs'))
  errors.allow({ kind: 'http', status: 500, url: /\/fields\// })
  errors.allow({ kind: 'toast-error', text: /Erro ao atualizar o campo/ })
  try {
    await openField(page, t.slug, obs._id)
    await page.getByTestId('field-edit-btn').click()
    await page.getByLabel(/^Título exibido/).fill('Obs alterada')
    await force500(page, new RegExp(`/fields/${obs._id}$`), 'PUT')
    await page.getByTestId('field-update-submit-btn').click()
    await expect
      .soft(toast(page, 'error', 'Erro ao atualizar o campo').first())
      .toBeVisible()
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]')
          .getByRole('button', { name: 'Tentar de novo' })
          .first(),
      )
      .toBeVisible()
    await expect
      .soft(page.getByLabel(/^Título exibido/))
      .toHaveValue('Obs alterada')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
  void choose
})
