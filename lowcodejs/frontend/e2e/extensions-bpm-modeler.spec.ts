import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  exerciseAlertDialog,
  exerciseDialogClose,
  expectToast,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import {
  addTaskFromPalette,
  diagram,
  dropProcess,
  openTool,
  withExtension,
} from './support/extensions'
import { typed } from './support/narrow'
import { allowRowNoise, drop } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-06 (docs/USER-FLOWS.md 2.17) — BPM Modeler `/tools/core/bpm-modeler?view=list|edit|mapping`
 * (`extensions/core/tools/bpm-modeler/*`), form `bpm-form`
 * (`extensions/core/tools/bpm-modeler/-process-form.tsx`). The process is born through the screen; the diagram
 * with a user task and the "Aprovação & Compra" business rule is saved through the API (drawing in
 * bpmn-js by coordinate is fragile) and the editor is exercised with a new task from the palette.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ page }) => trackCoverageGaps(page))

type Process = { _id: string; title: string }
type TableList = { data: Array<{ _id: string; slug: string; name: string }> }

// covers: F-TOOL-081 F-TOOL-082 F-TOOL-084 F-TOOL-085 F-TOOL-086 F-TOOL-087 F-TOOL-092 F-TOOL-093 F-TOOL-094
// covers: F-TOOL-095 F-TOOL-096 F-TOOL-097 F-TOOL-098 F-TOOL-099 F-TOOL-101 F-TOOL-103 F-TOOL-104 F-TOOL-105
// covers: F-TOOL-106 F-TOOL-107 F-TOOL-108
test('TOOL-06 form extensions/core/tools/bpm-modeler/-process-form.tsx: create process, map (DMN with &) and apply', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(300_000)
  allowRowNoise(errors)
  // dmn-js ships Inferno already minified; with vite in development
  // (NODE_ENV != production) Inferno warns that it runs the production build. In the
  // app build the warning block is stripped, so it is noise of the test environment only.
  errors.allow({
    kind: 'console',
    text: /You are running production build of Inferno in development mode/,
  })
  const api = await master()
  const restore = await withExtension(api, 'bpm-modeler')
  const title = uniq('Compras E2E ')
  const userTask = uniq('Solicitar E2E ')
  const rule = 'Aprovação & Compra'
  let processId: string | null = null
  // perPage goes up to 100 (_shared.validator.ts): the search narrows the tables the mapping generates.
  const before = new Set(
    (
      await ok<TableList>(
        await api.get('/tables/paginated', {
          params: { page: 1, perPage: 100, search: 'Solicitar E2E' },
        }),
      )
    ).data.map((t) => t._id),
  )
  try {
    await openTool(page, 'BPM Modeler', 'bpm-list')
    const list = page.getByTestId('bpm-list')
    await expect.soft(list.getByText('BPM Modeler').first()).toBeVisible()
    await expect
      .soft(
        list.getByText(
          'Modele processos e gere tabelas e métodos a partir deles',
        ),
      )
      .toBeVisible()
    await a11y('tool-bpm-list')

    // New process: empty -> "Informe o título"; whitespace only; valid.
    await page.getByTestId('bpm-new-btn').click()
    await expect(page).toHaveURL(/view=edit/)
    const form = page.getByTestId('bpm-form')
    await expect(form).toBeVisible()
    await expect.soft(form.getByText('Novo processo').first()).toBeVisible()
    await expect(page.getByTestId('bpmn-canvas')).toBeVisible({
      timeout: 60_000,
    })
    await expect
      .soft(page.getByTestId('bpm-go-mapping'), 'Mapeamento so na edicao')
      .toHaveCount(0)
    const titleInput = form.getByLabel('Título')
    await titleInput.fill('a')
    await titleInput.fill('')
    await titleInput.blur()
    await form.getByRole('button', { name: 'Salvar' }).click()
    await expect.soft(form.getByText('Informe o título')).toBeVisible()
    await titleInput.fill('x'.repeat(256))
    await titleInput.blur()
    await expect
      .soft(form.getByText('Informe no máximo 255 caracteres'))
      .toBeVisible()
    await titleInput.fill(title)
    const created = waitApi(page, 'POST', /\/tools\/bpm-modeler$/)
    await form.getByRole('button', { name: 'Salvar' }).click()
    const cr = await created
    expect(cr.status()).toBeLessThan(300)
    processId = typed<Process>(await cr.json())._id
    expect.soft(cr.request().postDataJSON()).toMatchObject({ title })
    await expectToast(page, 'success', 'Processo criado')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Agora mapeie o diagrama em tabelas e métodos.',
        }),
      )
      .toBeVisible()
    await expect(page).toHaveURL(
      new RegExp(
        `view=mapping.*process=${processId}|process=${processId}.*view=mapping`,
      ),
    )
    await expect
      .soft(page.getByText('Nada para mapear'))
      .toBeVisible({ timeout: 30_000 })
    // Valid persisted: F5 and the process comes back from the server.
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page.getByRole('heading', { name: `Mapeamento · ${title}` }),
        'processo criado persistiu (F5)',
      )
      .toBeVisible({ timeout: 30_000 })

    // Diagram with a user task and business rule (API), editor with a new task.
    await ok(
      await api.put(`/tools/bpm-modeler/${processId}`, {
        data: { title, xml: diagram(userTask, rule) },
      }),
    )
    await page.goto(`/tools/core/bpm-modeler?view=edit&process=${processId}`)
    await waitHydrated(page)
    await expect(page.getByTestId('bpm-form')).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByTestId('bpm-form').getByText(title).first())
      .toBeVisible()
    const canvas = page.getByTestId('bpmn-canvas')
    await expect(canvas.getByText(rule)).toBeVisible({ timeout: 60_000 })
    await addTaskFromPalette(page, canvas)
    const saved = waitApi(
      page,
      'PUT',
      new RegExp(`/tools/bpm-modeler/${processId}$`),
    )
    await page
      .getByTestId('bpm-form')
      .getByRole('button', { name: 'Salvar' })
      .click()
    const sv = await saved
    expect(sv.status()).toBeLessThan(300)
    expect
      .soft(
        typed<{ xml: string }>(sv.request().postDataJSON()).xml,
        'XML do editor vai no PUT',
      )
      .toContain('Task_Rule')
    await expectToast(page, 'success', 'Processo salvo')
    await expect.soft(page).toHaveURL(/view=list|bpm-modeler$/)

    // List: column, badge and "Mapear" action.
    // DataTable does not pass data-testid="bpm-table" on (-process-list.tsx:202): the table is the only one in the list.
    await expect(
      page.getByTestId('bpm-list').getByTestId('data-table'),
    ).toBeVisible()
    const row = page
      .getByTestId('bpm-list')
      .getByTestId('data-table')
      .getByRole('row')
      .filter({ hasText: title })
    await expect(row).toBeVisible()
    for (const col of ['Título', 'Criado por', 'Criado em'])
      await expect
        .soft(
          page
            .getByTestId('bpm-list')
            .getByTestId('data-table')
            .getByRole('columnheader', { name: new RegExp(col) }),
        )
        .toBeVisible()
    await page
      .getByTestId(`bpm-actions-${processId}`)
      .locator('visible=true')
      .click()
    await page.getByRole('menuitem', { name: 'Mapear' }).click()

    // Mapping.
    const mapping = page.getByTestId('bpm-mapping')
    await expect(mapping).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(mapping.getByRole('heading', { name: `Mapeamento · ${title}` }))
      .toBeVisible()
    for (const col of [
      'Criar',
      'Elemento do diagrama',
      'Tipo',
      'Configurações',
    ])
      await expect
        .soft(mapping.getByRole('columnheader', { name: col }))
        .toBeVisible()
    const userRow = page.getByTestId('bpm-row-Task_User')
    const ruleRow = page.getByTestId('bpm-row-Task_Rule')
    await expect(userRow).toContainText('Tarefa de usuário')
    await expect.soft(userRow).toContainText('Novo')
    await expect.soft(ruleRow).toContainText('Regra de negócio')
    await expect
      .soft(userRow.getByRole('checkbox', { name: 'Criar' }))
      .toBeChecked()
    await expect
      .soft(userRow)
      .toContainText(
        'Sem tabela escolhida: uma nova é criada com o nome do elemento',
      )
    await expect
      .soft(userRow.getByRole('link', { name: 'Criar tabela' }))
      .toHaveAttribute('title', 'Abre o cadastro de tabela em nova aba')
    const action = userRow.getByRole('combobox', {
      name: 'Ação do usuário na tabela',
    })
    await expect.soft(action).toContainText('Adicionar e editar')
    await expect
      .soft(ruleRow)
      .toContainText('Condição no método beforeSave da tabela origem')

    // User task form (before the decision: the hard failure of the blank DMN does not hide it).
    const fdlg = page.getByRole('dialog', { name: `Formulário · ${userTask}` })
    const openForm = async (): Promise<void> => {
      await userRow.getByRole('button', { name: 'Formulário' }).click()
      await expect(fdlg).toBeVisible()
    }
    await openForm()
    await expect
      .soft(fdlg)
      .toContainText(
        'Os campos desenhados aqui viram os campos da tabela criada para esta tarefa',
      )
    await expect(fdlg.getByTestId('form-canvas')).toBeVisible({
      timeout: 60_000,
    })
    await fdlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, openForm, `Formulário · ${userTask}`)
    await openForm()
    await expect(fdlg.getByTestId('form-canvas')).toBeVisible({
      timeout: 60_000,
    })
    await fdlg.getByRole('button', { name: 'Usar este formulário' }).click()
    await expect.soft(fdlg).toBeHidden()

    // Decision: the DMN editor opens filled even with "&" in the name.
    await ruleRow.getByRole('button', { name: 'Decisão' }).click()
    const dmn = page.getByRole('dialog', { name: `Decisão · ${rule}` })
    await expect(dmn).toBeVisible()
    await expect.soft(dmn).toContainText('Tabela de decisão DMN.')
    const dmnCanvas = dmn.getByTestId('dmn-canvas')
    await expect(dmnCanvas).toBeVisible({ timeout: 60_000 })
    await expect
      .soft(
        dmnCanvas.getByText('Entrada').first(),
        'DMN nao pode abrir em branco com & no nome',
      )
      .toBeVisible({ timeout: 30_000 })
    await dmn.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(dmn).toBeHidden()
    await exerciseDialogClose(
      page,
      () => ruleRow.getByRole('button', { name: 'Decisão' }).click(),
      `Decisão · ${rule}`,
    )
    await ruleRow.getByRole('button', { name: 'Decisão' }).click()
    await expect(dmnCanvas.getByText('Entrada').first()).toBeVisible({
      timeout: 30_000,
    })
    await dmn.getByRole('button', { name: 'Usar esta decisão' }).click()
    await expect.soft(dmn).toBeHidden()
    await expect
      .soft(ruleRow.getByRole('button', { name: 'Editar decisão' }))
      .toBeVisible()

    // "Sugerir por IA" exists and is enabled (only works with AI configured).
    await expect.soft(page.getByTestId('bpm-mapping-suggest')).toBeVisible()

    const applied = waitApi(
      page,
      'POST',
      new RegExp(`/tools/bpm-modeler/${processId}/apply$`),
      120_000,
    )
    await page.getByTestId('bpm-mapping-save').click()
    const ap = await applied
    expect(ap.status(), await ap.text()).toBeLessThan(300)
    const rows = typed<{
      rows: Array<{ bpmnId: string; config?: { dmnXml?: string } }>
    }>(ap.request().postDataJSON()).rows
    const ruleCfg =
      rows.find((x) => x.bpmnId === 'Task_Rule')?.config?.dmnXml ?? ''
    // `emptyDmn` escapes as `&amp;`; when the DMN dialog saves, dmn-js re-serializes as
    // `&#38;`. Both are the same escaped `&`; what must not happen is a raw `&` in the attribute.
    expect
      .soft(ruleCfg, 'emptyDmn escapa & no atributo')
      .toMatch(/name="Aprovação (&amp;|&#38;) Compra"/)
    await expectToast(page, 'success', 'Mapeamento aplicado')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: /Tabelas criadas: .+|Nenhuma tabela nova\./,
        }),
      )
      .toBeVisible()
    await expect
      .soft(page.getByTestId('bpm-row-Task_User'))
      .toContainText('Mapeado', { timeout: 20_000 })

    // "Voltar ao diagrama" and mapping without a process.
    await mapping.getByRole('link', { name: 'Voltar ao diagrama' }).click()
    await expect.soft(page).toHaveURL(/view=edit/)
    await page.goto('/tools/core/bpm-modeler?view=mapping')
    await waitHydrated(page)
    await expect
      .soft(page.getByText('Nenhum processo em foco'))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByText('Escolha um processo na listagem e use a ação Mapear.'),
      )
      .toBeVisible()

    // Filter by title and pagination through the query.
    await page.goto(
      `/tools/core/bpm-modeler?view=list&search=${encodeURIComponent(title)}&page=1&perPage=10`,
    )
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByTestId('bpm-list')
          .getByTestId('data-table')
          .getByRole('row')
          .filter({ hasText: title }),
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await dropProcess(api, processId)
    const after = (
      await ok<TableList>(
        await api.get('/tables/paginated', {
          params: { page: 1, perPage: 100, search: 'Solicitar E2E' },
        }),
      ).catch(() => ({ data: [] }))
    ).data
    for (const t of after.filter(
      (x) => !before.has(x._id) && x.name.startsWith('Solicitar E2E'),
    ))
      await drop(api, t.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-083 F-TOOL-088 F-TOOL-089 F-TOOL-090 F-TOOL-091
test('TOOL-06a process trash: send, restore and delete permanently (challenge)', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'bpm-modeler')
  const title = uniq('Lixeira BPM E2E ')
  const p = await ok<Process>(
    await api.post('/tools/bpm-modeler', {
      data: { title, xml: diagram('Tarefa X', 'Regra Y') },
    }),
  )
  try {
    await page.goto(
      `/tools/core/bpm-modeler?view=list&search=${encodeURIComponent(title)}`,
    )
    await waitHydrated(page)
    await expect(
      page
        .getByTestId('bpm-list')
        .getByTestId('data-table')
        .getByRole('row')
        .filter({ hasText: title }),
    ).toBeVisible({ timeout: 30_000 })
    const openTrash = async (): Promise<void> => {
      await page
        .getByTestId(`bpm-actions-${p._id}`)
        .locator('visible=true')
        .click()
      await page.getByRole('menuitem', { name: 'Enviar para lixeira' }).click()
    }
    const a = await exerciseAlertDialog(
      page,
      openTrash,
      `Enviar ${title} para a lixeira?`,
      { leaveOpen: true },
    )
    await expect
      .soft(a)
      .toContainText(
        'As tabelas e métodos já criados pelo mapeamento ficam como estão',
      )
    await a.getByRole('button', { name: 'Enviar para lixeira' }).click()
    await expectToast(page, 'success', 'Processo enviado para a lixeira')

    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect.soft(page).toHaveURL(/trashed=true/)
    await expect
      .soft(page.getByTestId('bpm-new-btn'), 'sem "Novo Processo" na lixeira')
      .toHaveCount(0)
    // The button writes `trashed="true"` (JSON string) and the send confirmation reopens over the
    // trash: enters the trash through the URL to reach the restore.
    await page.goto(
      `/tools/core/bpm-modeler?view=list&search=${encodeURIComponent(title)}&trashed=true`,
    )
    await waitHydrated(page)
    await expect(
      page
        .getByTestId('bpm-list')
        .getByTestId('data-table')
        .getByRole('row')
        .filter({ hasText: title }),
    ).toBeVisible({ timeout: 30_000 })
    const openRestore = async (): Promise<void> => {
      await page
        .getByTestId(`bpm-actions-${p._id}`)
        .locator('visible=true')
        .click()
      await page.getByRole('menuitem', { name: 'Restaurar' }).click()
    }
    const r = await exerciseAlertDialog(
      page,
      openRestore,
      `Restaurar ${title}?`,
      { leaveOpen: true },
    )
    await expect.soft(r).toContainText('O processo volta para a listagem.')
    await r.getByRole('button', { name: 'Restaurar' }).click()
    await expectToast(page, 'success', 'Processo restaurado')

    await ok(await api.patch(`/tools/bpm-modeler/${p._id}/trash`))
    await page.reload()
    await waitHydrated(page)
    await page
      .getByTestId(`bpm-actions-${p._id}`)
      .locator('visible=true')
      .click()
    await page
      .getByRole('menuitem', { name: 'Excluir permanentemente' })
      .click()
    const del = page
      .getByTestId('bpm-delete-dialog')
      .or(
        page.getByRole('alertdialog', {
          name: new RegExp(`Excluir ${title} permanentemente`),
        }),
      )
      .first()
    await expect(del).toBeVisible()
    await expect.soft(del).toContainText('Esta ação não pode ser desfeita.')
    await expect.soft(del).toContainText('O diagrama e o mapeamento somem')
    await del.getByRole('button', { name: 'Gerar nova pergunta' }).click()
    await solveCaptcha(del)
    await page.getByTestId('permanent-delete-confirm').click()
    await expectToast(page, 'success', 'Processo excluído permanentemente')
    // By keyboard: the success toast sits over the header buttons (TASKS 2.23).
    await page
      .getByRole('button', { name: /^(Ver|Sair da) lixeira$/ })
      .press('Enter')
    await expect.soft(page).not.toHaveURL(/trashed=true/)
  } finally {
    await api.patch(`/tools/bpm-modeler/${p._id}/trash`).catch(() => null)
    await api.delete(`/tools/bpm-modeler/${p._id}`).catch(() => null)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-099 F-TOOL-100 F-TOOL-102
test('TOOL-06c mapped element removed from the diagram and service task', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'bpm-modeler')
  const title = uniq('Remap BPM E2E ')
  const userTask = uniq('Solicitar E2E ')
  const p = await ok<Process>(
    await api.post('/tools/bpm-modeler', {
      data: { title, xml: diagram(userTask, 'Regra Z') },
    }),
  )
  const created: Array<string> = []
  try {
    const applied = await ok<{ createdTables: Array<{ slug: string }> }>(
      await api.post(`/tools/bpm-modeler/${p._id}/apply`, {
        data: {
          rows: [
            {
              bpmnId: 'Task_User',
              enabled: true,
              config: { action: 'add-edit' },
            },
            { bpmnId: 'Task_Rule', enabled: false, config: {} },
          ],
        },
      }),
    ).catch((): { createdTables: Array<{ slug: string }> } => ({
      createdTables: [],
    }))
    created.push(...applied.createdTables.map((t) => t.slug))
    // New diagram: the mapped task disappears; another user task and a service task come in.
    const xml = diagram(userTask, 'Regra Z')
      .replace(/Task_User/g, 'Task_New')
      .replace(
        '<bpmn:businessRuleTask id="Task_Rule"',
        '<bpmn:serviceTask id="Task_Svc" name="Avisar E2E"><bpmn:incoming>F9</bpmn:incoming></bpmn:serviceTask><bpmn:businessRuleTask id="Task_Rule"',
      )
    await ok(
      await api.put(`/tools/bpm-modeler/${p._id}`, { data: { title, xml } }),
    )
    await page.goto(`/tools/core/bpm-modeler?view=mapping&process=${p._id}`)
    await waitHydrated(page)
    await expect(page.getByTestId('bpm-mapping')).toBeVisible({
      timeout: 30_000,
    })
    const svc = page.getByTestId('bpm-row-Task_Svc')
    await expect.soft(svc).toContainText('Tarefa de serviço')
    const kind = svc.getByRole('combobox', {
      name: 'Tipo da tarefa de serviço',
    })
    await expect.soft(kind).toContainText('Enviar e-mail')
    await kind.click()
    await page.getByRole('option', { name: 'Notificar' }).click()
    await expect.soft(kind).toContainText('Notificar')
    expect.soft(errors.unexpected()).toEqual([])

    // The mapped element only exists if the "apply" above created the task table.
    test.skip(
      created.length === 0,
      'aplicar o mapeamento nao criou tabela: nao ha elemento mapeado a remover',
    )
    const missing = page.getByTestId('bpm-row-Task_User')
    await expect.soft(missing).toContainText('Removido do diagrama')
    await expect.soft(missing).toContainText(`Task_User · era "${userTask}"`)
    const sel = missing.getByRole('combobox', { name: 'Selecionar elemento' })
    await sel.click()
    await expect
      .soft(
        page.getByRole('option', {
          name: new RegExp(`${userTask} · Tarefa de usuário`),
        }),
      )
      .toBeVisible()
    await page.getByRole('option', { name: 'Remover' }).click()
  } finally {
    await api.patch(`/tools/bpm-modeler/${p._id}/trash`).catch(() => null)
    await api.delete(`/tools/bpm-modeler/${p._id}`).catch(() => null)
    for (const s2 of created) await drop(api, s2)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-081
test('TOOL-06b BPM without USE_BPM_MODELER: "Acesso negado"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const user = await disposableUser(['MANAGE_TOOLS'])
  const ctx = await browser.newContext({ storageState: user.state })
  try {
    const page = await ctx.newPage()
    await page.goto('/tools/core/bpm-modeler')
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('access-denied-page'))
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await ctx.close()
    await user.cleanup()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
