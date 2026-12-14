import { existsSync, statSync } from 'node:fs'

import { statePath } from './support/actors'
import { PNG_1PX, createRow, master, uploadFile } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  countRequests,
  input,
  openEdit,
  toast,
  waitApi,
  zone,
} from './support/base-ui'
import { alnum } from './support/env'
import {
  NINE_MB,
  UPLOAD_PART,
  files,
  pngNamed,
  sizedFile,
} from './support/files'
import { asText, typed } from './support/narrow'
import { allowEditorNoise, drop } from './support/rich-editor'
import { uploadTable } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * CMP-25..29 — file upload (`components/common/file-upload/**`, `lib/multipart-upload.ts`,
 * `hooks/use-multipart-upload.ts`) on the record FILE field, on the logos (staticName, without saving)
 * and the attachment context menu on the list cell. Disposable table. Map: section 11 (F-UPL).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-UPL-001 F-UPL-002 F-UPL-003 F-UPL-005 F-UPL-006 F-UPL-007 F-UPL-015 F-UPL-016 F-UPL-017 F-UPL-018
// covers: F-UPL-019 F-UPL-020 F-UPL-021 F-UPL-024 F-UPL-027 F-UPL-029 F-UPL-028 F-UPL-033 F-UPL-030
test('CMP-25 FILE field upload: zone, trigger, hint, hidden input, list with status, thumbnail, progress, parts, completion, remove and reopen', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const t = await uploadTable(api, 'Upl')
  try {
    const id = (await createRow(api, t.slug, { nome: alnum('Upl') }))._id
    await openEdit(page, t.slug, id)
    const z = zone(page, 'Anexos')
    await expect(z).toBeVisible()
    await expect
      .soft(
        page.getByTestId('create-row-fields').getByTestId('file-upload'),
        'file-upload sobrescrito por file-upload-with-storage',
      )
      .toHaveCount(0)
    const dz = z.locator('[data-slot="file-upload-dropzone"]')
    await expect.soft(dz).toHaveAttribute('role', 'region')
    await expect.soft(dz).toHaveAttribute('tabindex', '0')
    const trig = z.locator('button[data-slot="file-upload-trigger"]')
    // Only the compact trigger is icon-only and carries the aria-label; here the text is the name
    // (file-upload-with-storage.tsx: a fixed aria-label hid the field label).
    await expect.soft(trig).not.toHaveAttribute('aria-label')
    await expect.soft(trig).toHaveText('escolha o arquivo')
    await expect
      .soft(dz, 'texto visivel "{placeholder} escolha o arquivo"')
      .toContainText(/Arraste e solte ou escolha o arquivo\s*escolha o arquivo/)
    await expect.soft(z.getByText(/^Tamanho máximo: \d+MB$/)).toBeVisible()
    const inp = input(page, 'Anexos')
    await expect.soft(inp).toHaveAttribute('type', 'file')
    await expect.soft(inp).toHaveAttribute('multiple', '')
    await expect
      .soft(input(page, 'Arquivo'))
      .not.toHaveAttribute('multiple', '')
    expect
      .soft(
        await inp.evaluate(
          (el: HTMLInputElement) =>
            el.labels?.[0]?.textContent ?? el.getAttribute('aria-labelledby'),
        ),
        'rotulo sr-only em ingles',
      )
      .toBeTruthy()

    // Held upload: list, sr-only status, thumbnail, metadata, progress, Salvar disabled, resume key.
    let hold = true
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      async (route) => {
        while (hold) await new Promise((r) => setTimeout(r, 200))
        await route.fallback()
      },
    )
    const post = waitApi(page, 'POST', /\/files$/)
    await inp.setInputFiles(files.png())
    const postReq = typed<Record<string, unknown>>(
      (await post).request().postDataJSON(),
    )
    expect.soft(postReq).toMatchObject({
      fileName: 'pequeno.png',
      mimeType: 'image/png',
      size: PNG_1PX.length,
    })
    const list = z.locator('[data-slot="file-upload-list"]')
    await expect(list).toHaveAttribute('role', 'list')
    const item = list.locator('[data-slot="file-upload-item"]').first()
    await expect.soft(item).toHaveAttribute('role', 'listitem')
    await expect.soft(item).toHaveAttribute('aria-posinset', '1')
    await expect
      .soft(
        item
          .locator('.sr-only')
          .filter({ hasText: /Enviando: \d+%|Pronto para enviar/ })
          .first(),
      )
      .toHaveCount(1)
    await expect
      .soft(
        item.locator(
          '[data-slot="file-upload-preview"] img[alt="pequeno.png"]',
        ),
      )
      .toBeVisible()
    await expect.soft(item.getByText(`${PNG_1PX.length} B`)).toBeVisible()
    await expect
      .soft(
        item.locator('[role="progressbar"][data-slot="file-upload-progress"]'),
      )
      .toHaveAttribute('aria-valuetext', /\d+%/)
    await expect
      .soft(
        page.getByRole('button', { name: 'Salvar', exact: true }),
        'Salvar desabilitado durante o envio',
      )
      .toBeDisabled()
    const keys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) =>
        k.startsWith('lowcodejs:upload-resume:v1:'),
      ),
    )
    expect
      .soft(
        keys.some((k) => k.includes('pequeno.png')),
        'chave de retomada gravada no POST /files',
      )
      .toBe(true)
    const complete = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/)
    hold = false
    const done = await complete
    expect
      .soft(
        typed<{ parts: Array<{ partNumber: number; eTag: string }> }>(
          done.request().postDataJSON(),
        ).parts[0],
      )
      .toMatchObject({ partNumber: 1 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // Completed: link with title, size (1px PNG: in bytes), no bar; key cleared.
    const link = item.getByRole('link', { name: 'pequeno.png' })
    await expect(link).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(link)
      .toHaveAttribute(
        'title',
        'Abrir pequeno.png em nova aba (botão direito para salvar)',
      )
    await expect.soft(link).toHaveAttribute('target', '_blank')
    await expect.soft(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect.soft(item.getByText(/^\d+ bytes$/)).toBeVisible()
    await expect.soft(item.locator('[role="progressbar"]')).toHaveCount(0)
    expect
      .soft(
        await page.evaluate(
          () =>
            Object.keys(localStorage).filter(
              (k) =>
                k.startsWith('lowcodejs:upload-resume:v1:') &&
                k.includes('pequeno.png'),
            ).length,
        ),
        'chave apagada na conclusao',
      )
      .toBe(0)
    await expect
      .soft(page.getByRole('button', { name: 'Salvar', exact: true }))
      .toBeEnabled()
    // Removing a new file: DELETE /storage/:id. The X carries "Remover <name>" since #59
    // (file-upload-item.tsx, FileUploadItemDelete), so it has an accessible name.
    await expect
      .soft(item.locator('button[data-slot="file-upload-item-delete"]'))
      .toHaveAttribute('aria-label', /^Remover .+/)
    const del = waitApi(page, 'DELETE', /\/storage\/[^/]+$/)
    await item.locator('button[data-slot="file-upload-item-delete"]').click()
    expect.soft((await del).ok()).toBe(true)
    await expect
      .soft(list.locator('[data-slot="file-upload-item"]'))
      .toHaveCount(0)
    // Uploads again and saves.
    await input(page, 'Arquivo').setInputFiles(pngNamed('salvo.png'))
    await expect(
      zone(page, 'Arquivo').getByRole('link', { name: 'salvo.png' }),
    ).toBeVisible({ timeout: 30_000 })
    const put = waitApi(page, 'PUT', new RegExp(`/rows/${id}$`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect.soft((await put).ok()).toBe(true)
    // Reopen: saved file as a link, no progress; removing only unlinks (no request).
    await openEdit(page, t.slug, id)
    const saved = zone(page, 'Arquivo').getByRole('link', { name: 'salvo.png' })
    await expect.soft(saved).toBeVisible({ timeout: 60_000 })
    await expect
      .soft(zone(page, 'Arquivo').locator('[role="progressbar"]'))
      .toHaveCount(0)
    const dels = countRequests(page, 'DELETE', /\/(storage|files)\//)
    await zone(page, 'Arquivo')
      .locator('button[data-slot="file-upload-item-delete"]')
      .first()
      .click()
    // Anchor: the item leaves the zone; a DELETE would have left on the click.
    await expect.soft(saved).toHaveCount(0)
    expect.soft(dels(), 'arquivo ja salvo so desvincula').toBe(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-UPL-002 F-UPL-008 F-UPL-009 F-UPL-010 F-UPL-011 F-UPL-012 F-UPL-013 F-UPL-014
test('CMP-25a rejections with toast (long name truncated), invalid border for 2 s, drag and drop, paste and Enter on the zone', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  errors.allow({ kind: 'toast-error' })
  const api = await master()
  const t = await uploadTable(api, 'Upl')
  try {
    const id = (await createRow(api, t.slug, { nome: alnum('Rej') }))._id
    await openEdit(page, t.slug, id)
    const z = zone(page, 'Anexos')
    const dz = z.locator('[data-slot="file-upload-dropzone"]')
    // Enter/Space with focus opens the picker.
    await dz.focus()
    const chooser = page
      .waitForEvent('filechooser', { timeout: 5_000 })
      .catch(() => null)
    await page.keyboard.press('Enter')
    expect
      .soft(await chooser, 'Enter na zona abre o seletor de arquivos')
      .not.toBeNull()
    // Not accepted type with a long name: description truncated at 20 + "...".
    await input(page, 'Anexos').setInputFiles({
      name: 'relatorio-trimestral-completo.exe',
      mimeType: 'application/x-msdownload',
      buffer: Buffer.from('MZ'),
    })
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Tipo de arquivo não aceito',
          })
          .filter({ hasText: '"relatorio-trimestral..." foi rejeitado' })
          .first(),
      )
      .toBeVisible()
    await expect.soft(dz).toHaveAttribute('data-invalid', /.*/)
    await expect
      .soft(dz, 'data-invalid some depois de 2 s')
      .not.toHaveAttribute('data-invalid', /.*/, { timeout: 5_000 })
    // Drag and drop (dragenter -> data-dragging; drop copies to the input).
    const dt = await page.evaluateHandle((b64) => {
      const d = new DataTransfer()
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      d.items.add(new File([bytes], 'solto.png', { type: 'image/png' }))
      return d
    }, PNG_1PX.toString('base64'))
    await dz.dispatchEvent('dragenter', { dataTransfer: dt })
    await dz.dispatchEvent('dragover', { dataTransfer: dt })
    await expect.soft(dz).toHaveAttribute('data-dragging', /.*/)
    await dz.dispatchEvent('drop', { dataTransfer: dt })
    await expect
      .soft(z.getByRole('link', { name: 'solto.png' }), 'soltar arquivo envia')
      .toBeVisible({ timeout: 30_000 })
    // Duplicate.
    await input(page, 'Anexos').setInputFiles(pngNamed('solto.png'))
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Arquivo com esse nome já foi adicionado',
          })
          .first(),
      )
      .toBeVisible()
    // Excess (single field = 1).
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
    await zone(page, 'Arquivo')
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
    // Too large.
    await input(page, 'Anexos').setInputFiles(files.big())
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Arquivo grande demais',
          })
          .first(),
      )
      .toBeVisible()
    // Paste a file with the zone focused.
    await dz.focus()
    await dz.evaluate((el, b64) => {
      const d = new DataTransfer()
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      d.items.add(new File([bytes], 'colado.png', { type: 'image/png' }))
      el.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: d,
          bubbles: true,
          cancelable: true,
        }),
      )
    }, PNG_1PX.toString('base64'))
    await expect
      .soft(
        z.getByRole('link', { name: 'colado.png' }),
        'Ctrl+V de arquivo na zona envia',
      )
      .toBeVisible({ timeout: 30_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-UPL-021 F-UPL-022 F-UPL-023 F-UPL-026
test('CMP-26 multipart upload failures: 5xx retries the part, 4xx fails right away, unexposed ETag and POST error become toasts', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'http', status: 403 })
  errors.allow({ kind: 'http', status: 413 })
  // The part forced without ETag (route.fulfill below) makes the browser log this warning.
  errors.allow({ kind: 'console', text: /Refused to get unsafe header "ETag"/ })
  const api = await master()
  const t = await uploadTable(api, 'Upl')
  try {
    const id = (await createRow(api, t.slug, { nome: alnum('Falha') }))._id
    await openEdit(page, t.slug, id)
    // 5xx on the 1st attempt: retries and completes.
    let calls = 0
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      async (route) => {
        calls += 1
        if (calls === 1) return route.fulfill({ status: 500, body: 'erro' })
        return route.fallback()
      },
    )
    await input(page, 'Anexos').setInputFiles(pngNamed('retry.png'))
    await expect
      .soft(
        zone(page, 'Anexos').getByRole('link', { name: 'retry.png' }),
        '5xx na parte e repetido',
      )
      .toBeVisible({ timeout: 30_000 })
    expect.soft(calls, 'nova tentativa da parte').toBeGreaterThanOrEqual(2)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // 4xx: fails right away, no retry.
    calls = 0
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      async (route) => {
        calls += 1
        await route.fulfill({ status: 403, body: 'proibido' })
      },
    )
    await input(page, 'Anexos').setInputFiles(pngNamed('proibido.png'))
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Erro ao fazer upload',
          })
          .filter({ hasText: 'Falha ao enviar a parte (HTTP 403)' })
          .first(),
      )
      .toBeVisible({ timeout: 20_000 })
    expect.soft(calls, '4xx nao repete').toBe(1)
    await expect
      .soft(
        zone(page, 'Anexos')
          .locator('[data-slot="file-upload-item"]')
          .filter({ hasText: 'proibido.png' })
          .locator('.text-destructive'),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // ETag not exposed.
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      (route) =>
        route.fulfill({
          status: 200,
          body: '{}',
          headers: { 'content-type': 'application/json' },
        }),
    )
    await input(page, 'Anexos').setInputFiles(pngNamed('semetag.png'))
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'O armazenamento não expôs o ETag da parte.',
          })
          .first(),
      )
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // Error on POST /files (e.g. a server 413): description = server message.
    await page.route(/:3000\/files$/, (route) => {
      if (route.request().method() === 'POST')
        return route.fulfill({
          status: 413,
          json: {
            message: 'Arquivo excede o limite do servidor',
            status: 413,
            code: 'FILE_TOO_LARGE',
          },
        })
      return route.fallback()
    })
    await input(page, 'Anexos').setInputFiles(pngNamed('grande-servidor.png'))
    await expect
      .soft(
        page
          .locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Erro ao fazer upload',
          })
          .filter({
            hasText: /Arquivo excede o limite do servidor|Houve um problema/,
          })
          .first(),
      )
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-UPL-025 F-UPL-031 F-UPL-032
test('CMP-27 cancel upload (X), leave the screen during the upload and resume the same file after reloading', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'requestfailed' })
  // 403 forced by the part 2 route.fulfill (resume).
  errors.allow({
    kind: 'http',
    status: 403,
    url: /\/storage\/uploads\/[^/]+\/parts\/2(\?|$)/,
  })
  const api = await master()
  const t = await uploadTable(api, 'Upl')
  const big = sizedFile('retomar.bin', NINE_MB)
  expect(existsSync(big) && statSync(big).size).toBe(NINE_MB)
  try {
    const id = (await createRow(api, t.slug, { nome: alnum('Ret') }))._id
    await openEdit(page, t.slug, id)
    // Cancel in progress: DELETE /files/:id, no toast, key cleared.
    await page.route(
      (u) => UPLOAD_PART.test(u.pathname),
      () => new Promise(() => undefined),
    )
    await input(page, 'Anexos').setInputFiles(sizedFile('cancelar.bin', 2048))
    const it = zone(page, 'Anexos')
      .locator('[data-slot="file-upload-item"]')
      .first()
    await expect(it).toBeVisible()
    const del = waitApi(page, 'DELETE', /\/files\/[^/]+$/)
    await it.locator('button[data-slot="file-upload-item-delete"]').click()
    expect
      .soft(
        (await del.catch(() => null))?.request().method(),
        'cancelar manda DELETE /files/:id',
      )
      .toBe('DELETE')
    await expect
      .soft(toast(page, 'error', 'Erro ao fazer upload'))
      .toHaveCount(0)
    // Leaving the screen during the upload: unmount aborts and clears.
    await input(page, 'Anexos').setInputFiles(sizedFile('sair.bin', 4096))
    await expect(
      zone(page, 'Anexos').locator('[data-slot="file-upload-item"]').first(),
    ).toBeVisible()
    const del2 = page
      .waitForRequest(
        (r) =>
          r.method() === 'DELETE' &&
          /\/files\/[^/]+$/.test(new URL(r.url()).pathname),
        { timeout: 15_000 },
      )
      .catch(() => null)
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    // The form is dirty (a file was chosen): leaving asks first. The record form has its
    // own dialog (row-auto-save-form.tsx), not the FormShell guard.
    await page
      .getByRole('alertdialog', { name: 'Descartar as alterações?' })
      .getByRole('button', { name: 'Descartar alterações' })
      .click()
    expect
      .soft(await del2, 'sair da tela durante o envio manda DELETE /files/:id')
      .not.toBeNull()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Resume: the 1st part goes up, the 2nd fails (4xx); reloading and reattaching the same file uses GET /files/:id/parts.
    await openEdit(page, t.slug, id)
    await page.route(
      (u) => /\/parts\/2$/.test(u.pathname),
      (route) => route.fulfill({ status: 403, body: 'x' }),
    )
    const post = waitApi(page, 'POST', /\/files$/)
    await input(page, 'Anexos').setInputFiles(big)
    await post
    await expect
      .soft(toast(page, 'error', 'Erro ao fazer upload').first())
      .toBeVisible({ timeout: 60_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    const key = await page.evaluate(() =>
      Object.keys(localStorage).find((k) =>
        k.startsWith('lowcodejs:upload-resume:v1:retomar.bin'),
      ),
    )
    expect.soft(key, 'chave de retomada fica depois da falha').toBeTruthy()
    await page.reload()
    await waitHydrated(page)
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 30_000,
    })
    let posts = 0
    page.on('request', (r) => {
      if (r.method() === 'POST' && /:3000\/files$/.test(r.url())) posts += 1
    })
    const resume = page
      .waitForRequest(
        (r) =>
          r.method() === 'GET' &&
          /\/files\/[^/]+\/parts$/.test(new URL(r.url()).pathname),
        { timeout: 30_000 },
      )
      .catch(() => null)
    await input(page, 'Anexos').setInputFiles(big)
    expect
      .soft(await resume, 'reanexar o mesmo arquivo pede GET /files/:id/parts')
      .not.toBeNull()
    await expect
      .soft(zone(page, 'Anexos').getByRole('link', { name: 'retomar.bin' }))
      .toBeVisible({ timeout: 90_000 })
    expect.soft(posts, 'retomada sem novo POST /files').toBe(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-UPL-034 F-UPL-004 F-UPL-001
test('CMP-28 staticName on the logos (POST /files held, nothing saved) and compact mode in the forum composer', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'http', status: 500, url: /\/files$/ })
  const bodies: Array<Record<string, unknown>> = []
  await page.route(/:3000\/files$/, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    bodies.push(typed<Record<string, unknown>>(route.request().postDataJSON()))
    await route.fulfill({
      status: 500,
      json: {
        message: 'Erro forçado pelo teste',
        status: 500,
        code: 'E2E_FORCED',
      },
    })
  })
  await page.goto('/settings')
  await waitHydrated(page)
  // /settings opens in read mode; the logo uploads only exist in the card's "Editar".
  await page.getByTestId('settings-logos-edit-btn').click()
  const up = page.getByTestId('file-upload-with-storage').first()
  await expect(up).toBeVisible({ timeout: 30_000 })
  await up
    .getByTestId('file-upload-input')
    .setInputFiles(pngNamed('logo-e2e.png'))
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBeGreaterThan(0)
  expect
    .soft(
      asText(bodies[0]?.staticName ?? ''),
      'logo manda staticName no POST /files',
    )
    .toMatch(/^logo-(small|large)(-dark)?$|^login-background$/)
  await expect
    .soft(toast(page, 'error', 'Erro ao fazer upload').first())
    .toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // Compact: forum (clip, no hint).
  await page.goto('/tables/e2e-forum')
  await waitHydrated(page)
  const composer = page.getByTestId('forum-composer')
  await expect(composer).toBeVisible({ timeout: 30_000 })
  const cz = composer.getByTestId('file-upload-with-storage')
  await expect
    .soft(cz.getByRole('button', { name: 'Anexar arquivo' }))
    .toBeVisible()
  await expect
    .soft(cz.getByText('Arraste e solte ou escolha o arquivo'))
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-UPL-035 F-UPL-036 F-UPL-037 F-UPL-038
test('CMP-29 attachment context menu on the list: open in a new tab, save file, copy link', async ({
  page,
  context,
  errors,
}) => {
  test.setTimeout(120_000)
  const api = await master()
  const t = await uploadTable(api, 'Upl')
  try {
    const fid = await uploadFile(api, {
      name: 'contexto.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    })
    await createRow(api, t.slug, { nome: alnum('Ctx'), arquivo: [fid] })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    const cell = page
      .getByTestId('table-list-view')
      .getByTestId('file-cell')
      .first()
    await expect(cell).toBeVisible({ timeout: 30_000 })
    const target = cell
      .getByRole('link')
      .first()
      .or(cell.locator('a, button').first())
    await target.click({ button: 'right' })
    const open = page.getByRole('menuitem', { name: 'Abrir em nova aba' })
    await expect(open).toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Salvar arquivo' }))
      .toBeVisible()
    await expect
      .soft(open.locator('a').or(open))
      .toHaveAttribute('target', '_blank')
    await page.getByRole('menuitem', { name: 'Copiar link' }).click()
    await expect.soft(toast(page, 'info', 'Link copiado').first()).toBeVisible()
    const clip = await page
      .evaluate(() => navigator.clipboard.readText())
      .catch(() => '')
    expect
      .soft(clip, 'area de transferencia com a URL do arquivo')
      .toMatch(/^https?:\/\//)
    await target.click({ button: 'right' })
    const dl = page
      .waitForRequest((r) => /\/files\/[^/]+\/download/.test(r.url()), {
        timeout: 15_000,
      })
      .catch(() => null)
    await page.getByRole('menuitem', { name: 'Salvar arquivo' }).click()
    const req = await dl
    expect
      .soft(req?.url() ?? '', 'Salvar arquivo pede download=true')
      .toContain('download=true')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
