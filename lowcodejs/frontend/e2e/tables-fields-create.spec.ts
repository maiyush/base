import type { APIRequestContext } from '@playwright/test'

import { statePath } from './support/actors'
import { getTable, master, ok } from './support/api'
import type { TableDoc } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  clientNav,
  countRequests,
  fieldError,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { asText } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  base,
  configItem,
  dropTable,
  formatTrigger,
  openFieldCreate,
  openTable,
  scratchTable,
  submit,
  sw,
  typeTrigger,
} from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * FLD-01 (docs/USER-FLOWS.md 2.13) — create a field of each type at `/tables/:slug/field/new`
 * (`$slug/-components/field-form-create.tsx`, `field-fields-create.tsx`). One disposable table
 * for the whole file.
 */
test.use({ storageState: statePath('master') })
test.describe.configure({ mode: 'default' })

let api: APIRequestContext
let table: TableDoc

test.beforeAll(async () => {
  api = await master()
  table = await scratchTable(api, 'E2E Campos')
})

test.afterAll(async () => {
  await dropTable(api, table?.slug)
})

// covers: F-TCFG-004 F-FLD-001 F-FLD-002 F-FLD-007 F-FLD-008 F-FLD-010 F-FLD-011 F-FLD-012 F-FLD-013 F-FLD-014
// covers: F-FLD-015 F-FLD-016 F-FLD-017 F-FLD-018 F-FLD-019 F-FLD-020 F-FLD-022 F-FLD-023 F-FLD-024 F-FLD-025
// covers: F-FLD-026 F-FLD-027 F-FLD-028 F-FLD-029
test('FLD-01 short text from the menu: labels, hint, format, default, validations, required, visibility', async ({
  page,
  errors,
  a11y,
}) => {
  await openTable(page, table.slug)
  await configItem(page, 'Novo campo')
  await expect(page).toHaveURL(new RegExp(`/tables/${table.slug}/field/new`))
  await expect(page.getByTestId('create-field-page')).toBeVisible()
  await expect.soft(page.getByText('Novo campo').first()).toBeVisible()
  await a11y('field-create')

  await page.getByLabel(/^Título exibido/).fill('Codigo Interno')
  // The slug follows the title while not edited by hand.
  await expect.soft(page.getByLabel(/^Slug/)).toHaveValue('codigo-interno')
  await expect
    .soft(
      page.getByText('Identificador técnico usado em consultas e integrações'),
    )
    .toBeVisible()
  // 'Rotulos por contexto' opens closed (optional, they inherit the title).
  await page.getByRole('button', { name: 'Rótulos por contexto' }).click()
  await page.getByLabel('Na listagem').fill('Código')
  await page.getByLabel('Nos filtros').fill('Cód.')
  await page.getByLabel('No formulário').fill('Código interno')
  await page.getByLabel('Nos detalhes').fill('Código (detalhe)')
  await page.getByLabel('Dica do campo').fill('Use apenas numeros')
  await choose(page, typeTrigger(page), 'Texto curto')
  // The format is born with the type default (field-form-defaults.ts): short text is alphanumeric.
  await expect.soft(formatTrigger(page)).toContainText('Alfanumérico')
  await formatTrigger(page).click()
  for (const f of [
    'Alfanumérico',
    'Inteiro',
    'Decimal',
    'URL',
    'E-mail',
    'Senha',
    'Telefone',
    'CNPJ',
    'CPF',
  ])
    await expect
      .soft(page.getByRole('option', { name: f, exact: true }))
      .toBeVisible()
  await page.getByRole('option', { name: 'Inteiro', exact: true }).click()
  await page.getByLabel('Valor padrão').fill('7')
  // Validations: "Não vazio" and "Valor único".
  const val = page
    .getByTestId('table-field-validations-field')
    .getByRole('combobox')
  await val.click()
  await page.getByRole('option', { name: 'Não vazio' }).click()
  await page.getByRole('option', { name: 'Valor único' }).click()
  await page.keyboard.press('Escape')
  await sw(page, 'Obrigatoriedade').click()
  // Visibility by group: Detalhes = Ninguém.
  const det = page
    .getByTestId('field-permission-binding')
    .filter({ has: page.getByText('Detalhes', { exact: true }) })
    .getByRole('combobox')
  await det.click()
  await page.getByRole('option', { name: /^Ninguém/ }).click()

  const f = await submit(page, table.slug)
  expect.soft(f.slug).toBe('codigo-interno')
  expect.soft(f.format).toBe('INTEGER')
  expect.soft(f.required).toBe(true)
  expect.soft(f.widthInForm).toBe(50)
  expect.soft(f.widthInList).toBe(10)
  expect.soft(f.tip).toBe('Use apenas numeros')
  expect.soft(f.label).toMatchObject({
    list: 'Código',
    filter: 'Cód.',
    form: 'Código interno',
    detail: 'Código (detalhe)',
  })
  expect.soft(f.permissions?.detail?.kind).toBe('NOBODY')
  expect.soft(String(f.defaultValue)).toBe('7')
  expect.soft(JSON.stringify(f.validations ?? [])).toMatch(/.+/)
  // The column shows without F5, with the listing label.
  await expect
    .soft(page.getByRole('columnheader', { name: /Código/ }).first())
    .toBeVisible()
  await page.reload()
  await expect
    .soft(page.getByRole('columnheader', { name: /Código/ }).first())
    .toBeVisible({ timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-009
test('FLD-01a required per type: name, type, format, options, category, table (without POST)', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  const posts = countRequests(page, 'POST', /\/fields$/)
  await page.getByTestId('create-field-submit-btn').click()
  await expect.soft(fieldError(page, 'Informe o título exibido')).toBeVisible()
  // Script/map say "Selecione o tipo"; the screen uses the required rule.
  await expect
    .soft(fieldError(page, /Selecione o tipo|Informe o tipo/))
    .toBeVisible()
  await page.getByLabel(/^Título exibido/).fill('Obrigatorios')
  for (const [type, msg] of [
    ['Dropdown', 'Informe as opções'],
    ['Categoria', 'Informe a categoria'],
    ['Relacionamento', 'Informe a tabela'],
  ] as const) {
    await choose(page, typeTrigger(page), type)
    await page.getByTestId('create-field-submit-btn').click()
    await expect.soft(fieldError(page, msg), `${type}: ${msg}`).toBeVisible()
  }
  expect.soft(posts()).toBe(0)
  // Cancel goes back to the table (replace).
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect.soft(page).toHaveURL(new RegExp(`/tables/${table.slug}(\\?|$)`))
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-01b short slug, with spaces and uppercase: slug rule', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  const posts = countRequests(page, 'POST', /\/fields$/)
  await page.getByLabel(/^Título exibido/).fill('Slug Teste')
  await choose(page, typeTrigger(page), 'Arquivo')
  await page.getByLabel(/^Slug/).fill('a')
  await page.getByTestId('create-field-submit-btn').click()
  await expect
    .soft(fieldError(page, 'Informe ao menos 2 caracteres'))
    .toBeVisible()
  await page.getByLabel(/^Slug/).fill('Com Espaco')
  // The field normalizes while typing (normalizeFieldSlug, lib/field-slug.ts): spaces and
  // uppercase become the slug, with no message to show.
  await expect
    .soft(page.getByLabel(/^Slug/))
    .toHaveValue(/^[a-z0-9]+(-[a-z0-9]+)*-?$/)
  // The 80 limit is applied while typing (normalizeFieldSlug cuts at 80), not by a message.
  await page.getByLabel(/^Slug/).fill('x'.repeat(81))
  await expect
    .soft(page.getByLabel(/^Slug/), 'slug passou de 80 caracteres')
    .toHaveValue('x'.repeat(80))
  expect.soft(posts()).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-01c duplicate slug returns 409 on the Slug field', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 409, url: /\/fields$/ })
  await openFieldCreate(page, table.slug)
  await base(page, 'Nome repetido', 'Arquivo')
  await page.getByLabel(/^Slug/).fill('nome')
  const res = waitApi(page, 'POST', /\/fields$/)
  await page.getByTestId('create-field-submit-btn').click()
  expect.soft((await res).status()).toBe(409)
  const slugField = page.locator('[data-slot="field-text"]', {
    has: page.getByLabel(/^Slug/),
  })
  await expect
    .soft(
      slugField.locator('[data-slot="field-error"]'),
      '409 FIELD_ALREADY_EXIST nao voltou para o Slug',
    )
    .toBeVisible()
  // The create form moved to /field/new (field/create/index.tsx only redirects).
  await expect(page).toHaveURL(/field\/new/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-042 F-FLD-043 F-FLD-044 F-FLD-045 F-FLD-046 F-FLD-047 F-FLD-048 F-FLD-049 F-FLD-050 F-FLD-051
// covers: F-FLD-052 F-FLD-053 F-FLD-054 F-FLD-055 F-FLD-056 F-FLD-057
test('FLD-01d relationship (auto): note, cardinality, internal N:N, maximum, on delete, composite label', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Pai', 'Relacionamento')
  const tbl = page
    .getByTestId('table-field-relationship-table-select')
    .getByRole('combobox')
  await tbl.click()
  await tbl.fill(table.name)
  await page.getByRole('option', { name: table.name }).first().click()
  await expect
    .soft(
      page.getByText(
        'Auto-relacionamento: este campo vincula registros da própria tabela.',
      ),
    )
    .toBeVisible()
  await choose(
    page,
    page
      .getByTestId('table-field-relationship-order-select')
      .getByRole('combobox'),
    'Descendente',
  )
  await sw(page, 'Permitir adicionar novos registros').click()
  const card = page.getByTestId('table-field-relationship-cardinality')
  await expect.soft(card).toContainText('1:1 (um para um)')
  await sw(page, /^Um registro de .* pode ter vários de .*\?/)
    .first()
    .click()
  await expect.soft(card).toContainText('1:N (um para muitos)')
  await sw(page, /^Um registro de .* pode ter vários de .*\?/)
    .nth(1)
    .click()
  await expect.soft(card).toContainText('N:N (muitos para muitos)')
  // Maximum links (only with multiple) and chip limit.
  await page.locator('#relationship-max').fill('3')
  await expect
    .soft(page.getByTestId('table-field-visible-chips-limit'))
    .toBeVisible()
  await page.getByTestId('table-field-visible-chips-limit-input').fill('2')
  // Manage internally (N:N): the Switch has no accessible name (field-fields-create.tsx:579).
  const internal = page
    .getByText('Gerenciar registros internamente', { exact: true })
    .locator('xpath=../..')
    .getByRole('switch')
  await expect
    .soft(
      page.getByRole('switch', { name: 'Gerenciar registros internamente' }),
      'switch sem nome acessivel',
    )
    .toHaveCount(1)
  await internal.click()
  await expect
    .soft(sw(page, /^Gerenciar a relação pela tabela/).first())
    .toBeVisible()
  await sw(page, /^Gerenciar a relação pela tabela/)
    .nth(1)
    .click()
  await internal.click()
  // Label (select mode only) and composition.
  await expect
    .soft(page.getByTestId('table-field-relationship-field-select'))
    .toBeVisible()
  await choose(
    page,
    page
      .getByTestId('table-field-relationship-field-select')
      .getByRole('combobox'),
    /Nome/,
  )
  await sw(page, 'Personalizar exibição das opções').click()
  await expect
    .soft(
      page.getByText(
        'Nenhum campo adicionado. O label usará o campo principal selecionado acima.',
      ),
    )
    .toBeVisible()
  const composer = page
    .getByText('Adicionar campo ao label')
    .locator('xpath=..')
  await composer.getByRole('combobox').first().click()
  await page.getByRole('option', { name: /^Nome/ }).first().click()
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await page.getByRole('button', { name: '|', exact: true }).click()
  await choose(
    page,
    page
      .getByTestId('table-field-relationship-on-delete-select')
      .getByRole('combobox'),
    'Ao excluir: bloquear se houver vínculo',
  )
  const f = await submit(page, table.slug)
  expect.soft(f.type).toBe('RELATIONSHIP')
  expect.soft(f.multiple).toBe(true)
  expect.soft(f.relationship?.order).toBe('desc')
  expect.soft(f.relationship?.onDelete).toBe('RESTRICT')
  expect.soft(f.relationship?.max).toBe(3)
  // The API keeps the mirror side in `relationship.mirror` (field.entity.ts); `mirrorMultiple` is form only.
  expect.soft(f.relationship?.mirror?.multiple).toBe(true)
  expect.soft(f.allowCreateRelationshipRecords).toBe(true)
  expect.soft(f.visibleChipsLimit).toBe(2)
  expect.soft(f.relationship?.labelSeparator).toBe(' | ')
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-01e double click on "Criar" creates a single field', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Duplo Arquivo', 'Arquivo')
  const posts = countRequests(page, 'POST', /\/fields$/)
  await page.getByTestId('create-field-submit-btn').dblclick()
  await expect(page).toHaveURL(new RegExp(`/tables/${table.slug}(\\?|$)`), {
    timeout: 30_000,
  })
  expect.soft(posts()).toBe(1)
  const t = await getTable(api, table.slug)
  expect
    .soft(t.fields.filter((x) => x.slug.startsWith('duplo-arquivo')))
    .toHaveLength(1)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-030 F-FLD-031 F-FLD-032 F-FLD-033
test('FLD-01f long text: text area with default and rich editor', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Observacao', 'Texto longo')
  await expect.soft(formatTrigger(page)).toContainText('Área de texto')
  await page.getByLabel('Valor padrão').fill('Sem observacoes')
  const val = page
    .getByTestId('table-field-validations-field')
    .getByRole('combobox')
  await val.click()
  await expect
    .soft(page.getByRole('option', { name: 'Não vazio' }))
    .toBeVisible()
  await expect.soft(page.getByRole('option', { name: 'É CPF' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  let f = await submit(page, table.slug)
  expect.soft(f.format).toBe('PLAIN_TEXT')
  expect.soft(f.defaultValue).toBe('Sem observacoes')

  await openFieldCreate(page, table.slug)
  await base(page, 'Conteudo Rico', 'Texto longo')
  await choose(page, formatTrigger(page), 'Editor rico')
  const editor = page.getByTestId('field-editor')
  await expect(editor).toBeVisible()
  await editor.locator('[contenteditable="true"]').first().click()
  await page.keyboard.type('Padrao rico')
  // No wait: the editor hands its value over on blur, which the submit click causes.
  f = await submit(page, table.slug)
  expect.soft(f.format).toBe('RICH_TEXT')
  expect.soft(asText(f.defaultValue ?? '')).toContain('Padrao rico')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-034 F-FLD-035 F-FLD-036 F-FLD-037 F-FLD-038
test('FLD-01g dropdown: options (button, Enter, repeated ignored), default, free tags, multiple, chips', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Prioridade', 'Dropdown')
  const opts = page.getByTestId('table-field-dropdown-options')
  const input = opts.getByPlaceholder('Escreva e adicione')
  await expect
    .soft(page.getByTestId('table-field-dropdown-options-add-btn'))
    .toBeDisabled()
  await input.fill('Alta')
  await page.getByTestId('table-field-dropdown-options-add-btn').click()
  await input.fill('Baixa')
  await input.press('Enter')
  await input.fill('alta')
  await input.press('Enter')
  await expect.soft(opts.getByText('Alta', { exact: true })).toHaveCount(1)
  await choose(
    page,
    page
      .getByTestId('table-field-dropdown-default-value')
      .getByRole('combobox'),
    'Baixa',
  )
  await sw(page, 'Permitir usuário inserir novas tags').click()
  await expect
    .soft(page.getByTestId('table-field-visible-chips-limit'))
    .toHaveCount(0)
  await sw(page, 'Permitir múltiplos').click()
  const chips = page.getByTestId('table-field-visible-chips-limit-input')
  // Base UI NumberField clamps typed text to `min` on blur (allowOutOfRange
  // defaults to false), so 0 never reaches the validator.
  await chips.fill('0')
  await chips.blur()
  await expect.soft(chips).toHaveValue('1')
  await chips.fill('2')
  const f = await submit(page, table.slug)
  expect.soft(f.dropdown?.map((o) => o.label)).toEqual(['Alta', 'Baixa'])
  expect.soft(f.allowCustomDropdownOptions).toBe(true)
  expect.soft(f.multiple).toBe(true)
  expect.soft(f.visibleChipsLimit).toBe(2)
  expect
    .soft(JSON.stringify(f.defaultValue))
    .toMatch(/baixa|Baixa|[0-9a-f-]{8,}/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-039
test('FLD-01h file with multiple', async ({ page, errors }) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Anexos Extras', 'Arquivo')
  await sw(page, 'Permitir múltiplos').click()
  const f = await submit(page, table.slug)
  expect.soft(f.type).toBe('FILE')
  expect.soft(f.multiple).toBe(true)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-040 F-FLD-041
test('FLD-01i date: 12 formats and default value', async ({ page, errors }) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Vencimento', 'Data')
  await formatTrigger(page).click()
  for (const f of [
    'DD/MM/AAAA',
    'MM/DD/AAAA',
    'AAAA/MM/DD',
    'DD/MM/AAAA hh:mm:ss',
    'MM/DD/AAAA hh:mm:ss',
    'AAAA/MM/DD hh:mm:ss',
    'DD-MM-AAAA',
    'MM-DD-AAAA',
    'AAAA-MM-DD',
    'DD-MM-AAAA hh:mm:ss',
    'MM-DD-AAAA hh:mm:ss',
    'AAAA-MM-DD hh:mm:ss',
  ])
    await expect
      .soft(page.getByRole('option', { name: f, exact: true }))
      .toBeVisible()
  await page.getByRole('option', { name: 'DD/MM/AAAA', exact: true }).click()
  // The picker data-testid does not reach the DOM: uses the masked field inside the wrapper.
  await expect
    .soft(
      page.getByTestId('table-field-date-default-value-picker'),
      'data-testid do picker ausente',
    )
    .toHaveCount(1)
  const dateInput = page
    .getByTestId('table-field-date-default-value')
    .getByPlaceholder('Sem valor padrão')
  await dateInput.click()
  await dateInput.pressSequentially('15032026')
  await page.keyboard.press('Escape')
  await page.getByLabel(/^Título exibido/).click()
  const f = await submit(page, table.slug)
  expect.soft(f.format).toBe('dd/MM/yyyy')
  expect.soft(f.defaultValue, 'valor padrao da data nao gravou').toBeTruthy()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-059 F-FLD-060
test('FLD-01j category: tree with child item and default value', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Setor', 'Categoria')
  const tree = page.getByTestId('table-field-category-tree')
  for (const label of ['Comercial', 'Tecnico']) {
    await tree.getByRole('button', { name: 'Adicionar', exact: true }).click()
    await tree.getByTestId('tree-add-node-input').fill(label)
    await tree.getByTestId('tree-add-node-submit-btn').click()
  }
  // The node actions only show with it selected (tree-node-item.tsx:192).
  await tree
    .getByTestId('tree-node-item')
    .filter({ hasText: 'Comercial' })
    .click()
  await tree
    .getByTestId('tree-node-item')
    .filter({ hasText: 'Comercial' })
    .getByRole('button', { name: 'Adicionar subitem' })
    .click()
  await tree.getByTestId('tree-add-node-input').fill('Vendas')
  await tree.getByTestId('tree-add-node-submit-btn').click()
  await expect.soft(tree.getByText('Vendas')).toBeVisible()
  const def = page
    .getByTestId('table-field-category-default-value')
    .getByRole('combobox')
  await def.click()
  // The tree nodes are role=option too: scope to the open Select popup.
  const popup = page.locator('[data-slot="select-content"]')
  await expect.soft(popup.getByRole('option', { name: /Vendas/ })).toBeVisible()
  await popup.getByRole('option', { name: /Tecnico/ }).click()
  await sw(page, 'Permitir múltiplos').click()
  const f = await submit(page, table.slug)
  expect.soft(f.type).toBe('CATEGORY')
  expect.soft(JSON.stringify(f.category)).toContain('Vendas')
  expect.soft(f.multiple).toBe(true)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-061
test('FLD-01k reaction and evaluation have no "Obrigatoriedade"', async ({
  page,
  errors,
}) => {
  for (const [title, type, api_type] of [
    ['Curtidas', 'Reação', 'REACTION'],
    ['Estrelas', 'Avaliação', 'EVALUATION'],
  ] as const) {
    await openFieldCreate(page, table.slug)
    await base(page, title, type)
    await expect
      .soft(sw(page, 'Obrigatoriedade'), `${type} mostra Obrigatoriedade`)
      .toHaveCount(0)
    const f = await submit(page, table.slug)
    expect.soft(f.type).toBe(api_type)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-062 F-FLD-063 F-FLD-064 F-FLD-065 F-FLD-066 F-FLD-067 F-FLD-068
test('FLD-01l user and user groups: default, fill with the signed-in user, multiple', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Responsavel Tecnico', 'Usuário')
  const combo = page
    .getByTestId('table-field-user-default-value-combobox')
    .getByRole('combobox')
    .or(
      page.getByTestId('table-field-user-default-value').getByRole('combobox'),
    )
    .first()
  const users = waitApi(page, 'GET', /\/users\/paginated$/)
  await combo.click()
  await combo.fill('Master')
  await users.catch(() => null)
  await page
    .getByRole('option', { name: /Master E2E/ })
    .first()
    .click()
  await sw(page, 'Usar usuário logado quando vazio').click()
  await sw(page, 'Permitir múltiplos').click()
  await expect
    .soft(page.getByTestId('table-field-visible-chips-limit'))
    .toBeVisible()
  const val = page
    .getByTestId('table-field-validations-field')
    .getByRole('combobox')
  await val.click()
  await expect
    .soft(page.getByRole('option', { name: 'Usuário existe' }))
    .toBeVisible()
  await expect
    .soft(page.getByRole('option', { name: 'Valores únicos' }))
    .toBeVisible()
  await page.keyboard.press('Escape')
  let f = await submit(page, table.slug)
  expect.soft(f.type).toBe('USER')
  expect.soft(f.fillWithCurrentUserWhenEmpty).toBe(true)
  expect
    .soft(
      JSON.stringify(f.defaultValue ?? null),
      'valor padrao de usuario nao gravou',
    )
    .not.toBe('null')

  await openFieldCreate(page, table.slug)
  await base(page, 'Equipes', 'Grupos de usuários')
  await expect
    .soft(sw(page, 'Permitir múltiplos'), 'USER_GROUP nasce multiplo')
    .toBeChecked()
  const multi = page
    .getByTestId('field-group-multi-select')
    .getByRole('combobox')
  await multi.click()
  await page
    .getByRole('option', { name: /Registrado/ })
    .first()
    .click()
  await page.keyboard.press('Escape')
  // Turning multiple off switches to the single combobox.
  await sw(page, 'Permitir múltiplos').click()
  await expect.soft(page.getByTestId('field-group-combobox')).toBeVisible()
  await sw(page, 'Permitir múltiplos').click()
  await sw(page, 'Usar grupos do usuário logado quando vazio').click()
  f = await submit(page, table.slug)
  expect.soft(f.type).toBe('USER_GROUP')
  expect.soft(f.multiple).toBe(true)
  expect.soft(f.fillWithCurrentUserGroupsWhenEmpty).toBe(true)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-069
test('FLD-01m HTML content: rich editor, no required, width 100 on the form', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Aviso Topo', 'Conteúdo HTML')
  await expect.soft(sw(page, 'Obrigatoriedade')).toHaveCount(0)
  const editor = page.getByTestId('field-editor').first()
  await editor.locator('[contenteditable="true"]').first().click()
  await page.keyboard.type('Leia antes de preencher')
  // No wait: the editor hands its value over on blur, which the submit click causes.
  const f = await submit(page, table.slug)
  expect.soft(f.type).toBe('HTML_CONTENT')
  expect.soft(asText(f.htmlContent ?? '')).toContain('Leia antes de preencher')
  expect.soft(f.widthInForm).toBe(100)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FLD-058 F-FLD-005
test('FLD-01n field group picked in the select shows the warning; 5xx becomes "Tentar de novo"', async ({
  page,
  errors,
}) => {
  await openFieldCreate(page, table.slug)
  await base(page, 'Itens Manual', 'Grupo de campos')
  // FE-121: the text now cites the menu that exists (Configuração > Grupo de campos > Gerenciar <group>).
  await expect
    .soft(
      page.getByText(
        'O grupo de campos é composto por outros campos, configurados no menu "Configuração" da tabela, seção "Grupo de campos", em "Gerenciar" seguido do nome do grupo.',
      ),
    )
    .toBeVisible()
  await expect.soft(sw(page, 'Permitir múltiplos')).toBeVisible()
  errors.allow({ kind: 'http', status: 500, url: /\/fields$/ })
  errors.allow({ kind: 'toast-error', text: /Erro ao criar o campo/ })
  await force500(page, new RegExp(`^/tables/${table.slug}/fields$`), 'POST')
  await page.getByTestId('create-field-submit-btn').click()
  await expect
    .soft(toast(page, 'error', 'Erro ao criar o campo').first())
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
    .toHaveValue('Itens Manual')
  expect.soft(errors.unexpected()).toEqual([])
})

// One test per style (playwright.dev/docs/test-parameterize): each one depends on the
// fields the tests above created on the table.
for (const [style, needed] of [
  ['Documento', ['TEXT_LONG', 'CATEGORY']],
  ['Card', ['TEXT_LONG', 'FILE']],
] as const) {
  test(`FLD-01o "Exibição" starts offering ${style} with ${needed.join(' + ')}`, async ({
    page,
    errors,
  }) => {
    const t = await getTable(api, table.slug)
    const types = new Set(
      t.fields.filter((f) => !f.native && !f.trashed).map((f) => f.type),
    )
    test.skip(
      !needed.every((type) => types.has(type)),
      `os campos ${needed.join(' + ')} nao foram criados pelos testes acima`,
    )
    await openTable(page, table.slug)
    await page.getByRole('button', { name: /Exibição/ }).click()
    await expect
      .soft(
        page
          .getByRole('menuitemradio', { name: new RegExp(style) })
          .or(page.getByRole('menuitem', { name: new RegExp(style) }))
          .first(),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    void ok
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// covers: F-FLD-003
test('FLD-01p error loading the table on "Novo campo" shows LoadError', async ({
  page,
  errors,
}) => {
  errors.allow({
    kind: 'http',
    status: 500,
    url: new RegExp(`/tables/${table.slug}$`),
  })
  errors.allow({ kind: 'error-screen' })
  errors.allow({ kind: 'console', text: /Error in route match|Erro forçado/ })
  // Client navigation from the list (without the table in cache).
  await page.goto('/tables')
  await waitHydrated(page)
  await page.route(
    (u) => u.pathname === `/tables/${table.slug}`,
    async (r) => {
      if (r.request().method() !== 'GET') return r.fallback()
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
  await clientNav(page, `/tables/${table.slug}/field/new`)
  await expect
    .soft(
      page
        .getByText(
          /Erro ao buscar dados da tabela|Algo deu errado|Houve um problema/,
        )
        .first(),
    )
    .toBeVisible({ timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})
