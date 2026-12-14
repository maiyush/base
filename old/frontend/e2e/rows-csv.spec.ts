import { readFileSync } from 'node:fs'

import { statePath } from './support/actors'
import { listRows, master } from './support/api'
import { exerciseDialogClose, force500, waitApi } from './support/base-ui'
import { files } from './support/files'
import { defined, typed } from './support/narrow'
import {
  allowRowNoise,
  createRow,
  csvTable,
  drop,
  listRow,
  nobody,
  openImport,
  regGroup,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-10 (docs/USER-FLOWS.md 2.14) — export and import records CSV
 * (`components/common/csv-dropdown.tsx`, `TC/import-csv-dialog.tsx`, `/csv-import` socket).
 * Disposable table with the `import.csv` fields (Texto, Inteiro, Email, Situação).
 */
test.use({ storageState: statePath('master') })

// covers: F-CSV-001 F-CSV-002 F-CSV-003 F-CSV-004 F-CSV-005 F-CSV-006 F-CSV-007 F-CSV-008 F-CSV-009
test('ROW-10 export with filter, download template and import CSV with progress', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  try {
    await createRow(api, t.slug, { nome: 'Exportado1', texto: 'Exp1' })
    await createRow(api, t.slug, { nome: 'Exportado2', texto: 'Exp2' })
    // Export with an active filter in the URL.
    await openTable(page, t.slug, '?nome=Exportado1')
    await page.getByTestId('table-rows-csv-btn').click()
    const exp = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${t.slug}/rows/exports/csv$`),
    )
    const dl = page.waitForEvent('download')
    await page.getByTestId('table-rows-csv-export').click()
    const res = await exp
    expect.soft(res.url()).toContain('nome=Exportado1')
    expect
      .soft(res.url(), 'export repassa page/perPage da rota')
      .not.toMatch(/[?&](page|perPage)=/)
    const download = await dl
    expect.soft(download.suggestedFilename()).toMatch(/\.csv$/)
    // The body comes as a stream (chunked) and the browser consumes it as a Blob: Playwright's
    // `res.text()` comes back empty. Reads the file the user downloaded.
    const content = readFileSync(defined(await download.path()), 'utf8')
    expect.soft(content).toContain('Exportado1')
    expect.soft(content, 'linhas = filtro').not.toContain('Exportado2')

    // Import: dialog (Esc, outside click), template, file, progress.
    await openTable(page, t.slug)
    const dlg = page.getByRole('dialog', { name: 'Importar CSV' })
    await openImport(page)
    await expect
      .soft(dlg)
      .toContainText(
        'Baixe o template, preencha com seus dados e envie o arquivo.',
      )
    await a11y('row-import-csv')
    await page.keyboard.press('Escape')
    await expect.soft(dlg, 'Esc fecha').toBeHidden()
    // 0.12: no Cancel before completing (only "Fechar" at the end); Esc and outside click close.
    await exerciseDialogClose(page, () => openImport(page), 'Importar CSV', {
      cancel: null,
    })
    await openImport(page)
    const tpl = waitApi(
      page,
      'GET',
      new RegExp(`/tables/${t.slug}/rows/imports/csv/template$`),
    )
    const tplDl = page.waitForEvent('download')
    await dlg.getByRole('button', { name: 'Baixar Template' }).click()
    expect.soft((await tpl).ok()).toBe(true)
    expect.soft((await tplDl).suggestedFilename()).toMatch(/\.csv$/)
    await expect
      .soft(dlg.getByRole('button', { name: 'Importar' }))
      .toBeDisabled()
    await dlg.getByLabel('Arquivo CSV').setInputFiles(files.csv())
    await expect.soft(dlg.getByText('import.csv')).toBeVisible()
    const post = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows/imports/csv$`),
    )
    await dlg.getByRole('button', { name: 'Importar' }).click()
    const jobRes = await post
    expect.soft(jobRes.ok()).toBe(true)
    expect
      .soft(typed<{ jobId?: string }>(await jobRes.json()).jobId)
      .toBeTruthy()
    const toastOk = page.locator('[data-sonner-toast]', {
      hasText: 'Importação concluída.',
    })
    await expect(toastOk).toBeVisible({ timeout: 60_000 })
    await expect.soft(toastOk).toContainText(/\d+ importadas, \d+ ignoradas/)
    // The footer "Fechar"; the dialog X has the same accessible name.
    const fechar = dlg
      .locator('[data-slot="dialog-footer"]')
      .getByRole('button', { name: 'Fechar' })
    await expect.soft(fechar).toBeVisible()
    await fechar.click()
    await expect
      .soft(listRow(page, 'Importado01'), 'linhas novas na lista sem F5')
      .toBeVisible()
    const total = (await listRows(api, t.slug)).meta.total
    expect
      .soft(total, '2 exportados + importadas validas')
      .toBeGreaterThanOrEqual(2 + 17)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-10a completion message shows inside the dialog', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  try {
    await openTable(page, t.slug)
    await openImport(page)
    const dlg = page.getByRole('dialog', { name: 'Importar CSV' })
    await dlg.getByLabel('Arquivo CSV').setInputFiles(files.csv())
    await dlg.getByRole('button', { name: 'Importar' }).click()
    await expect(
      page.locator('[data-sonner-toast]', { hasText: 'Importação concluída.' }),
    ).toBeVisible({ timeout: 60_000 })
    await expect
      .soft(
        dlg.getByText(
          /Importação concluída: \d+ linhas? importadas?, \d+ ignoradas?\./,
        ),
        'mensagem inline nunca aparece (import-csv-dialog.tsx:74-78,194)',
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-10b during the upload the footer shows the state (it is not left without a button)', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  try {
    await openTable(page, t.slug)
    await openImport(page)
    const dlg = page.getByRole('dialog', { name: 'Importar CSV' })
    await page.route(
      (u) => /\/rows\/imports\/csv$/.test(u.pathname),
      async (route) => {
        await new Promise((r) => setTimeout(r, 3_000))
        await route.continue()
      },
    )
    await dlg.getByLabel('Arquivo CSV').setInputFiles(files.csv())
    const sent = page.waitForRequest((r) =>
      /\/rows\/imports\/csv$/.test(new URL(r.url()).pathname),
    )
    await dlg.getByRole('button', { name: 'Importar' }).click()
    // Anchor: the upload is in flight (held 3 s by the route above).
    await sent
    expect
      .soft(
        await dlg
          .getByRole('button')
          .filter({ hasText: /Importar|Importando|Enviando/ })
          .count(),
        'rodape sem botao durante o upload (import-csv-dialog.tsx:208-229)',
      )
      .toBeGreaterThan(0)
    await expect(
      page.locator('[data-sonner-toast]', { hasText: 'Importação concluída.' }),
    ).toBeVisible({ timeout: 60_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

test('ROW-10c server error when starting the import shows the server message', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  errors.allow({ kind: 'http', status: 500 })
  try {
    await openTable(page, t.slug)
    await openImport(page)
    const dlg = page.getByRole('dialog', { name: 'Importar CSV' })
    await force500(page, /\/rows\/imports\/csv$/, 'POST')
    await dlg.getByLabel('Arquivo CSV').setInputFiles(files.csv())
    await dlg.getByRole('button', { name: 'Importar' }).click()
    await expect(dlg.getByText(/Erro/).first()).toBeVisible({ timeout: 20_000 })
    await expect
      .soft(
        dlg.getByText('Erro forçado pelo teste'),
        'mensagem do servidor trocada por texto fixo (import-csv-dialog.tsx:113-116)',
      )
      .toBeVisible()
    await expect
      .soft(
        dlg.getByRole('button', { name: 'Importar' }),
        'permite tentar de novo',
      )
      .toBeEnabled()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

test('ROW-10d failure to download the template warns the user', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'toast-error' })
  try {
    await openTable(page, t.slug)
    await openImport(page)
    await force500(page, /\/rows\/imports\/csv\/template$/, 'GET')
    await page
      .getByRole('dialog', { name: 'Importar CSV' })
      .getByRole('button', { name: 'Baixar Template' })
      .click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]'),
        'falha do template = promessa rejeitada sem toast (import-csv-dialog.tsx:120)',
      )
      .toBeVisible({ timeout: 10_000 })
    expect
      .soft(
        errors
          .unexpected()
          .filter((e) => e.kind !== 'pageerror' && e.kind !== 'console'),
      )
      .toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

test('ROW-10e user with only CREATE_ROW (no VIEW_ROW) reaches "Importar"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(
    api,
    'SoCria',
    [{ name: 'Texto', type: 'TEXT_SHORT' }],
    // Upload needs IMPORT_ROW_CSV AND CREATE_ROW (DECISIONS #63, table-view.tsx canImportCsv).
    {
      CREATE_ROW: regGroup(),
      IMPORT_ROW_CSV: regGroup(),
      VIEW_ROW: nobody(),
    },
  )
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await openTable(page, t.slug)
    await expect
      .soft(
        page.getByTestId('table-rows-csv-btn'),
        'the CSV menu shows Importar with CREATE_ROW + IMPORT_ROW_CSV, without VIEW_ROW',
      )
      .toBeVisible({ timeout: 15_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await ctx.close()
    await drop(api, t.slug)
  }
})

test('ROW-10f no button without an accessible name in the listing header', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await csvTable(api)
  try {
    await openTable(page, t.slug)
    const unnamed = await page
      .getByTestId('table-detail-page')
      .locator('button')
      .evaluateAll(
        (els) =>
          els.filter((el) => {
            const name = (
              el.getAttribute('aria-label') ??
              el.textContent ??
              ''
            ).trim()
            return !name && !el.getAttribute('aria-labelledby')
          }).length,
      )
    expect
      .soft(
        unnamed,
        'gatilho do "Importar CSV" e um botao vazio sem nome (import-csv-dialog.tsx:51)',
      )
      .toBe(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
