import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { PNG_1PX, master } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests, waitApi } from './support/base-ui'
import { alnum } from './support/env'
import {
  NINE_MB,
  UPLOAD_PART,
  exeFile,
  files,
  pngNamed,
  sizedFile,
} from './support/files'
import { typed } from './support/narrow'
import {
  allowRowNoise,
  drop,
  fieldGroup,
  fileInput,
  getRow,
  openNewRow,
  tabToFileChooser,
  textbox,
  uploadTable,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-05 (docs/USER-FLOWS.md 2.14) — file upload on the record
 * (`TC/table-row/table-row-file-field.tsx`, `components/common/file-upload/*`,
 * `lib/multipart-upload.ts`). Installation limit: 10 MB, 8 MB parts, 3 attempts
 * per part. Disposable table with `Arquivo` (1 file) and `Anexos` (several).
 */
test.use({ storageState: statePath('master') })

// covers: F-RFLD-014 F-RFLD-015 F-CELL-008 F-FB-012
test('ROW-05 multipart upload with progress, remove before saving, save, reopen and download', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  try {
    await openNewRow(page, t.slug)
    // No eager-create: the draft is born on the auto-save of the first required field.
    const draft = waitApi(
      page,
      'PATCH',
      new RegExp(`/tables/${t.slug}/rows/auto-save$`),
    )
    await textbox(page, 'Nome (obrigatório)').fill(alnum('Upload'))
    await page.keyboard.press('Tab')
    const id = typed<{ _id: string }>(await (await draft).json())._id
    const parts = countRequests(page, 'PUT', UPLOAD_PART)
    const created = waitApi(page, 'POST', /\/files$/)
    const complete = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/, 90_000)
    // Holds the parts a little to see the progress and Salvar disabled.
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      async (route) => {
        await new Promise((r) => setTimeout(r, 1_500))
        await route.continue()
      },
    )
    await fileInput(page, 'Anexos').setInputFiles([
      sizedFile('medio.bin', NINE_MB),
      files.png(),
    ])
    expect.soft((await created).ok()).toBe(true)
    await expect
      .soft(
        page.getByRole('button', { name: 'Salvar', exact: true }),
        'Salvar desabilitado durante o envio',
      )
      .toBeDisabled()
    await expect
      .soft(fieldGroup(page, 'Anexos').locator('[role="progressbar"]').first())
      .toBeVisible()
    await complete
    await expect(
      page.getByRole('button', { name: 'Salvar', exact: true }),
    ).toBeEnabled({ timeout: 90_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(parts(), '9 MB = 2 partes de 8 MB').toBeGreaterThanOrEqual(2)
    // Removing the just-uploaded PNG calls DELETE /storage/:id.
    const pngItem = fieldGroup(page, 'Anexos')
      .getByRole('listitem')
      .filter({ hasText: 'pequeno.png' })
    await expect(pngItem).toBeVisible()
    const del = waitApi(page, 'DELETE', /\/storage\/[^/]+$/)
    await pngItem.getByRole('button').last().click()
    expect
      .soft((await del).ok(), 'remover arquivo novo apaga do storage')
      .toBe(true)
    await expect.soft(pngItem).toHaveCount(0)
    const put = waitApi(page, 'PUT', new RegExp(`/rows/${id}$`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect.soft((await put).ok()).toBe(true)
    const saved = await getRow(api, t.slug, id)
    expect
      .soft(saved.anexos)
      .toEqual([expect.objectContaining({ originalName: 'medio.bin' })])

    // Detail: link and download. Before the edit below: in edit mode the auto-save saves
    // each change (as a draft), so removing the attachment from the form takes it off the record.
    await page.goto(`/tables/${t.slug}/row/${id}`)
    await waitHydrated(page)
    const cell = page.getByTestId('row-detail-view').getByTestId('file-cell')
    await expect(cell.getByRole('link', { name: 'medio.bin' })).toHaveAttribute(
      'title',
      'Abrir medio.bin em nova aba (botão direito para salvar)',
    )
    const dl = waitApi(page, 'GET', /\/files\/[^/]+\/download$/)
    await cell.getByRole('button', { name: 'Baixar medio.bin' }).click()
    expect.soft((await dl).ok()).toBe(true)

    // Reopen in edit mode: "Carregando arquivos…" and then the name.
    await page.goto(`/tables/${t.slug}/row/${id}/edit`)
    await waitHydrated(page)
    await expect
      .soft(fieldGroup(page, 'Anexos').getByText('medio.bin'))
      .toBeVisible({ timeout: 60_000 })
    // Removing an already saved file only takes it off the form (no DELETE /storage).
    const dels = countRequests(page, 'DELETE', /\/storage\//)
    await fieldGroup(page, 'Anexos')
      .getByRole('listitem')
      .filter({ hasText: 'medio.bin' })
      .getByRole('button')
      .last()
      .click()
    // Anchor: the file left the form; a DELETE would go out from that same click.
    await expect(
      fieldGroup(page, 'Anexos')
        .getByRole('listitem')
        .filter({ hasText: 'medio.bin' }),
    ).toHaveCount(0)
    expect
      .soft(dels(), 'arquivo ja salvo nao sai do storage ao remover do form')
      .toBe(0)
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-RFLD-014
test('ROW-05a-d rejections: repeated name, max files, extension and size', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  errors.allow({ kind: 'toast-error' })
  try {
    await openNewRow(page, t.slug)
    const err = (title: string, name: string): Locator =>
      page
        .locator('[data-sonner-toast][data-type="error"]', { hasText: title })
        .filter({ hasText: `"${name}" foi rejeitado` })
    // (a) repetido
    await fileInput(page, 'Anexos').setInputFiles(files.png())
    await expect(
      fieldGroup(page, 'Anexos').getByText('pequeno.png'),
    ).toBeVisible({ timeout: 30_000 })
    await fileInput(page, 'Anexos').setInputFiles(files.png())
    await expect
      .soft(err('Arquivo com esse nome já foi adicionado', 'pequeno.png'))
      .toBeVisible()
    // (b) max files (single field = 1)
    // The single field input is not `multiple` (setInputFiles rejects 2 files): 2 files arrive by drop.
    const two = await page.evaluateHandle((b64) => {
      const d = new DataTransfer()
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      for (const n of ['um.png', 'dois.png'])
        d.items.add(new File([bytes], n, { type: 'image/png' }))
      return d
    }, PNG_1PX.toString('base64'))
    await fieldGroup(page, 'Arquivo')
      .locator('[data-slot="file-upload-dropzone"]')
      .dispatchEvent('drop', { dataTransfer: two })
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]', {
            hasText: 'Máximo de 1 arquivos por envio',
          })
          .first(),
      )
      .toBeVisible()
    // (c) extension not accepted
    await fileInput(page, 'Anexos').setInputFiles(exeFile())
    await expect
      .soft(err('Tipo de arquivo não aceito', 'programa.exe'))
      .toBeVisible()
    // (d) over the size (12 MB > 10 MB)
    await fileInput(page, 'Anexos').setInputFiles(files.big())
    await expect.soft(err('Arquivo grande demais', 'grande.bin')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-05e resume: reloading midway and attaching again uploads only the missing parts', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  try {
    await openNewRow(page, t.slug)
    const big = sizedFile('retomar.bin', NINE_MB)
    // page.route does not hold the part PUT (an XHR with an 8 MB Blob bypasses Chromium's
    // interception: the route never fires). Instead, the upload is throttled through CDP: part 2
    // (1 MB) finishes and part 1 (8 MB) is still in flight when the page reloads.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: 512 * 1024,
    })
    const part2 = page.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        /\/parts\/2$/.test(new URL(r.url()).pathname),
      { timeout: 60_000 },
    )
    await fileInput(page, 'Anexos').setInputFiles(big)
    expect((await part2).ok()).toBe(true)
    const key = await page.evaluate(
      () =>
        Object.keys(localStorage).find((k) =>
          k.startsWith('lowcodejs:upload-resume:v1:retomar.bin|'),
        ) ?? null,
    )
    expect.soft(key, 'chave de retomada no localStorage').toBeTruthy()
    await page.reload()
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    })
    await waitHydrated(page)
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 30_000,
    })
    const partsGet = waitApi(page, 'GET', /\/files\/[^/]+\/parts$/, 60_000)
    const puts: Array<string> = []
    page.on('request', (r) => {
      if (r.method() === 'PUT' && UPLOAD_PART.test(new URL(r.url()).pathname))
        puts.push(new URL(r.url()).pathname)
    })
    const complete = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/, 90_000)
    await fileInput(page, 'Anexos').setInputFiles(big)
    expect
      .soft((await partsGet).ok(), 'retomada consulta GET /files/:id/parts')
      .toBe(true)
    expect.soft((await complete).ok()).toBe(true)
    expect
      .soft(
        puts.length > 0 && puts.every((p) => /\/parts\/1$/.test(p)),
        `so a parte que faltava (1) sobe (subiram: ${puts.join(', ')})`,
      )
      .toBe(true)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

test('ROW-05f part failure: 2 failures and the retry completes; 3 failures give "Erro ao fazer upload"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'toast-error', text: /Erro ao fazer upload/ })
  try {
    await openNewRow(page, t.slug)
    let failures = 0
    let limit = 2
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      async (route) => {
        if (route.request().method() === 'PUT' && failures < limit) {
          failures += 1
          await route.fulfill({
            status: 500,
            json: { message: 'falha forcada', code: 'E2E_FORCED' },
          })
          return
        }
        await route.continue()
      },
    )
    const ok1 = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/, 60_000)
    await fileInput(page, 'Anexos').setInputFiles(pngNamed('retry-ok.png'))
    expect
      .soft((await ok1).ok(), 'retry com backoff conclui depois de 2 falhas')
      .toBe(true)
    failures = 0
    limit = 99
    await fileInput(page, 'Anexos').setInputFiles(pngNamed('retry-falha.png'))
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]', {
          hasText: 'Erro ao fazer upload',
        }),
      )
      .toBeVisible({ timeout: 60_000 })
    expect
      .soft(failures, 'no maximo 3 tentativas por parte')
      .toBeLessThanOrEqual(3)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

test('ROW-05g upload screen reader texts in PT-BR', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  try {
    await openNewRow(page, t.slug)
    await fileInput(page, 'Anexos').setInputFiles(pngNamed('leitor.png'))
    await expect(
      fieldGroup(page, 'Anexos').getByText('leitor.png'),
    ).toBeVisible({ timeout: 30_000 })
    const html = await fieldGroup(page, 'Anexos').innerHTML()
    expect
      .soft(html, 'textos sr em ingles (file-upload.tsx:1012-1018)')
      .not.toMatch(/Ready to upload|Uploading: \d+% complete|Upload complete/)
    await expect
      .soft(
        fieldGroup(page, 'Anexos').getByRole('button', { name: 'File upload' }),
        'botao com nome em ingles "File upload"',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-05h file picker reachable by Tab ("Anexar arquivo")', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await uploadTable(api)
  try {
    await openNewRow(page, t.slug)
    await textbox(page, 'Nome (obrigatório)').focus()
    expect
      .soft(await tabToFileChooser(page), 'Tab chega em "escolha o arquivo"')
      .toBe(true)
    const chooser = page.waitForEvent('filechooser', { timeout: 5_000 })
    await page.keyboard.press('Enter')
    expect(await chooser, 'Enter abre o seletor de arquivos').toBeTruthy()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-CELL-009
test('ROW-05 file cell in the gallery: thumbnail and "Copiar link" context menu', async ({
  page,
  context,
  errors,
}) => {
  allowRowNoise(errors)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openTable(page, 'e2e-galeria')
  const cell = page.getByTestId('file-cell').first()
  await expect(cell).toBeVisible({ timeout: 30_000 })
  const img = cell.locator('img').first()
  await expect.soft(img).toHaveAttribute('alt', /\.(png|webp|jpe?g)$/i)
  await cell.locator('[title^="Abrir "]').first().click({ button: 'right' })
  await expect(
    page.getByRole('menuitem', { name: 'Copiar link' }),
  ).toBeVisible()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Abrir em nova aba' }))
    .toBeVisible()
  await expect
    .soft(page.getByRole('menuitem', { name: 'Salvar arquivo' }))
    .toBeVisible()
  await page.getByRole('menuitem', { name: 'Copiar link' }).click()
  await expect
    .soft(page.locator('[data-sonner-toast]', { hasText: 'Link copiado' }))
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})
