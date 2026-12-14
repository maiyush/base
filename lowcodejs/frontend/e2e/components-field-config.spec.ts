import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { createRow, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  openCreate,
  submit,
  toast,
  waitApi,
} from './support/base-ui'
import { alnum } from './support/env'
import { asText, defined, typed } from './support/narrow'
import { allowEditorNoise, drop } from './support/rich-editor'
import { scratch } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { formatTrigger, typeTrigger } from './support/tables'
import { expect, test } from './support/test'
import { dragBySteps } from './support/views'

/**
 * CMP-22..24 — field settings (`components/common/dynamic-table/table-config/**`,
 * `table-selectors/table-combobox.tsx`, `selectors/field-combobox.tsx`) and tree editor
 * (`components/common/tree-editor/**`: TreeEditor in the CATEGORY field form, TreeList in the
 * record's category field). All on a disposable table. Map: section 11.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-DYN-026 F-DYN-027 F-DYN-028 F-DYN-029 F-DYN-030 F-DYN-031 F-DYN-032 F-DYN-033 F-DYN-034 F-DYN-038
// covers: F-DYN-039 F-DYN-040 F-DYN-041 F-DYN-042 F-DYN-019 F-DYN-020 F-RTE-011
test('CMP-22 field form: types and formats per type, dropdown options (chips: color, rename, remove, reorder), default, chip limit and validations', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await scratch(api, 'Campo')
  try {
    await openCreate(page, t.slug)
    // Type: placeholder and the 13 options.
    await expect
      .soft(typeTrigger(page))
      .toContainText('Selecione o tipo do campo')
    await typeTrigger(page).click()
    for (const o of [
      'Texto curto',
      'Texto longo',
      'Dropdown',
      'Arquivo',
      'Data',
      'Relacionamento',
      'Grupo de campos',
      'Categoria',
      'Reação',
      'Avaliação',
      'Usuário',
      'Grupos de usuários',
      'Conteúdo HTML',
    ])
      await expect
        .soft(page.getByRole('option', { name: o, exact: true }), `tipo ${o}`)
        .toBeVisible()
    await page.keyboard.press('Escape')
    // Empty submit: "Selecione o tipo".
    await page.getByTestId('create-field-submit-btn').click()
    await expect.soft(page.getByText('Selecione o tipo')).toBeVisible()
    // Formats per type.
    const formats: Record<string, Array<string>> = {
      'Texto curto': [
        'Alfanumérico',
        'Inteiro',
        'Decimal',
        'URL',
        'E-mail',
        'Senha',
        'Telefone',
        'CNPJ',
        'CPF',
      ],
      'Texto longo': ['Área de texto', 'Editor rico'],
      Data: [
        'DD/MM/AAAA',
        'MM/DD/AAAA',
        'AAAA/MM/DD',
        'DD/MM/AAAA hh:mm:ss',
        'AAAA-MM-DD',
        'DD-MM-AAAA hh:mm:ss',
      ],
    }
    for (const [type, list] of Object.entries(formats)) {
      await choose(page, typeTrigger(page), type)
      await formatTrigger(page).click()
      for (const f of list)
        await expect
          .soft(
            page.getByRole('option', { name: f, exact: true }),
            `${type}: ${f}`,
          )
          .toBeVisible()
      await page.keyboard.press('Escape')
    }
    // Rich long text: FieldEditor of the default value with a counter.
    await choose(page, typeTrigger(page), 'Texto longo')
    await choose(page, formatTrigger(page), 'Editor rico')
    // Long text + rich Editor always mounts the default value FieldEditor
    // (field-form-sections.tsx).
    const fe = page.getByTestId('field-editor')
    await fe.locator('.ProseMirror[contenteditable="true"]').click()
    await page.keyboard.type('abc')
    await expect
      .soft(fe.locator('[data-slot="editor-char-count"]'))
      .toHaveText('3 caracteres')
    // Short text validations (chips combobox with "servidor"), Greater or less than, Different from.
    await choose(page, typeTrigger(page), 'Texto curto')
    const val = page.getByTestId('table-field-validations-field')
    await expect(val).toBeVisible()
    const vInput = val.getByRole('combobox').first()
    await expect
      .soft(vInput)
      .toHaveAttribute('placeholder', 'Selecione validações…')
    await vInput.click()
    for (const v of [
      'Não vazio',
      'É e-mail',
      'É numérico',
      'É URL',
      'É CPF',
      'Valor único',
    ])
      await expect
        .soft(
          page.getByRole('option', { name: new RegExp(v) }).first(),
          `validacao ${v}`,
        )
        .toBeVisible()
    await expect
      .soft(page.getByRole('option', { name: /Valor único/ }).first())
      .toContainText('servidor')
    await page
      .getByRole('option', { name: /Não vazio/ })
      .first()
      .click()
    await vInput.fill('zzqq')
    await expect
      .soft(page.getByText('Nenhuma validação encontrada. Tente outro termo.'))
      .toBeVisible()
    await page.keyboard.press('Escape')
    await val.getByText('Maior ou menor que').click()
    await val.getByPlaceholder('Mínimo').fill('1')
    await val.getByPlaceholder('Máximo').fill('9')
    await val.getByText('Diferente de').click()
    await val
      .getByPlaceholder('Valores não permitidos (separados por vírgula)')
      .fill(' a , ,b ')
    // Type without validations: the create form only draws "Validações" for text, user and user
    // group (field-fields-create.tsx); on "Reação" the block does not even show.
    await choose(page, typeTrigger(page), 'Reação')
    await expect
      .soft(page.getByTestId('table-field-validations-field'))
      .toHaveCount(0)

    // Dropdown: options, chips and default.
    await choose(page, typeTrigger(page), 'Dropdown')
    await page.getByLabel(/^Título exibido/).fill('Prioridade')
    const opts = page.getByTestId('table-field-dropdown-options')
    // The typing field (data-slot=input); each chip has an input[type=color] before it.
    const input = opts.locator('input[data-slot="input"]')
    const add = page.getByTestId('table-field-dropdown-options-add-btn')
    await expect.soft(add).toHaveAttribute('aria-label', 'Adicionar opção')
    await expect.soft(add).toBeDisabled()
    const def = page.getByTestId('table-field-dropdown-default-value')
    await expect
      .soft(def.getByRole('combobox'), 'padrao desabilitado sem opcoes')
      .toBeDisabled()
    await input.fill('Alta')
    await add.click()
    await input.fill('Media')
    await input.press('Enter')
    await input.fill('Baixa')
    await input.press('Enter')
    await input.fill('ALTA')
    await input.press('Enter')
    const chips = opts.locator('[data-slot="combobox-sortable-chip"]')
    await expect
      .soft(chips, 'repetida (sem diferenciar maiusculas) ignorada')
      .toHaveCount(3)
    // Color: dot with a hex title.
    // The chip also carries the move buttons ("Mover … para a esquerda",
    // MoveButtons), so the color dot is picked by its own title.
    await expect
      .soft(
        chips
          .first()
          .locator('button[title^="#"], button[title*="Escolher cor"]')
          .first(),
      )
      .toBeVisible()
    // Rename by double click.
    await chips.filter({ hasText: 'Media' }).getByText('Media').dblclick()
    const ren = chips.locator('input[type="text"]').first()
    await ren.fill('Normal')
    await ren.press('Enter')
    await expect.soft(chips.filter({ hasText: 'Normal' })).toHaveCount(1)
    // Remove (X without aria-label).
    await chips.filter({ hasText: 'Baixa' }).locator('button').last().click()
    await expect.soft(chips).toHaveCount(2)
    // Reorder by dragging the handle.
    const handle = chips.nth(1).locator('button').first()
    await dragBySteps(page, handle, chips.first())
    // Default: "Sem valor padrão" + options.
    await def.getByRole('combobox').click()
    await expect
      .soft(page.getByRole('option', { name: 'Sem valor padrão' }))
      .toBeVisible()
    await page.getByRole('option', { name: 'Alta' }).click()
    // Chip limit (only with multiple).
    await page.getByRole('switch', { name: 'Permitir múltiplos' }).click()
    const lim = page.getByTestId('table-field-visible-chips-limit-input')
    await expect
      .soft(lim)
      .toHaveAttribute('placeholder', 'Sem limite (exibe todos)')
    await expect
      .soft(page.getByText('Deixe vazio para exibir todos.', { exact: false }))
      .toBeVisible()
    await lim.fill('2')
    const f = await submit(page, t.slug)
    expect.soft(f.dropdown?.length).toBe(2)
    expect
      .soft(f.dropdown?.map((o) => o.label).sort())
      .toEqual(['Alta', 'Normal'])
    expect.soft(f.visibleChipsLimit).toBe(2)
    await expect
      .soft(toast(page, 'success', 'Campo criado').first())
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-DYN-043 F-DYN-044 F-DYN-045 F-DYN-046 F-DYN-047 F-DYN-053 F-DYN-054 F-CMP-045 F-DYN-035 F-CMP-049 F-CMP-051
test('CMP-22a relationship (table, displayed field, order, on delete, cardinality) and default date', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  const api = await master()
  const t = await scratch(api, 'Rel')
  try {
    await openCreate(page, t.slug)
    await page.getByLabel(/^Título exibido/).fill('Ligado')
    await choose(page, typeTrigger(page), 'Relacionamento')
    const tsel = page.getByTestId('table-field-relationship-table-select')
    const tInput = tsel.getByRole('combobox').first()
    await expect
      .soft(tInput)
      .toHaveAttribute('placeholder', /Selecione uma tabela/)
    await page.getByTestId('create-field-submit-btn').click()
    await expect.soft(page.getByText('Informe a tabela')).toBeVisible()
    await tInput.click()
    await expect
      .soft(page.getByText('Carregando…').or(page.getByRole('option').first()))
      .toBeVisible()
    await tInput.fill('E2E Alvo')
    await page
      .getByRole('option', { name: /E2E Alvo/ })
      .first()
      .click()
    // Displayed field: FieldCombobox (label + slug).
    const fsel = page.getByTestId('table-field-relationship-field-select')
    await expect(fsel).toBeVisible()
    const fInput = fsel.getByRole('combobox').first()
    await fInput.click()
    await expect
      .soft(page.getByRole('option', { name: /Nome/ }).first())
      .toContainText('nome')
    await fInput.fill('zzqq')
    await expect
      .soft(page.getByText('Nenhum campo encontrado. Tente outro termo.'))
      .toBeVisible()
    await fInput.fill('Nome')
    await page.getByRole('option', { name: /Nome/ }).first().click()
    // Order.
    const osel = page
      .getByTestId('table-field-relationship-order-select')
      .getByRole('combobox')
    await osel.click()
    await expect
      .soft(page.getByRole('option', { name: 'Ascendente' }))
      .toBeVisible()
    await page.getByRole('option', { name: 'Descendente' }).click()
    // On delete.
    const dsel = page
      .getByTestId('table-field-relationship-on-delete-select')
      .getByRole('combobox')
    await dsel.click()
    for (const o of [
      'Ao excluir: apenas desvincular (padrão)',
      'Ao excluir: remover os dependentes',
      'Ao excluir: bloquear se houver vínculo',
    ])
      await expect.soft(page.getByRole('option', { name: o })).toBeVisible()
    await page
      .getByRole('option', { name: 'Ao excluir: remover os dependentes' })
      .click()
    // Cardinality (read only).
    const card = page.getByTestId('table-field-relationship-cardinality')
    await expect.soft(card).toContainText('Cardinalidade')
    await expect
      .soft(card)
      .toContainText(/1:1 \(um para um\)|1:N \(um para muitos\)/)
    // In the relationship the "multiple" is the cardinality question, not the "Permitir múltiplos"
    // of the other types: "Um registro de <esta> pode ter vários de <alvo>?" (the 1st of the two switches).
    await page
      .getByRole('switch', { name: /^Um registro de .+ pode ter vários de / })
      .first()
      .click()
    await expect
      .soft(card)
      .toContainText(/1:N \(um para muitos\)|N:N \(muitos para muitos\)/)
    const f = await submit(page, t.slug)
    expect.soft(JSON.stringify(f.relationship)).toContain('"order":"desc"')
    expect.soft(JSON.stringify(f.relationship)).toContain('CASCADE')

    // Default date: SingleDatepicker (placeholder "Sem valor padrão"), saves ISO.
    await openCreate(page, t.slug)
    await page.getByLabel(/^Título exibido/).fill('Quando')
    await choose(page, typeTrigger(page), 'Data')
    await choose(page, formatTrigger(page), 'DD/MM/AAAA')
    const dd = page.getByTestId('table-field-date-default-value')
    const di = dd.getByTestId('datepicker-input')
    await expect.soft(di).toHaveAttribute('placeholder', 'Sem valor padrão')
    await di.click()
    await di.pressSequentially('15032026')
    await di.blur()
    const f2 = await submit(page, t.slug)
    expect
      .soft(asText(f2.defaultValue ?? ''), 'data padrao em ISO')
      .toMatch(/^2026-03-1[45]T/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-TREE-001 F-TREE-002 F-TREE-003 F-TREE-004 F-TREE-005 F-TREE-006 F-TREE-007 F-TREE-008 F-TREE-009 F-TREE-010
// covers: F-TREE-011 F-TREE-012 F-TREE-013 F-TREE-014 F-TREE-015 F-TREE-016 F-TREE-017 F-TREE-018 F-TREE-019 F-TREE-020
// covers: F-TREE-021 F-TREE-022 F-DYN-036 F-DYN-037
test('CMP-23 category TreeEditor: add root/child, selectable, inline edit, delete, expand, drag to organize and default', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await scratch(api, 'Arvore')
  try {
    await openCreate(page, t.slug)
    await page.getByLabel(/^Título exibido/).fill('Setor')
    await choose(page, typeTrigger(page), 'Categoria')
    const tree = page
      .getByTestId('table-field-category-tree')
      .getByTestId('tree-node')
    await expect(tree).toBeVisible()
    await expect.soft(tree).toHaveAttribute('data-slot', 'tree-editor')
    // Empty.
    await expect.soft(tree.getByText('Nenhum item selecionado')).toBeVisible()
    await expect
      .soft(tree.getByText('Clique em "Adicionar" para começar'))
      .toBeVisible()
    await page.getByTestId('create-field-submit-btn').click()
    await expect.soft(page.getByText('Informe a categoria')).toBeVisible()
    // New item: title, placeholder, Salvar disabled when empty, Escape cancels.
    const addRoot = tree.getByRole('button', { name: 'Adicionar', exact: true })
    await addRoot.click()
    const form = tree.getByTestId('tree-add-node-form')
    await expect.soft(form.getByText('Novo item')).toBeVisible()
    const inp = form.getByTestId('tree-add-node-input')
    await expect.soft(inp).toHaveAttribute('placeholder', 'Nome do item…')
    await expect.soft(inp).toBeFocused()
    await expect
      .soft(form.getByTestId('tree-add-node-submit-btn'))
      .toBeDisabled()
    await inp.fill('   ')
    await expect
      .soft(form.getByTestId('tree-add-node-submit-btn'), 'so espacos = vazio')
      .toBeDisabled()
    await inp.press('Escape')
    await expect.soft(form).toBeHidden()
    // Cancel.
    await addRoot.click()
    await tree.getByTestId('tree-add-node-input').fill('Descartado')
    await tree
      .getByTestId('tree-add-node-form')
      .getByRole('button', { name: 'Cancelar' })
      .click()
    await expect.soft(tree.getByText('Descartado')).toHaveCount(0)
    // Enter saves (does not submit the field form); Selecionavel checked by default.
    const posts: Array<string> = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/fields$/.test(r.url()))
        posts.push(r.url())
    })
    const openRootForm = async (): Promise<void> => {
      await addRoot.click()
      // The id goes to the hidden input; data-checked sits on the Checkbox span (data-slot=checkbox).
      await expect
        .soft(
          tree
            .getByTestId('tree-add-node-form')
            .locator('[data-slot="checkbox"]'),
        )
        .toHaveAttribute('data-checked', /.*/)
    }
    const saveByEnter = async (label: string): Promise<void> => {
      await tree.getByTestId('tree-add-node-input').fill(`  ${label}  `)
      await tree.getByTestId('tree-add-node-input').press('Enter')
    }
    for (const label of ['Comercial', 'Tecnico']) {
      await openRootForm()
      await saveByEnter(label)
    }
    // "Suporte" is born non-selectable.
    await openRootForm()
    await tree.getByText('Selecionável').click()
    await saveByEnter('Suporte')
    expect
      .soft(posts, 'Enter no nome do item nao submete o form do campo')
      .toEqual([])
    const item = (label: string): Locator =>
      tree
        .getByTestId('tree-node-item')
        .filter({ hasText: new RegExp(`^${label}$`) })
        .first()
    await expect(item('Comercial')).toBeVisible()
    // Select (click), buttons of the selected one.
    await item('Comercial').click()
    await expect
      .soft(item('Comercial'))
      .toHaveAttribute('aria-selected', 'true')
    await item('Comercial')
      .getByRole('button', { name: 'Adicionar subitem' })
      .click()
    await expect
      .soft(
        tree
          .getByTestId('tree-add-node-form')
          .getByText('Adicionar em "Comercial"'),
      )
      .toBeVisible()
    await tree.getByTestId('tree-add-node-input').fill('Vendas')
    await tree.getByTestId('tree-add-node-submit-btn').click()
    await expect(item('Vendas')).toBeVisible()
    // Add (root) even with a node selected.
    await item('Vendas').click()
    await addRoot.click()
    await expect
      .soft(tree.getByTestId('tree-add-node-form').getByText('Novo item'))
      .toBeVisible()
    await tree.getByTestId('tree-add-node-input').press('Escape')
    // Inline edit: Escape cancels, empty does not save, Enter saves.
    await item('Tecnico').click()
    await item('Tecnico').getByTestId('tree-node-edit-btn').click()
    const ie = tree.getByTestId('tree-inline-editor-input')
    await expect(ie).toBeFocused()
    await ie.fill('')
    await expect
      .soft(tree.getByTestId('tree-inline-editor-save-btn'))
      .toBeDisabled()
    await ie.press('Escape')
    await expect.soft(item('Tecnico')).toBeVisible()
    await item('Tecnico').click()
    await item('Tecnico').getByTestId('tree-node-edit-btn').click()
    await tree.getByTestId('tree-inline-editor-input').fill('Tecnologia')
    await tree
      .getByTestId('tree-inline-editor')
      .getByRole('button', { name: 'Salvar' })
      .click()
    await expect.soft(item('Tecnologia')).toBeVisible()
    await item('Tecnologia').click()
    await item('Tecnologia').getByTestId('tree-node-edit-btn').click()
    await tree
      .getByTestId('tree-inline-editor')
      .getByRole('button', { name: 'Cancelar' })
      .click()
    // Expand/Collapse only changes the height.
    await tree.getByRole('button', { name: 'Expandir' }).click()
    await expect
      .soft(tree.getByRole('button', { name: 'Recolher' }))
      .toBeVisible()
    await tree.getByRole('button', { name: 'Recolher' }).click()
    // Organize: aria-label toggles; handles show; action buttons disappear; click does not select.
    // The control is a Toggle named "Organizar" (tree-node.tsx); the title carries the action.
    const org = tree.getByRole('button', { name: 'Organizar', exact: true })
    await expect.soft(org).toHaveAttribute('title', 'Ativar organização')
    await expect.soft(org).toHaveAttribute('aria-pressed', 'false')
    await org.click()
    await expect.soft(org).toHaveAttribute('aria-pressed', 'true')
    await expect.soft(org).toHaveAttribute('title', 'Desativar organização')
    const handles = tree.getByRole('button', { name: /^Arrastar / })
    expect.soft(await handles.count()).toBeGreaterThanOrEqual(4)
    await expect.soft(tree.getByTestId('tree-node-edit-btn')).toHaveCount(0)
    // Drag "Suporte" over "Comercial" (top third = Drop above).
    const orderOf = async (): Promise<Array<string>> =>
      tree.getByTestId('tree-node-item').allInnerTexts()
    const before = (await orderOf()).map((s) => s.trim())
    const sup = item('Suporte').getByRole('button', { name: /^Arrastar / })
    // "Comercial" is already on screen (above): it has a box.
    const tgt = defined(
      await item('Comercial').boundingBox(),
      'caixa de "Comercial"',
    )
    const a = defined(await sup.boundingBox())
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(a.x + 10, a.y + 5, { steps: 3 })
    await page.mouse.move(tgt.x + 20, tgt.y + 3, { steps: 12 })
    await expect
      .soft(
        tree.getByText(/Soltar acima|Soltar aqui|Soltar abaixo/).first(),
        'indicador de destino durante o arraste',
      )
      .toBeVisible()
    await page.mouse.up()
    const after = (await orderOf()).map((s) => s.trim())
    expect
      .soft(after.join('|'), 'arrastar reordena os irmaos')
      .not.toBe(before.join('|'))
    // Keyboard: focus on the handle, Space picks up, arrow, Space drops.
    await item('Tecnologia')
      .getByRole('button', { name: /^Arrastar / })
      .focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    await org.click()
    // Deleting an item removes it with its children, without confirmation.
    await item('Comercial').click()
    await item('Comercial').getByTestId('tree-node-delete-btn').click()
    await expect.soft(item('Vendas'), 'excluir remove os filhos').toHaveCount(0)
    await addRoot.click()
    await tree.getByTestId('tree-add-node-input').fill('Comercial')
    await tree.getByTestId('tree-add-node-input').press('Enter')
    // Default value: "Sem valor padrão" + Parent > Child path (includes non-selectable ones).
    const def = page
      .getByTestId('table-field-category-default-value')
      .getByRole('combobox')
    await def.click()
    // Tree items are role=option too: scope to the open Select popup.
    const popup = page.locator('[data-slot="select-content"]')
    await expect
      .soft(popup.getByRole('option', { name: 'Sem valor padrão' }))
      .toBeVisible()
    await expect
      .soft(popup.getByRole('option', { name: /Suporte/ }))
      .toBeVisible()
    await popup
      .getByRole('option', { name: /Tecnologia/ })
      .first()
      .click()
    const f = await submit(page, t.slug)
    const cat = JSON.stringify(f.category)
    expect.soft(cat).toContain('Tecnologia')
    expect
      .soft(cat)
      .toMatch(
        /"label":"Suporte"[^}]*"selectable":false|"selectable":false[^}]*"label":"Suporte"/,
      )
    expect.soft(cat, 'rotulo salvo com trim').not.toContain('  Comercial')
    // Persisted: F5 on the field detail shows the 3 roots added by tree-add-node-form.
    await page.goto(`/tables/${t.slug}/field/${f._id}`)
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('field-detail-view'))
      .toContainText('3 categorias configuradas', { timeout: 30_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-TREE-023 F-TREE-024 F-TREE-025 F-TREE-027 F-TREE-028 F-CMP-049 F-CMP-050 F-CMP-051 F-CMP-052 F-CMP-053
// covers: F-CMP-055 F-CMP-056 F-CMP-054
test('CMP-24 record: category TreeList (expand, non-selectable, single replaces) and datepicker (mask, blur, calendar, month/year)', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await scratch(api, 'Datas', [
    { name: 'Quando', type: 'DATE', format: 'dd/MM/yyyy' },
    {
      name: 'Setor',
      type: 'CATEGORY',
      category: [
        {
          id: 'prod',
          label: 'Produto',
          selectable: false,
          children: [
            { id: 'soft', label: 'Software', children: [] },
            { id: 'hard', label: 'Hardware', children: [] },
          ],
        },
        { id: 'serv', label: 'Serviço', children: [] },
      ],
    },
  ])
  try {
    const id = (await createRow(api, t.slug, { nome: alnum('Data') }))._id
    await page.goto(`/tables/${t.slug}/row/${id}/edit`)
    await waitHydrated(page)
    const fields = page.getByTestId('create-row-fields')
    await expect(fields).toBeVisible({ timeout: 30_000 })
    // Datepicker.
    const dp = fields.getByTestId('datepicker').first()
    await expect(dp).toBeVisible()
    const di = dp.getByTestId('datepicker-input')
    await expect.soft(di).toHaveAttribute('placeholder', 'DD/MM/AAAA')
    await di.click()
    await di.pressSequentially('3102202')
    await expect.soft(di, 'mascara insere as barras').toHaveValue('31/02/202')
    await di.pressSequentially('6')
    await di.blur()
    await expect
      .soft(di, '31/02 invalido volta ao ultimo valido (vazio)')
      .toHaveValue('')
    await di.click()
    await di.pressSequentially('15032026')
    await di.blur()
    await expect.soft(di).toHaveValue('15/03/2026')
    await expect
      .soft(dp.getByRole('button', { name: 'Limpar data' }))
      .toBeVisible()
    // Calendar: "Abrir calendário" button, days, week, navigation, month/year.
    const cal = dp.getByTestId('datepicker-calendar-btn')
    await expect.soft(cal).toHaveAttribute('aria-label', 'Abrir calendário')
    await cal.click()
    const calendar = page.getByTestId('datepicker-calendar')
    await expect(calendar).toBeVisible()
    for (const d of ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'])
      await expect.soft(calendar.getByText(d, { exact: true })).toBeVisible()
    // shadcn Calendar (react-day-picker, captionLayout="dropdown"): month and
    // year are native <select>; the day has an accessible name with the full date.
    const monthSel = calendar.getByRole('combobox', { name: 'Escolha o mês' })
    const yearSel = calendar.getByRole('combobox', { name: 'Escolha o ano' })
    await expect.soft(monthSel).toHaveValue('2')
    await calendar.getByRole('button', { name: 'Próximo mês' }).click()
    await expect.soft(monthSel, 'Abr').toHaveValue('3')
    await calendar.getByRole('button', { name: 'Mês anterior' }).click()
    await expect.soft(monthSel).toHaveValue('2')
    await monthSel.selectOption({ label: 'Jun' })
    await expect.soft(monthSel).toHaveValue('5')
    await expect.soft(yearSel).toHaveValue('2026')
    await yearSel.selectOption('2027')
    await monthSel.selectOption({ label: 'Jan' })
    await calendar
      .getByRole('button', { name: /20 de janeiro de 2027/ })
      .click()
    await expect.soft(calendar, 'selecao unica fecha o popover').toBeHidden()
    await expect.soft(di).toHaveValue('20/01/2027')
    // TreeList: children collapsed, expand, non-selectable, single replaces.
    // The category trigger is named by its label ("Setor", `id` + `FieldLabel` in
    // table-row-category-field.tsx); the placeholder is only the button text.
    const catTrigger = fields.locator(
      'button[data-testid="table-row-category"]',
    )
    await expect.soft(catTrigger).toContainText('Selecione setor')
    await catTrigger.click()
    const list = page.getByTestId('tree-list').last()
    await expect(list).toBeVisible()
    await expect.soft(list).toHaveAttribute('data-slot', 'tree-list')
    await expect
      .soft(list.getByText('Software'), 'filhos comecam recolhidos')
      .toHaveCount(0)
    // WAI-ARIA tree (tree-list.tsx): the node is a `treeitem` with `aria-expanded`, opened
    // by ArrowRight; the caret is mouse only (`aria-hidden`).
    const exp = list.getByRole('treeitem', { name: 'Produto', exact: true })
    await expect.soft(exp).toHaveAttribute('aria-expanded', 'false')
    await exp.press('ArrowRight')
    await expect.soft(list.getByText('Software')).toBeVisible()
    await list.getByText('Produto', { exact: true }).click()
    await expect
      .soft(
        list.getByText('Produto', { exact: true }).locator('xpath=../..'),
        'nao selecionavel esmaecido',
      )
      .toHaveClass(/opacity-70/)
    await list.getByRole('treeitem', { name: 'Software', exact: true }).click()
    // Single selection closes the popover on the pick: changing it means opening again.
    await expect(list).toBeHidden()
    await expect.soft(catTrigger).toContainText('Software')
    await catTrigger.click()
    const reopened = page.getByTestId('tree-list').last()
    const hardware = reopened.getByRole('treeitem', {
      name: 'Hardware',
      exact: true,
    })
    // ArrowRight opens a closed node; on an open one it only moves to the first child
    // (WAI-ARIA tree), so it is safe whether the reopened list kept the expansion or not.
    await reopened
      .getByRole('treeitem', { name: 'Produto', exact: true })
      .press('ArrowRight')
    await hardware.click()
    await expect(reopened).toBeHidden()
    await expect
      .soft(catTrigger, 'selecao simples substitui')
      .toContainText('Hardware')
    await expect.soft(catTrigger).not.toContainText('Software')
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/${id}$`),
    )
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const body = typed<Record<string, unknown>>(
      (await put).request().postDataJSON(),
    )
    expect.soft(body.setor).toEqual(['hard'])
    expect.soft(asText(body.quando ?? '')).toMatch(/^2027-01-(19|20)/)
    // Clear date.
    await page.goto(`/tables/${t.slug}/row/${id}/edit`)
    await waitHydrated(page)
    await page
      .getByTestId('create-row-fields')
      .getByTestId('datepicker')
      .first()
      .getByRole('button', { name: 'Limpar data' })
      .click()
    await expect
      .soft(
        page
          .getByTestId('create-row-fields')
          .getByTestId('datepicker-input')
          .first(),
      )
      .toHaveValue('')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
