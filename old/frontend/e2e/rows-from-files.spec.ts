import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { statePath } from './support/actors'
import { listRows, master } from './support/api'
import {
  countRequests,
  escapeIfOpen,
  exerciseDialogClose,
  waitApi,
} from './support/base-ui'
import { FILES_DIR, pngNamed, sizedFile, zipOfPngs } from './support/files'
import { typed } from './support/narrow'
import {
  allowRowNoise,
  batchTable,
  dialogOf,
  drop,
  listRow,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-11 (docs/USER-FLOWS.md 2.14) — create records from files
 * (`TC/table-view.tsx:260-388,517-548`, `TC/file-batch/*`). Disposable table with
 * `nome` (title) and `Anexo` (FILE).
 */
test.use({ storageState: statePath('master') })

// covers: F-FB-001 F-FB-002 F-FB-005 F-FB-006 F-FB-007 F-FB-008 F-FB-011 F-FB-012 F-FB-013 F-FB-014 F-FB-016 F-FB-017
test('ROW-11 form routes/_private/tables/$slug/-components/file-batch/file-batch-content.tsx: 3 PNG, remove 1, create 2 records', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await batchTable(api)
  try {
    await openTable(page, t.slug)
    const trigger = page.getByTestId('file-batch-trigger')
    await expect(trigger).toBeVisible()
    await trigger.hover()
    await expect
      .soft(
        page.getByText(
          'Um registro por arquivo. Também dá para arrastar arquivos, uma pasta ou um .zip sobre a listagem.',
        ),
      )
      .toBeVisible()
    const openBatch = async (): Promise<void> => {
      const chooser = page.waitForEvent('filechooser')
      await trigger.click()
      await (
        await chooser
      ).setFiles([
        pngNamed('Lote A.png'),
        pngNamed('Lote B.png'),
        pngNamed('Lote C.png'),
      ])
    }
    // 0.12: Cancel, Esc and outside click close; then reopens and confirms.
    await exerciseDialogClose(
      page,
      openBatch,
      'Criar registros a partir de arquivos',
    )
    await openBatch()
    const dlg = dialogOf(page)
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText(
        'Um registro por arquivo. O nome vai para o campo de título e o conteúdo para o campo de anexo.',
      )
    await a11y('row-file-batch')
    await expect
      .soft(dlg.getByRole('combobox').first(), 'Campo do título = nome')
      .toContainText('Nome')
    await expect
      .soft(dlg.getByRole('combobox').nth(1), 'Campo do anexo')
      .toContainText('Anexo')
    const titles = dlg.getByRole('textbox', { name: 'Título do registro' })
    await expect(titles).toHaveCount(3)
    await expect.soft(titles.first()).toHaveValue('Lote A')
    // Title validation (1..255): '' becomes null (convertEmptyStringsToNull) and hits required.
    await titles.nth(2).fill('')
    await titles.nth(2).blur()
    await expect.soft(dlg.getByText('Informe o título')).toBeVisible()
    await titles.nth(2).fill('LoteC')
    await titles.first().fill('LoteA')
    // Remove one from the batch.
    await dlg
      .getByRole('button', { name: 'Remover Lote B.png do lote' })
      .click()
    await expect(titles).toHaveCount(2)
    const create = dlg.getByRole('button', { name: 'Criar 2 registros' })
    await expect(create).toBeEnabled({ timeout: 30_000 })
    const commit = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows/imports/files/commit$`),
    )
    await create.click()
    const body = typed<{ entries: Array<{ title: string }> }>(
      (await commit).request().postDataJSON(),
    )
    expect
      .soft(body.entries.map((e) => e.title).sort())
      .toEqual(['LoteA', 'LoteC'])
    await expect.soft(dlg.getByText(/\d+ de 2 arquivos?/)).toBeVisible()
    await expect(
      dlg.getByText('Todos os registros foram criados.'),
    ).toBeVisible({ timeout: 60_000 })
    const tt = page.locator('[data-sonner-toast]', {
      hasText: 'Registros criados',
    })
    await expect.soft(tt).toContainText('2 de 2 arquivos viraram registro.')
    await dlg.getByRole('button', { name: 'Concluir' }).click()
    await expect
      .soft(listRow(page, 'LoteA'), 'lista atualiza sem F5')
      .toBeVisible()
    const rows = (await listRows(api, t.slug)).data
    const a = rows.find((r) => r.nome === 'LoteA')
    expect
      .soft([a?.anexo ?? []].flat()[0])
      .toMatchObject({ originalName: 'Lote A.png' })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-FB-010
test('ROW-11 .zip: reads the archive on the server and creates one record per entry', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await batchTable(api)
  try {
    await openTable(page, t.slug)
    const archive = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows/imports/files/archive$`),
    )
    await page
      .getByTestId('file-batch-input')
      .setInputFiles(zipOfPngs('lote-zip.zip', ['Zip1.png', 'Zip2.png']))
    const dlg = dialogOf(page)
    await expect(dlg).toBeVisible()
    expect.soft((await archive).ok()).toBe(true)
    const create = dlg.getByRole('button', { name: 'Criar 2 registros' })
    await expect(create).toBeEnabled({ timeout: 30_000 })
    await create.click()
    await expect(
      dlg.getByText('Todos os registros foram criados.'),
    ).toBeVisible({ timeout: 60_000 })
    await dlg.getByRole('button', { name: 'Concluir' }).click()
    await expect.soft(listRow(page, 'Zip1')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-FB-015
test('ROW-11 invalid .zip: "Não foi possível continuar"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await batchTable(api)
  errors.allow({ kind: 'http' })
  errors.allow({ kind: 'toast-error' })
  try {
    const bad = join(FILES_DIR, 'quebrado.zip')
    writeFileSync(bad, Buffer.from('isto nao e um zip'))
    await openTable(page, t.slug)
    await page.getByTestId('file-batch-input').setInputFiles(bad)
    const dlg = dialogOf(page)
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg.getByText('Não foi possível continuar'))
      .toBeVisible({ timeout: 30_000 })
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(dlg).toBeHidden()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-FB-009 F-FB-005
test('ROW-11 required fields the batch does not fill: warning and button blocked; cancel deletes the uploaded attachments', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  await openTable(page, 'e2e-todos-campos')
  // The upload only starts on "Criar" (`uploadRequested`): closing before it leaves nothing in
  // the storage, so there is nothing to discard either.
  const uploads = countRequests(page, 'POST', /\/files$/)
  const deletes = countRequests(page, 'DELETE', /\/storage\//)
  await page
    .getByTestId('file-batch-input')
    .setInputFiles(pngNamed('Obrigatorio.png'))
  const dlg = dialogOf(page)
  await expect(dlg).toBeVisible()
  await expect(dlg.getByText('Campos obrigatórios ficam vazios')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(dlg)
    .toContainText(
      'todos os registros vão falhar na validação. Torne-os opcionais antes de continuar.',
    )
  await expect
    .soft(dlg.getByRole('button', { name: /^Criar 1 registro$/ }))
    .toBeDisabled()
  await page.keyboard.press('Escape')
  await expect.soft(dlg, 'Esc fecha o dialog').toBeHidden()
  // Anchor: the dialog unmounted, which is when a discard would be sent.
  expect.soft(uploads(), 'nada sobe antes do "Criar"').toBe(0)
  expect.soft(deletes(), 'sem anexo enviado, nada a apagar').toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FB-003 F-FB-004
test('ROW-11a limits: too many files, too large, none usable; dragging shows the overlay', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await batchTable(api)
  errors.allow({ kind: 'toast-error' })
  try {
    await openTable(page, t.slug)
    const input = page.getByTestId('file-batch-input')
    await input.setInputFiles(
      Array.from({ length: 501 }, (_, i) => ({
        name: `f${i}.txt`,
        mimeType: 'text/plain',
        buffer: Buffer.from('x'),
      })),
    )
    const many = page.locator('[data-sonner-toast][data-type="error"]', {
      hasText: 'Arquivos demais',
    })
    await expect.soft(many).toBeVisible()
    await expect.soft(many).toContainText('O limite é 500 arquivos por vez.')
    await input.setInputFiles(sizedFile('enorme.bin', 101 * 1024 * 1024))
    const big = page.locator('[data-sonner-toast][data-type="error"]', {
      hasText: 'Arquivos grandes demais',
    })
    await expect.soft(big).toBeVisible()
    await expect.soft(big).toContainText('por vez.')
    // Dragging a file over the listing: overlay; dropping: opens the modal.
    const target = page.getByTestId('table-list-view')
    await target.evaluate((el) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'Arrastado.png', { type: 'image/png' }))
      el.dispatchEvent(
        new DragEvent('dragenter', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        }),
      )
      el.dispatchEvent(
        new DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        }),
      )
    })
    await expect
      .soft(page.getByText('Solte para criar registros'))
      .toBeVisible()
    await expect
      .soft(
        page.getByText(
          'Um registro por arquivo. Pasta e .zip também funcionam.',
        ),
      )
      .toBeVisible()
    await target.evaluate((el) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'Arrastado.png', { type: 'image/png' }))
      el.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        }),
      )
    })
    const dlg = dialogOf(page)
    await expect
      .soft(dlg, 'soltar o arquivo abre o modal')
      .toBeVisible({ timeout: 10_000 })
    await escapeIfOpen(page, dlg)
    // Dropping only a hidden file: no usable file.
    await target.evaluate((el) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], '.oculto', { type: 'text/plain' }))
      el.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        }),
      )
    })
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Nenhum arquivo aproveitável',
        }),
        'soltar so arquivo oculto',
      )
      .toBeVisible({ timeout: 5_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
