import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'

import { statePath } from './support/actors'
import { createRow, getTable, listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  exerciseAlertDialog,
  exerciseDialogClose,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import { FILES_DIR, files } from './support/files'
import { asText, defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  col,
  dropTable,
  dropTablesNamed,
  makeXlsx,
  next,
  openImport,
  panel,
  pick,
  scratchTable,
  setType,
  slugOf,
  uploadAndAnalyze,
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
 * TBL-03 (docs/USER-FLOWS.md 2.12) — create a table from a file, full wizard
 * (`R/-components/file-import/*`; the wizard single form lives in
 * `routes/_private/tables/-components/file-import/file-import.tsx`, without a form data-testid).
 * The relationship target is a disposable table (not `e2e-alvo`): "Criar o registro que
 * faltar" writes to it.
 */
test.use({ storageState: statePath('master') })

// covers: F-IMP-001 F-IMP-002 F-IMP-003 F-IMP-004 F-IMP-005 F-IMP-006 F-IMP-007 F-IMP-009 F-IMP-010 F-IMP-012
// covers: F-IMP-013 F-IMP-014 F-IMP-015 F-IMP-017 F-IMP-018 F-IMP-019 F-IMP-020 F-IMP-021 F-IMP-022 F-IMP-023
// covers: F-IMP-025 F-IMP-026 F-IMP-027 F-IMP-028 F-IMP-029 F-IMP-030 F-IMP-031 F-IMP-032 F-IMP-033 F-IMP-034
// covers: F-IMP-035 F-IMP-036 F-IMP-038 F-IMP-039 F-IMP-040 F-IMP-041 F-IMP-042 F-IMP-043 F-IMP-044 F-IMP-045
// covers: F-IMP-046 F-IMP-047 F-IMP-048 F-IMP-049 F-IMP-050 F-IMP-051 F-IMP-052 F-IMP-053 F-IMP-054 F-IMP-056
// covers: F-IMP-057 F-IMP-058 F-IMP-059 F-IMP-060 F-IMP-061 F-IMP-062 F-IMP-064 F-TBL-051
test('TBL-03 form routes/_private/tables/-components/file-import/file-import.tsx: XLSX with 2 sheets, types, merge, relationships', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const tag = uniq('')
  const listName = `E2E Importada ${tag}`.slice(0, 40)
  const relNew = `E2E Forn ${tag}`.slice(0, 40)
  const target = await scratchTable(api, 'E2E Alvo Imp')
  for (let i = 1; i <= 3; i++)
    await createRow(api, target.slug, { nome: `Alvo ${i}` })
  const xlsx = await makeXlsx(`planilha-${tag}`)
  let tableSlug: string | null = null
  try {
    await openImport(page)
    await expect
      .soft(page.getByText('Criar a partir de um arquivo').first())
      .toBeVisible()
    const steps = [
      'Enviar arquivo',
      'Nome da tabela',
      'Campos e tipos',
      'Revisão',
      'Importação',
    ]
    for (let i = 0; i < 5; i++)
      await expect
        .soft(page.getByTestId(`stepper-step-${i}`))
        .toContainText(defined(steps[i]))
    // The active step is marked by aria-current (there is no data-state in the DOM, unlike the map).
    await expect
      .soft(page.getByTestId('stepper-step-0'))
      .toHaveAttribute('aria-current', 'step')
    await expect.soft(page.getByTestId('stepper-step-2')).toBeDisabled()
    await expect
      .soft(page.getByTestId('file-import-step-upload'))
      .toContainText('Envie a planilha')
    await expect
      .soft(page.getByTestId('file-import-step-upload'))
      .toContainText('O formato .xls antigo não é aceito.')
    await expect
      .soft(next(page), 'Continuar habilitado sem arquivo')
      .toBeDisabled()
    await expect
      .soft(page.getByTestId('file-import-choose-file-btn'))
      .toBeVisible()
    await a11y('import-file')

    // Switch the chosen file.
    await pick(page).setInputFiles(files.csvNewTable())
    await expect(page.getByTestId('file-import-selected-file')).toContainText(
      'nova-tabela.csv',
    )
    await page.getByTestId('file-import-clear-file-btn').click()
    await expect(page.getByTestId('file-import-selected-file')).toHaveCount(0)

    await uploadAndAnalyze(page, xlsx)
    // Step 2: name, sheet 2, header on row 2.
    await expect
      .soft(page.getByTestId('file-import-step-name'))
      .toContainText(`planilha-${tag}.xlsx`)
    await page.getByLabel(/^Nome da tabela/).fill(listName)
    await expect(page.getByTestId('file-import-sheet-field')).toBeVisible()
    let re = waitApi(page, 'POST', /\/analyze$/, 60_000)
    await choose(page, page.locator('#file-import-sheet'), 'Dados')
    await re
    await expect
      .soft(
        page.getByLabel(/^Nome da tabela/),
        'trocar a aba apagou o nome digitado',
      )
      .toHaveValue(listName)
    re = waitApi(page, 'POST', /\/analyze$/, 60_000)
    // Row 2 (index 1). The label may still show the previous sheet rows (see TBL-03f).
    await choose(page, page.locator('#file-import-header'), /^Linha 2 ·/)
    await re
    await expect
      .soft(page.getByText('Tudo acima da linha escolhida é descartado.'))
      .toBeVisible()
    const preview = page.getByTestId('file-import-preview')
    // "Prévia" is the <h3> sibling of the file-import-preview block, not its text.
    await expect(
      page.getByRole('heading', { name: 'Prévia', exact: true }),
    ).toBeVisible()
    await expect(preview).toBeVisible()
    await expect.soft(preview).toContainText('Cidade')
    await expect.soft(preview).toContainText('Cliente 1')

    await next(page).click()
    await expect(page.getByTestId('file-import-step-columns')).toBeVisible()
    await expect
      .soft(page.getByTestId('stepper-step-2'))
      .toHaveAttribute('aria-current', 'step')
    await expect
      .soft(page.getByTestId('stepper-step-1'))
      .not.toHaveAttribute('aria-current', 'step')
    await expect
      .soft(page.getByTestId('file-import-step-columns'))
      .toContainText('7 de 7')

    // Nome (col 0): an empty field name fails the step.
    await col(page, 0).click()
    await expect(panel(page)).toContainText('Nome')
    await expect
      .soft(panel(page).getByTestId('table-field-format-select'))
      .toBeVisible()

    // Cidade (col 1) -> Dropdown; merges "SP"/"sp" through the sheet.
    await col(page, 1).click()
    await setType(page, 'Dropdown')
    await expect(page.getByTestId('file-import-column-options')).toBeVisible()
    await expect
      .soft(page.getByTestId('file-import-column-item-1'))
      .toContainText('Seleção')
    const normPreview = waitApi(page, 'POST', /\/columns\/1\/preview$/)
    await page.getByTestId('file-import-normalize-switch').click()
    expect.soft((await normPreview).status()).toBeLessThan(300)
    await expect.soft(page.getByTestId('file-import-option-0')).toBeVisible()
    await page.getByTestId('file-import-option-0').fill('São Paulo')
    const mergeOpen = (): Promise<void> =>
      page.getByTestId('file-import-merge-btn').click()
    await exerciseDialogClose(page, mergeOpen, /Mesclar valores · Cidade/, {
      cancel: /^Cancelar$/,
    })
    await mergeOpen()
    await expect
      .soft(page.getByText('Cada grafia encontrada na coluna virou uma opção.'))
      .toBeVisible()
    await choose(
      page,
      page.getByTestId('file-import-merge-select-sp'),
      'São Paulo',
    )
    await choose(
      page,
      page.getByTestId('file-import-merge-select-Rio'),
      'Não importar este valor',
    )
    await expect.soft(page.getByText('1 não serão importados')).toBeVisible()
    await page.getByTestId('file-import-merge-save-btn').click()
    await expect
      .soft(
        page
          .locator('[title*="sp"]')
          .or(page.getByText(/2 grafias/))
          .first(),
      )
      .toBeVisible()

    // Tags (col 2) -> multiple Dropdown with the ";" separator.
    await col(page, 2).click()
    await setType(page, 'Dropdown')
    await page.getByTestId('file-import-multiple-switch').click()
    await expect
      .soft(page.getByTestId('file-import-column-item-2'))
      .toContainText('Tags')
    const delimPreview = waitApi(page, 'POST', /\/columns\/2\/preview$/)
    await choose(
      page,
      page.locator('#file-import-delimiter'),
      'Ponto e vírgula (;)',
    )
    expect.soft((await delimPreview).status()).toBeLessThan(300)
    // The options are editable fields: the value is not in the text, but in the remove button name.
    await expect
      .soft(
        page
          .getByTestId('file-import-column-options')
          .getByRole('button', { name: 'Remover a opção vip' }),
      )
      .toBeVisible()
    await page.getByTestId('file-import-option-remove-0').isVisible()

    // Alvo (col 3) -> Relationship with an existing table.
    await col(page, 3).click()
    await setType(page, 'Relacionamento')
    await expect(page.getByTestId('file-import-column-relation')).toBeVisible()
    await page.getByTestId('file-import-relation-link-tab').click()
    const tableInput = page
      .getByTestId('file-import-column-relation')
      .getByRole('combobox')
      .first()
    await tableInput.click()
    await tableInput.fill(target.name)
    await page.getByRole('option', { name: target.name }).first().click()
    const fieldInput = page
      .getByTestId('file-import-column-relation')
      .getByRole('combobox')
      .nth(1)
    await fieldInput.click()
    await page.getByRole('option', { name: /^Nome/ }).first().click()
    await choose(
      page,
      page.getByTestId('file-import-relation-on-missing'),
      'Criar o registro que faltar',
    )

    // Fornecedor (col 4) -> Relationship creating a new table.
    await col(page, 4).click()
    await setType(page, 'Relacionamento')
    await expect
      .soft(page.getByTestId('file-import-relation-create-tab'))
      .toHaveAttribute('aria-selected', 'true')
    await page.getByTestId('file-import-relation-name').fill(relNew)
    await expect
      .soft(page.getByText('Um registro por valor distinto desta coluna'))
      .toBeVisible()
    await choose(
      page,
      page.getByTestId('file-import-relation-delimiter'),
      'Barra vertical (|)',
    )

    // Data (col 5) -> Date; Ignorar (col 6) out of the import.
    await col(page, 5).click()
    await setType(page, 'Data')
    await choose(
      page,
      panel(page)
        .getByTestId('table-field-format-select')
        .getByRole('combobox'),
      /DD\/MM\/AAAA$/,
    )
    await page.getByTestId('file-import-column-toggle-6').click()
    await expect
      .soft(page.getByTestId('file-import-column-toggle-6'))
      .toHaveAttribute('aria-label', 'Importar este campo')
    await col(page, 6).click()
    await expect
      .soft(panel(page))
      .toContainText('Este campo está marcado para não ser importado.')
    await expect
      .soft(page.getByTestId('file-import-step-columns'))
      .toContainText('6 de 7')

    // Review.
    await next(page).click()
    const review = page.getByTestId('file-import-step-review')
    await expect(review).toBeVisible()
    await expect.soft(review).toContainText(listName)
    await expect.soft(review).toContainText('6 campos')
    await expect
      .soft(page.getByTestId('file-import-review-new-tables'))
      .toContainText(relNew)
    await expect
      .soft(page.getByTestId('file-import-review-warning'))
      .toHaveCount(0)
    await choose(
      page,
      page.getByTestId('table-style-select-field').getByRole('combobox'),
      'Lista',
    )
    await expect.soft(next(page)).toContainText('Importar')

    // Go back through the stepper and return.
    await page.getByTestId('file-import-previous-btn').click()
    await expect(page.getByTestId('file-import-step-columns')).toBeVisible()
    await next(page).click()

    const commit = waitApi(
      page,
      'POST',
      /\/tables\/imports\/[^/]+\/commit$/,
      60_000,
    )
    await next(page).click()
    const cr = await commit
    expect(cr.status()).toBeLessThan(300)
    const payload = typed<{
      listName: string
      headerRowIndex: number
      columns: Array<unknown>
    }>(cr.request().postDataJSON())
    expect.soft(payload.listName).toBe(listName)
    expect.soft(payload.headerRowIndex).toBe(1)
    expect.soft(payload.columns).toHaveLength(6)

    const prog = page.getByTestId('file-import-step-progress')
    await expect(prog).toBeVisible()
    await expect
      .soft(prog)
      .toContainText('Pode fechar esta aba: a importação continua no servidor.')
    await expect
      .soft(page.getByTestId('file-import-job-step-CREATING_TABLE'))
      .toBeVisible()
    await expect(prog.getByText('Importação concluída')).toBeVisible({
      timeout: 120_000,
    })
    await expect
      .soft(page.getByTestId('file-import-progress'))
      .toContainText(/10 \/ 10 linhas|\d+ \/ 10 linhas/)
    // An invalid date does not fail the row: it stays empty (column-mapper). With the N:1 relationship
    // (eb621b6) the rows repeating the target also go in; no row fails.
    // Without a failing row there is no errors CSV button: its download is left for a
    // file with a rejected row (the errors panel above must stay empty here).
    await expect.soft(page.getByTestId('file-import-errors')).toHaveCount(0)
    await page.getByTestId('file-import-open-table-link').click()
    await expect(page).toHaveURL(/\/tables\/[^/]+$/)
    tableSlug = new URL(page.url()).pathname.split('/').pop() ?? null

    // The table has the chosen types, merged options and the links.
    const t = await getTable(api, defined(tableSlug))
    const bySlug = Object.fromEntries(t.fields.map((f) => [f.slug, f]))
    expect.soft(bySlug.cidade?.type).toBe('DROPDOWN')
    expect
      .soft(bySlug.cidade?.dropdown?.map((o) => o.label))
      .toContain('São Paulo')
    expect.soft(bySlug.tags?.type).toBe('DROPDOWN')
    expect.soft(bySlug.tags?.multiple).toBe(true)
    expect.soft(bySlug.alvo?.type).toBe('RELATIONSHIP')
    expect.soft(bySlug.fornecedor?.type).toBe('RELATIONSHIP')
    expect.soft(bySlug.data?.type).toBe('DATE')
    expect.soft(bySlug.ignorar, 'coluna ignorada virou campo').toBeUndefined()
    // The date is read by the chosen format (DD/MM/AAAA): 01/03/2026 is March 1 (9db7d1d).
    const imported = await listRows(api, defined(tableSlug), { perPage: 50 })
    expect.soft(imported.data, 'todas as 10 linhas da aba').toHaveLength(10)
    const first = imported.data.find((r) => r.nome === 'Cliente 1')
    const firstDate = new Date(asText(first?.data ?? ''))
    expect
      .soft([firstDate.getMonth(), firstDate.getDate()], 'data lida como dd/MM')
      .toEqual([2, 1])
    expect
      .soft(
        imported.data.find((r) => r.nome === 'Cliente 4')?.data ?? null,
        'data invalida fica vazia',
      )
      .toBeNull()
    const targetRows = await listRows(api, target.slug)
    expect
      .soft(
        targetRows.data.some((r) =>
          asText(r.nome ?? '').startsWith('Alvo Faltante'),
        ),
        'registros faltantes nao foram criados no destino',
      )
      .toBe(true)
  } finally {
    // Leaves the table before deleting it: with the page open on it, the live queries got 404.
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, tableSlug)
    await dropTablesNamed(api, listName)
    await dropTablesNamed(api, relNew)
    await dropTable(api, target.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-IMP-016
test('TBL-03a a .pdf file is rejected with the "Arquivo recusado" toast', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'toast-error', text: /Arquivo recusado/ })
  await openImport(page)
  await pick(page).setInputFiles(files.pdf())
  await expect
    .soft(toast(page, 'error', 'Arquivo recusado').first())
    .toBeVisible()
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]', {
          hasText: 'Tipo de arquivo não aceito',
        })
        .first(),
    )
    .toBeVisible()
  await expect
    .soft(page.getByTestId('file-import-selected-file'))
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-IMP-008
test('TBL-03b "Voltar" on step 0 opens "Sair da importação?" (Continuar aqui / Sair)', async ({
  page,
  errors,
}) => {
  await openImport(page)
  await pick(page).setInputFiles(files.csvNewTable())
  const open = (): Promise<void> =>
    page.getByTestId('file-import-previous-btn').click()
  const dlg = await exerciseAlertDialog(page, open, 'Sair da importação?', {
    cancel: 'Continuar aqui',
    leaveOpen: true,
  })
  await expect.soft(dlg).toContainText('O arquivo escolhido será descartado.')
  await expect.soft(page.getByTestId('file-import-leave-dialog')).toBeVisible()
  await dlg.getByRole('button', { name: 'Sair' }).click()
  await expect.soft(page).toHaveURL(/\/tables\/new$/)
  // The header arrow leaves without confirming.
  await page.getByTestId('new-table-from-file-card').click()
  await page.getByTestId('file-import-back-btn').click()
  await expect.soft(page).toHaveURL(/\/tables\/new$/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-IMP-011 F-IMP-055
test('TBL-03c relationship without target: "Relacionamento incompleto" and a warning on the review', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'toast-error' })
  await openImport(page)
  await uploadAndAnalyze(page, files.csvNewTable())
  await next(page).click()
  await col(page, 3).click()
  await setType(page, 'Relacionamento')
  await page.getByTestId('file-import-relation-link-tab').click()
  await expect
    .soft(
      page
        .getByTestId('file-import-column-item-3')
        .getByLabel('Relacionamento sem tabela de destino'),
    )
    .toBeVisible()
  await col(page, 0).click()
  await next(page).click()
  await expect
    .soft(toast(page, 'error', 'Relacionamento incompleto').first())
    .toBeVisible()
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]', {
          hasText: 'Escolha o destino do campo "Fornecedor".',
        })
        .first(),
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-IMP-024
test('TBL-03d all columns ignored: "Selecione ao menos um campo para importar"', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'toast-error' })
  await openImport(page)
  await uploadAndAnalyze(page, files.csvNewTable())
  await next(page).click()
  for (let i = 0; i < 4; i++)
    await page.getByTestId(`file-import-column-toggle-${i}`).click()
  await expect
    .soft(page.getByTestId('file-import-step-columns'))
    .toContainText('0 de 4')
  await next(page).click()
  // Step 2 does not require a checked column (file-import.validator.ts): the review opens with the
  // warning, and Importar is what rejects (handleCommit in file-import.tsx).
  const review = page.getByTestId('file-import-step-review')
  await expect(review).toBeVisible()
  await expect
    .soft(review)
    .toContainText(
      'Nenhum campo marcado para importar. Volte para a etapa anterior e marque ao menos um.',
    )
  let commits = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/commit')) commits += 1
  })
  await next(page).click()
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]', {
          hasText: 'Selecione ao menos um campo para importar',
        })
        .first(),
    )
    .toBeVisible()
  expect.soft(commits).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03e target picked on one relationship column does not leak to another', async ({
  page,
  errors,
}) => {
  const api = await master()
  const target = await scratchTable(api, 'E2E Vaza')
  try {
    await openImport(page)
    await uploadAndAnalyze(page, files.csvNewTable())
    await next(page).click()
    await col(page, 1).click()
    await setType(page, 'Relacionamento')
    await page.getByTestId('file-import-relation-link-tab').click()
    const tableInput = page
      .getByTestId('file-import-column-relation')
      .getByRole('combobox')
      .first()
    await tableInput.click()
    await tableInput.fill(target.name)
    await page.getByRole('option', { name: target.name }).first().click()
    await col(page, 3).click()
    await setType(page, 'Relacionamento')
    await page.getByTestId('file-import-relation-link-tab').click()
    const other = page
      .getByTestId('file-import-column-relation')
      .getByRole('combobox')
      .first()
    await expect
      .soft(other, 'destino da coluna Categoria apareceu na coluna Fornecedor')
      .not.toHaveAttribute('placeholder', target.name)
    await expect
      .soft(
        page
          .getByTestId('file-import-column-relation')
          .getByText('Campo que casa com o valor da célula'),
        'campo de comparacao herdado da outra coluna',
      )
      .toHaveCount(0)
  } finally {
    await dropTable(api, target.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03m relationship: pick the target table and search the field that matches the cell', async ({
  page,
  errors,
}) => {
  const api = await master()
  const target = await scratchTable(api, 'E2E Casa')
  try {
    await openImport(page)
    await uploadAndAnalyze(page, files.csvNewTable())
    await next(page).click()
    await col(page, 3).click()
    await setType(page, 'Relacionamento')
    await page.getByTestId('file-import-relation-link-tab').click()
    const rel = page.getByTestId('file-import-column-relation')
    const tableInput = rel.getByRole('combobox').first()
    await tableInput.click()
    await tableInput.fill(target.name)
    await page.getByRole('option', { name: target.name }).first().click()
    const fieldInput = rel.getByRole('combobox', {
      name: 'Campo que casa com o valor da célula',
    })
    await expect(fieldInput).toBeVisible()
    await fieldInput.click()
    await fieldInput.fill('Nom')
    await page.getByRole('option', { name: /Nome/ }).first().click()
    // Column selects: value without a match and separator.
    await choose(
      page,
      rel.getByRole('combobox', { name: 'Valor sem registro correspondente' }),
      'Deixar o campo vazio',
    )
    await expect
      .soft(
        rel.getByRole('combobox', {
          name: 'Valor sem registro correspondente',
        }),
      )
      .toContainText('Deixar o campo vazio')
    const sep = rel.getByRole('combobox', {
      name: 'Separador dentro da célula',
    })
    await sep.click()
    await page
      .getByRole('option')
      .filter({ hasNotText: 'Sem separador' })
      .first()
      .click()
    await expect.soft(sep).not.toContainText('Sem separador')
    await expect
      .soft(
        page
          .getByTestId('file-import-column-item-3')
          .getByLabel('Relacionamento sem tabela de destino'),
      )
      .toHaveCount(0)
  } finally {
    await dropTable(api, target.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03f switching sheets updates the header candidate rows', async ({
  page,
  errors,
}) => {
  const xlsx = await makeXlsx(`abas-${uniq('')}`)
  await openImport(page)
  await uploadAndAnalyze(page, xlsx)
  await page.locator('#file-import-header').click()
  await expect
    .soft(page.getByRole('option', { name: /Linha 1 · Resumo da planilha/ }))
    .toBeVisible()
  await page.keyboard.press('Escape')
  const re = waitApi(page, 'POST', /\/analyze$/, 60_000)
  await choose(page, page.locator('#file-import-sheet'), 'Dados')
  await re
  await page.locator('#file-import-header').click()
  await expect
    .soft(
      page.getByRole('option', { name: /Linha 2 · Nome/ }),
      'linhas de cabecalho continuam as da aba anterior',
    )
    .toBeVisible()
  // Picks a header row (re-analyzes).
  const reHeader = waitApi(page, 'POST', /\/analyze$/, 60_000)
  await page.getByRole('option').last().click()
  await reHeader
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03g without websocket the polling settles the import state', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const listName = `E2E SemSocket ${uniq('')}`.slice(0, 40)
  errors.allow({ kind: 'requestfailed', url: /socket\.io/ })
  errors.allow({ kind: 'console', text: /socket|WebSocket|ERR_FAILED/i })
  await page.routeWebSocket(/socket\.io/, async (ws) => {
    await ws.close()
  })
  await page.route(/socket\.io/, (r) => r.abort())
  try {
    await openImport(page)
    await uploadAndAnalyze(page, files.csvNewTable())
    await page.getByLabel(/^Nome da tabela/).fill(listName)
    await next(page).click()
    await next(page).click()
    const status = page.waitForResponse(
      (r) =>
        /\/tables\/imports\/[^/]+$/.test(new URL(r.url()).pathname) &&
        r.request().method() === 'GET',
      { timeout: 60_000 },
    )
    await next(page).click()
    await status
    const prog = page.getByTestId('file-import-step-progress')
    await expect
      .soft(
        prog.getByText(/Importação concluída|A importação falhou/),
        'sem socket o titulo fica "Importando" para sempre',
      )
      .toBeVisible({ timeout: 60_000 })
    await expect
      .soft(page.getByTestId('file-import-open-table-link'))
      .toBeVisible()
  } finally {
    await dropTablesNamed(api, listName)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03h 500 on analysis: handled toast, no loose rejected promise; 5xx on commit offers "Tentar de novo"', async ({
  page,
  errors,
}) => {
  const api = await master()
  const listName = `E2E Imp500 ${uniq('')}`.slice(0, 40)
  errors.allow({ kind: 'http', status: 500, url: /\/tables\/imports\// })
  errors.allow({
    kind: 'toast-error',
    text: /Erro ao analisar o arquivo|Erro ao iniciar a importação/,
  })
  try {
    await openImport(page)
    await force500(page, /\/tables\/imports\/[^/]+\/analyze$/, 'POST')
    await pick(page).setInputFiles(files.csvNewTable())
    await next(page).click()
    await expect
      .soft(toast(page, 'error', 'Erro ao analisar o arquivo').first())
      .toBeVisible()
    await expect.soft(page.getByTestId('file-import-step-upload')).toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    await next(page).click()
    await expect(page.getByTestId('file-import-step-name')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByLabel(/^Nome da tabela/).fill(listName)
    await next(page).click()
    await next(page).click()
    await force500(page, /\/tables\/imports\/[^/]+\/commit$/, 'POST')
    await next(page).click()
    await expect
      .soft(toast(page, 'error', 'Erro ao iniciar a importação').first())
      .toBeVisible()
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]')
          .getByRole('button', { name: 'Tentar de novo' })
          .first(),
      )
      .toBeVisible()
    await expect.soft(page.getByTestId('file-import-step-review')).toBeVisible()
  } finally {
    await dropTablesNamed(api, listName)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-IMP-037
test('TBL-03i column with more than 200 distinct values shows the alert and does not block', async ({
  page,
  errors,
}) => {
  mkdirSync(FILES_DIR, { recursive: true })
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Muitos')
  ws.addRow(['Codigo', 'Nome'])
  for (let i = 1; i <= 210; i++) ws.addRow([`C${i}`, `Item ${i}`])
  const path = join(FILES_DIR, `muitos-${uniq('')}.xlsx`)
  await wb.xlsx.writeFile(path)
  await openImport(page)
  await uploadAndAnalyze(page, path)
  await next(page).click()
  await col(page, 0).click()
  await setType(page, 'Dropdown')
  await expect
    .soft(page.getByTestId('file-import-options-warning'))
    .toContainText('Acima de 200 costuma ser texto livre')
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-03j registered without CREATE_TABLE: /tables/import-file does not open the wizard', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/tables/import-file')
    await waitHydrated(page)
    // Anchor: the private shell is up, so the route already decided (the step mounts with it).
    await expect(page.getByTestId('private-layout')).toBeVisible()
    await expect
      .soft(page.getByTestId('file-import-step-upload'))
      .toHaveCount(0)
  } finally {
    await ctx.close()
  }
})

test('TBL-03k simple CSV end to end: the created table opens with the records', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const listName = `E2E CSV ${uniq('')}`.slice(0, 40)
  let slug: string | null = null
  try {
    await openImport(page)
    await uploadAndAnalyze(page, files.csvNewTable())
    await expect
      .soft(page.getByTestId('file-import-step-name'))
      .toContainText(/4 colunas · 12 linhas/)
    await expect
      .soft(page.getByTestId('file-import-sheet-field'), 'CSV tem uma aba so')
      .toHaveCount(0)
    await page.getByLabel(/^Nome da tabela/).fill(listName)
    await next(page).click()
    await next(page).click()
    await next(page).click()
    await expect(
      page
        .getByTestId('file-import-step-progress')
        .getByText('Importação concluída'),
    ).toBeVisible({ timeout: 120_000 })
    await page.getByTestId('file-import-open-table-link').click()
    slug = new URL(page.url()).pathname.split('/').pop() ?? null
    expect.soft((await listRows(api, defined(slug))).meta.total).toBe(12)
    await expect
      .soft(page.getByText('Produto 1', { exact: true }).first())
      .toBeVisible()
  } finally {
    await dropTable(api, slug)
    await dropTablesNamed(api, listName)
  }
  expect.soft(errors.unexpected()).toEqual([])
  void slugOf
})

// covers: F-IMP-063
test('TBL-03l FAILED status (no socket) shows the failure box', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const listName = `E2E ImpFalha ${uniq('')}`.slice(0, 40)
  errors.allow({ kind: 'requestfailed', url: /socket\.io/ })
  errors.allow({ kind: 'console', text: /socket|WebSocket|ERR_FAILED/i })
  await page.routeWebSocket(/socket\.io/, async (ws) => {
    await ws.close()
  })
  await page.route(/socket\.io/, (r) => r.abort())
  // The import really runs; only the status query is simulated as FAILED.
  await page.route(
    (u) => /^\/tables\/imports\/[^/]+$/.test(u.pathname),
    async (r) => {
      if (r.request().method() !== 'GET') return r.fallback()
      await r.fulfill({
        status: 200,
        json: {
          status: 'FAILED',
          processed: 0,
          total: 12,
          errors: 0,
          step: null,
          tableSlug: null,
        },
      })
    },
  )
  try {
    await openImport(page)
    await uploadAndAnalyze(page, files.csvNewTable())
    await page.getByLabel(/^Nome da tabela/).fill(listName)
    await next(page).click()
    await next(page).click()
    await next(page).click()
    await expect
      .soft(
        page.getByText('A importação falhou antes de criar qualquer registro.'),
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await dropTablesNamed(api, listName)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
