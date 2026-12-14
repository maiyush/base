import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { createField, listRows, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickOutside,
  exerciseDialogClose,
  expectToast,
  waitApi,
} from './support/base-ui'
import {
  csvSeparator,
  downloadText,
  json,
  openTool,
  pickTable,
  stripSlug,
  withExtension,
} from './support/extensions'
import { defined, typed } from './support/narrow'
import { PUB3, allowRowNoise, createRow, drop, scratch } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-03 (docs/USER-FLOWS.md 2.17) — `/tools/core/tables-import-export`
 * (`extensions/core/tools/tables-import-export/{export-section,import-section,import-csv-section}.tsx`).
 * Exports disposable tables (one with a relationship to another outside the selection), imports the
 * JSON back with renaming and imports CSV. Everything born here is deleted in the `finally`.
 */
test.use({ storageState: statePath('master') })

// covers: F-TOOL-012 F-TOOL-013 F-TOOL-014 F-TOOL-015 F-TOOL-016 F-TOOL-017 F-TOOL-018 F-TOOL-019
// covers: F-TOOL-020 F-TOOL-022 F-TOOL-023 F-TOOL-024 F-TOOL-025 F-TOOL-026
test('TOOL-03 export with a relationship outside the selection, import with a slug conflict and rename', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  allowRowNoise(errors)
  errors.allow({
    kind: 'http',
    status: 400,
    url: /\/tools\/(export|import)-table$/,
  })
  errors.allow({ kind: 'http', status: 409, url: /\/tools\/import-table$/ })
  errors.allow({
    kind: 'http',
    status: 422,
    url: /\/tools\/(export|import)-table$/,
  })
  const api = await master()
  const restore = await withExtension(api, 'tables-import-export')
  const alvo = await scratch(api, 'ExpAlvo')
  const origem = await scratch(api, 'ExpOrigem')
  const targetName = defined(alvo.fields.find((f) => f.slug === 'nome'))
  await createField(api, origem.slug, {
    name: 'Ref',
    type: 'RELATIONSHIP',
    permissions: PUB3,
    relationship: {
      table: { _id: alvo._id, slug: alvo.slug },
      field: { _id: targetName._id, slug: 'nome' },
      order: 'asc',
    },
  })
  const a1 = await createRow(api, alvo.slug, { nome: 'AlvoUm' })
  await createRow(api, origem.slug, { nome: 'OrigemUm', ref: [a1._id] })
  await createRow(api, origem.slug, { nome: 'OrigemDois' })
  const imported: Array<string> = []
  try {
    await openTool(
      page,
      'Importar / Exportar Tabela',
      'tool-tables-import-export',
    )
    await a11y('tool-tables-import-export')
    const exp = page.getByTestId('export-table-section')
    await expect.soft(exp).toContainText('Exportar tabela(s)')
    await expect
      .soft(exp)
      .toContainText(
        'Selecione uma ou mais tabelas e o que deseja incluir no arquivo JSON.',
      )
    const submit = page.getByTestId('export-table-submit-btn')
    await expect.soft(submit, 'sem tabela nao exporta').toBeDisabled()
    await pickTable(page, exp.locator('#export-tables'), origem.name)
    await page.keyboard.press('Escape')
    const structure = exp.locator('[data-slot="checkbox"]').nth(0)
    const data = exp.locator('[data-slot="checkbox"]').nth(1)
    await expect.soft(structure).toHaveAttribute('aria-checked', 'true')
    await expect.soft(data).toHaveAttribute('aria-checked', 'false')
    await exp.getByText('Estrutura', { exact: true }).click()
    await expect.soft(submit, 'sem conteudo nao exporta').toBeDisabled()
    await exp.getByText('Estrutura', { exact: true }).click()
    await exp.getByText('Dados', { exact: true }).click()
    await expect.soft(data).toHaveAttribute('aria-checked', 'true')

    // Relationship outside the selection -> warning; "Voltar" hides; "Exportar mesmo assim" downloads.
    let res = waitApi(page, 'POST', /\/tools\/export-table$/)
    await submit.click()
    const r1 = await res
    expect.soft(r1.request().postDataJSON()).toEqual({
      slugs: [origem.slug],
      exportType: 'full',
      acknowledgeMissingRelationships: false,
    })
    const warn = exp.getByText(
      /Relacionamentos fora da seleção|Relationships outside the selection/,
    )
    await expect(warn).toBeVisible()
    await expect.soft(exp).toContainText(alvo.slug)
    await exp
      .getByRole('button', { name: 'Voltar para ajustar seleção' })
      .click()
    await expect.soft(warn).toBeHidden()
    await submit.click()
    await expect(warn).toBeVisible()
    const file = await downloadText(page, () =>
      exp.getByRole('button', { name: 'Exportar mesmo assim' }).click(),
    )
    expect
      .soft(file.name)
      .toMatch(new RegExp(`^${origem.slug}-full-\\d{4}-\\d{2}-\\d{2}\\.json$`))
    await expectToast(page, 'success', 'Tabela(s) exportada(s) com sucesso.')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: '1 tabela baixada' }),
      )
      .toBeVisible()
    const pkg = typed<{ header: { platform: string } }>(JSON.parse(file.text))
    expect.soft(pkg.header.platform).toBe('lowcodejs')

    // Importing the same file: summary; the slug already exists -> conflict; rename and import.
    const imp = page.getByTestId('import-table-section')
    await expect
      .soft(imp)
      .toContainText('Carregue um arquivo JSON exportado pela plataforma')
    await imp
      .locator('#import-file')
      .setInputFiles(json('pacote.json', file.text))
    await expect(imp.getByText('Arquivo válido')).toBeVisible()
    for (const label of [
      'Exportado por',
      'Tipo',
      'Tabelas',
      'Campos',
      'Menus',
      'Data',
    ])
      await expect
        .soft(imp.getByText(label, { exact: true }).first())
        .toBeVisible()
    await expect.soft(imp).toContainText('Estrutura + Dados')
    const rename = imp.getByLabel(`Nome da tabela ${origem.name}`)
    await expect.soft(rename).toHaveValue(origem.name)
    // The slug conflict is caught before sending (preflight by name in
    // import-section.tsx): the field is flagged and Import stays disabled, so
    // no POST goes out with a name that already exists.
    await expect
      .soft(imp.getByText('Já existe, escolha outro nome'))
      .toBeVisible()
    await expect
      .soft(
        page.getByTestId('import-table-submit-btn'),
        'slug existente nao importa',
      )
      .toBeDisabled()
    await rename.fill('')
    await expect
      .soft(
        page.getByTestId('import-table-submit-btn'),
        'nome vazio nao importa',
      )
      .toBeDisabled()
    const newName = `Imp ${Date.now().toString(36)}`
    await rename.fill(newName)
    await expect
      .soft(
        imp.getByText('Já existe, escolha outro nome'),
        'nome novo some com o aviso',
      )
      .toBeHidden()
    res = waitApi(page, 'POST', /\/tools\/import-table$/, 180_000)
    await page.getByTestId('import-table-submit-btn').click()
    const progress = page.getByRole('dialog', {
      name: /Importando tabela\(s\)|Importação concluída|Falha na importação/,
    })
    await expect(progress).toBeVisible()
    const ok1 = await res
    expect(ok1.status()).toBeLessThan(300)
    expect
      .soft(ok1.request().postDataJSON())
      .toMatchObject({ tables: [{ slug: origem.slug, name: newName }] })
    const result = typed<{ slug: string; tables: Array<{ slug: string }> }>(
      await ok1.json(),
    )
    imported.push(...result.tables.map((t) => t.slug))
    await expectToast(page, 'success', 'Importação concluída.')
    // With 1 table it navigates to it (the modal may have already closed).
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/tables/${result.slug}`), { timeout: 30_000 })
    const rows = await listRows(api, result.slug)
    expect.soft(rows.meta.total, 'registros importados').toBe(2)
  } finally {
    // The page is still on the imported table: leave it before dropping, or
    // its refetch hits a 404 and shows the error screen.
    await page.goto('about:blank')
    for (const s of imported) await drop(api, s)
    await drop(api, origem.slug)
    await drop(api, alvo.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-019 F-TOOL-021 F-TOOL-024 F-TOOL-025 F-TOOL-026
test('TOOL-03a import "data only" and invalid files', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'tables-import-export')
  const t = await scratch(api, 'ExpDados')
  const t2 = await scratch(api, 'ExpDados2')
  await createRow(api, t.slug, { nome: 'DadoUm' })
  await createRow(api, t2.slug, { nome: 'DadoDois' })
  try {
    const exported = await ok<Record<string, unknown>>(
      await api.post('/tools/export-table', {
        data: {
          slugs: [t.slug],
          exportType: 'data',
          acknowledgeMissingRelationships: false,
        },
      }),
    )
    // Two tables: without the navigation to the table (only with 1), the dialog stays until the end.
    const exported2 = await ok<Record<string, unknown>>(
      await api.post('/tools/export-table', {
        data: {
          slugs: [t.slug, t2.slug],
          exportType: 'data',
          acknowledgeMissingRelationships: false,
        },
      }),
    )
    await page.goto('/tools/core/tables-import-export')
    await waitHydrated(page)
    const imp = page.getByTestId('import-table-section')
    await expect(imp).toBeVisible({ timeout: 30_000 })
    const input = imp.locator('#import-file')

    await input.setInputFiles({
      name: 'nota.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('oi'),
    })
    await expect
      .soft(
        imp.getByText(
          'O arquivo deve ser um JSON (.json) ou o .zip de "Exportar com arquivos".',
        ),
      )
      .toBeVisible()
    await input.setInputFiles({
      name: 'sem-pacote.zip',
      mimeType: 'application/zip',
      // Zip vazio (só o fim do diretório central): abre, mas não tem o pacote.
      buffer: Buffer.from([
        0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0,
      ]),
    })
    await expect
      .soft(
        imp.getByText(
          'O .zip não tem o pacote.json. Envie o arquivo gerado por "Exportar com arquivos".',
        ),
      )
      .toBeVisible()
    await input.setInputFiles(json('qualquer.json', { a: 1 }))
    await expect
      .soft(
        imp.getByText(
          'Arquivo inválido. O arquivo deve ter sido exportado pela plataforma LowCodeJS.',
        ),
      )
      .toBeVisible()
    await input.setInputFiles(json('quebrado.json', '{ nao e json'))
    await expect
      .soft(
        imp.getByText('Erro ao ler o arquivo. Verifique se é um JSON válido.'),
      )
      .toBeVisible()
    await input.setInputFiles(
      json('sem-tabela.json', {
        header: { platform: 'lowcodejs', exportType: 'full' },
      }),
    )
    await expect
      .soft(imp.getByText(/O arquivo não contém estrutura de tabela/))
      .toBeVisible()
    const old = typed<
      { data?: Array<Record<string, unknown>> } & Record<string, unknown>
    >(JSON.parse(JSON.stringify(exported)))
    await input.setInputFiles(json('antigo.json', stripSlug(old)))
    await expect
      .soft(imp.getByText(/Este arquivo foi exportado numa versão anterior/))
      .toBeVisible()
    await expect
      .soft(page.getByTestId('import-table-submit-btn'))
      .toBeDisabled()

    // Data only: read-only list of the target tables; importing adds the records.
    await input.setInputFiles(json('dados.json', exported))
    await expect(imp.getByText('Arquivo válido')).toBeVisible()
    await expect
      .soft(
        imp.getByText(
          'Os dados serão inseridos nestas tabelas já existentes (casadas pelo slug):',
        ),
      )
      .toBeVisible()
    await expect.soft(imp).toContainText(`/${t.slug}`)
    await expect.soft(imp).toContainText('1 registro')
    const res = waitApi(page, 'POST', /\/tools\/import-table$/, 120_000)
    await page.getByTestId('import-table-submit-btn').click()
    // No progress dialog check here: with one table the app navigates to it on success and a
    // fast import unmounts the dialog before it can be seen. The response and toast anchor it.
    expect((await res).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Importação concluída.')
    // With 1 table the app navigates to it (import-section.tsx:337-342) and the dialog unmounts with it.
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/tables/${t.slug}`), { timeout: 30_000 })
    expect.soft((await listRows(api, t.slug)).meta.total).toBe(2)
    await page.goto('/tools/core/tables-import-export')
    await waitHydrated(page)
    await expect(imp).toBeVisible({ timeout: 30_000 })

    // The progress dialog can be closed (even during the import, "Ocultar"). In the
    // completed state: Fechar, Esc and outside click. Each opening is a new import (adds 1 record
    // to each of the two tables).
    const progressName =
      /Importando tabela\(s\)|Importação concluída|Falha na importação/
    const dlg = page.getByRole('dialog', { name: progressName })
    const importAgain = async (): Promise<void> => {
      await input.setInputFiles(json('dados-fechar.json', exported2))
      await expect(imp.getByText('Arquivo válido')).toBeVisible()
      const posted = waitApi(page, 'POST', /\/tools\/import-table$/, 120_000)
      await page.getByTestId('import-table-submit-btn').click()
      expect((await posted).status()).toBeLessThan(300)
      await expect(dlg).toBeVisible()
      await expect
        .soft(
          dlg,
          'importacao terminou (200) e o dialog nao passou a "Importação concluída"',
        )
        .toHaveAccessibleName('Importação concluída', { timeout: 10_000 })
      await expect
        .soft(dlg)
        .toContainText('Os dados foram importados com sucesso.')
    }
    // "Ocultar" (in progress) or "Fechar" (completed) is the footer button that closes.
    await exerciseDialogClose(page, importAgain, progressName, {
      cancel: /^(Ocultar|Fechar)$/,
    })
    expect
      .soft(
        (await listRows(api, t.slug)).meta.total,
        'cada importacao somou 1 registro',
      )
      .toBe(5)
    expect
      .soft(
        (await listRows(api, t2.slug)).meta.total,
        'cada importacao somou 1 registro',
      )
      .toBe(4)

    // Hide during the import: Esc and outside click close, the import goes on.
    await page.route(/\/tools\/import-table$/, async (r) => {
      await new Promise((res2) => setTimeout(res2, 2500))
      await r.fallback()
    })
    // Two tables: with only one, success navigates to /tables/<slug> (import-section.tsx) and the
    // `finally` deleted the table with its GET still in flight (404 "Tabela não encontrada").
    await input.setInputFiles(json('dados2.json', exported2))
    await page.getByTestId('import-table-submit-btn').click()
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText(
        'Isso pode levar alguns segundos. Você pode ocultar esta janela; a importação continua no servidor.',
      )
    await expect
      .soft(dlg.getByRole('button', { name: 'Ocultar' }))
      .toBeVisible()
    await clickOutside(page)
    await expect.soft(dlg).toBeHidden()
    await expectToast(page, 'success', 'Importação concluída.')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  } finally {
    await drop(api, t.slug)
    await drop(api, t2.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-027 F-TOOL-028 F-TOOL-029 F-TOOL-030 F-TOOL-031 F-TOOL-032
test('TOOL-03b import rows via CSV: template, upload, progress and "Nova importação"', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'tables-import-export')
  const t = await scratch(api, 'Csv', [{ name: 'Codigo', type: 'TEXT_SHORT' }])
  try {
    await page.goto('/tools/core/tables-import-export')
    await waitHydrated(page)
    const csv = page.getByTestId('import-csv-section')
    await expect(csv).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(csv)
      .toContainText(
        'Selecione uma tabela, baixe o template com os campos disponíveis e envie o arquivo CSV preenchido.',
      )
    await expect
      .soft(
        csv.getByRole('button', { name: 'Baixar Template CSV' }),
        'sem tabela nao ha template',
      )
      .toHaveCount(0)
    const combo = csv.locator('#import-csv-table')
    await combo.click()
    await combo.fill(t.name)
    await page.getByRole('option', { name: t.name }).first().click()
    const tpl = await downloadText(page, () =>
      csv.getByRole('button', { name: 'Baixar Template CSV' }).click(),
    )
    // The name comes from the backend Content-Disposition, with the date (csv-export.service.ts filename()).
    expect
      .soft(tpl.name)
      .toMatch(new RegExp(`^template-${t.slug}-\\d{4}-\\d{2}-\\d{2}\\.csv$`))
    const header = tpl.text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? ''
    expect.soft(header.toLowerCase()).toContain('nome')
    const cols = header.split(/[;,]/).map((c) => c.replace(/"/g, '').trim())
    const sep = csvSeparator(header)
    const line = (n: string, c: string): string =>
      cols
        .map((col) => {
          if (/nome/i.test(col)) return n
          if (/codigo|código/i.test(col)) return c
          return ''
        })
        .join(sep)
    const body = [header, line('CsvUm', 'C1'), line('CsvDois', 'C2')].join('\n')
    await expect
      .soft(
        page.getByTestId('import-csv-submit-btn'),
        'sem arquivo nao importa',
      )
      .toBeDisabled()
    await csv.locator('#import-csv-file-input').setInputFiles({
      name: 'linhas.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(body),
    })
    await expect.soft(csv).toContainText('linhas.csv')
    const res = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows/imports/csv$`),
      60_000,
    )
    await page.getByTestId('import-csv-submit-btn').click()
    expect((await res).status()).toBeLessThan(300)
    await expect(
      csv.getByText(
        /Importação concluída: \d+ linhas? importadas?, \d+ ignoradas?\./,
      ),
    ).toBeVisible({ timeout: 60_000 })
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Importação concluída.',
        }),
      )
      .toBeVisible()
    expect.soft((await listRows(api, t.slug)).meta.total).toBe(2)
    // The "Importação concluída." toast may cover the button (screen corner): waits for it to leave. The
    // Sonner pauses the timer with the mouse over it, so the mouse leaves the corner first.
    await page.mouse.move(0, 0)
    await expect(
      page
        .locator('[data-sonner-toast]')
        .filter({ hasText: 'Importação concluída.' }),
    ).toHaveCount(0, { timeout: 15_000 })
    await csv.getByRole('button', { name: 'Nova importação' }).click()
    await expect
      .soft(csv.getByText(/Importação concluída: \d+ linhas?/))
      .toBeHidden()
  } finally {
    await drop(api, t.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-012
test('TOOL-03c import/export without USE_TABLE_IMPORT_EXPORT: "Acesso negado"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const user = await disposableUser(['MANAGE_TOOLS'])
  const ctx = await browser.newContext({ storageState: user.state })
  try {
    const page = await ctx.newPage()
    await page.goto('/tools/core/tables-import-export')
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
