import { statePath } from './support/actors'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickIfVisible,
  clientNav,
  exerciseDialogClose,
  expectToast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import {
  RESULT,
  allowDupKeyWarning,
  expectSimulatedFields,
  extension,
  failThenSimulate,
  openTool,
  snapshotConfig,
  snapshotExtension,
  withExtension,
} from './support/extensions'
import { typed } from './support/narrow'
import { allowRowNoise, drop, openNewRow, scratch } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-07 (docs/USER-FLOWS.md 2.17) — `/tools/core/doc-transcription`
 * (`extensions/core/tools/doc-transcription/*`) and the `table.row.create` slot button.
 * The config is global: it is read before and rewritten in the `finally`. The external transcription API does not
 * exist in the environment: the URL points to a closed port (real "could not
 * connect" error) and the happy path uses the response simulated in the browser — or the real API, if
 * `E2E_DOC_TRANSCRIPTION_URL`/`E2E_DOC_TRANSCRIPTION_KEY` are given.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ page }) => trackCoverageGaps(page))

const UNREACHABLE =
  process.env.E2E_DOC_TRANSCRIPTION_URL ??
  'http://127.0.0.1:9/api/v1/internal/transcribe'
const PDF = {
  name: 'doc.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'),
}

// covers: F-TOOL-063 F-TOOL-064 F-TOOL-065 F-TOOL-066 F-TOOL-067 F-TOOL-068 F-TOOL-069 F-TOOL-070
// covers: F-TOOL-071 F-TOOL-072 F-TOOL-073 F-TOOL-074 F-TOOL-075 F-TOOL-076 F-TOOL-077 F-TOOL-078
test('TOOL-07 configure connection, model and types; transcribe (real connection error + simulated result)', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  errors.allow({ kind: 'http', url: /\/tools\/doc-transcription\/transcribe$/ })
  errors.allow({
    kind: 'toast-error',
    text: /Erro ao transcrever documento|Não foi possível conectar|A API de transcrição/,
  })
  const api = await master()
  const restore = await withExtension(api, 'doc-transcription')
  const restoreConfig = await snapshotConfig(api)
  // Removing the address with a saved key requires resending the key (update-config.use-case.ts:
  // SECRET_REQUIRED_ON_ENDPOINT_CHANGE, 422); the setup fails loudly if it does not save.
  // `model: null`: a model left by another run (the restore may be rejected) removed
  // "Padrão do servidor" from the start.
  await ok(
    await api.patch('/tools/doc-transcription/config', {
      data: {
        apiUrl: null,
        apiKey: process.env.E2E_DOC_TRANSCRIPTION_KEY ?? 'e2e-chave-falsa',
        model: null,
        documentTypes: [],
      },
    }),
  )
  try {
    await openTool(page, 'Transcrição de Documentos', 'tool-doc-transcription')
    const tool = page.getByTestId('tool-doc-transcription')
    await expect
      .soft(tool.getByRole('tab', { name: 'Transcrição' }))
      .toHaveAttribute('aria-selected', 'true')
    await expect.soft(tool.getByText('Configuração incompleta')).toBeVisible()
    await expect
      .soft(tool.getByText('Configure a URL da API na aba Configurações.'))
      .toBeVisible()
    await a11y('tool-doc-transcription')

    await tool.getByRole('tab', { name: 'Configurações' }).click()
    await expect.soft(tool.getByText('Conexão com a API')).toBeVisible()
    await expect
      .soft(
        tool.getByText(
          'Endpoint e chave de autenticação da API de transcrição.',
        ),
      )
      .toBeVisible()
    const url = tool.locator('#doc-transcription-api-url')
    await expect
      .soft(url)
      .toHaveAttribute(
        'placeholder',
        'https://api.exemplo.com/api/v1/internal/transcribe',
      )
    await url.fill(UNREACHABLE)
    const key = tool.locator('#doc-transcription-api-key')
    // The setup saves a key (removing the address requires resending it): the field opens empty,
    // with the saved key notice, not with the new key placeholder.
    await expect
      .soft(key)
      .toHaveAttribute(
        'placeholder',
        'Chave salva. Deixe em branco para mantê-la',
      )
    await key.fill(process.env.E2E_DOC_TRANSCRIPTION_KEY ?? 'e2e-chave-falsa')

    // Model dialog: Esc, outside click and select.
    const model = tool.locator('#doc-transcription-model')
    await expect.soft(model).toContainText('Padrão do servidor')
    const dlg = page.getByRole('dialog', { name: 'Selecionar modelo OpenAI' })
    await model.click()
    await expect(dlg).toBeVisible()
    await expect.soft(dlg).toContainText('Usa OPENAI_MODEL configurado na API')
    for (const g of ['GPT-5', 'GPT-4.1', 'GPT-4o', 'Reasoning'])
      await expect.soft(dlg.getByText(g, { exact: true }).first()).toBeVisible()
    await expect.soft(dlg.getByText('/ 1M tokens').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await exerciseDialogClose(
      page,
      () => model.click(),
      'Selecionar modelo OpenAI',
      { cancel: /^Fechar$/ },
    )
    await model.click()
    await dlg
      .getByRole('button', { name: /GPT-4o/ })
      .first()
      .click()
    await expect.soft(dlg).toBeHidden()
    await expect.soft(model).toContainText(/GPT-4o/)

    let res = waitApi(page, 'PATCH', /\/tools\/doc-transcription\/config$/)
    await tool
      .getByRole('button', { name: 'Salvar', exact: true })
      .first()
      .click()
    const saved = await res
    expect(saved.status()).toBeLessThan(300)
    expect
      .soft(saved.request().postDataJSON())
      .toMatchObject({ apiUrl: UNREACHABLE })
    await expectToast(page, 'success', 'Configuração salva')
    await expect.soft(key, 'a chave nao volta do servidor').toHaveValue('')
    await expect
      .soft(key)
      .toHaveAttribute(
        'placeholder',
        'Chave salva. Deixe em branco para mantê-la',
      )

    // Document types: empty, new type with validation, edit, delete without confirmation.
    await expect.soft(tool.getByText('Nenhum tipo configurado')).toBeVisible()
    const tdlg = page.getByRole('dialog', { name: 'Novo tipo de documento' })
    await tool.getByRole('button', { name: 'Novo tipo' }).click()
    await expect(tdlg).toBeVisible()
    await expect.soft(tdlg.getByText('Nome obrigatório')).toBeVisible()
    await expect
      .soft(tdlg.getByText('Adicione ao menos um campo de resposta'))
      .toBeVisible()
    await tdlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(
      page,
      () => tool.getByRole('button', { name: 'Novo tipo' }).click(),
      'Novo tipo de documento',
    )
    await tool.getByRole('button', { name: 'Novo tipo' }).click()
    await tdlg.getByLabel('Nome').fill('CNH E2E')
    await tdlg.getByLabel(/Descrição/).fill('Carteira de motorista')
    const save = tdlg.getByRole('button', { name: 'Salvar' })
    await expect.soft(save, 'sem campo nao salva').toBeDisabled()
    await tdlg.getByRole('button', { name: 'Adicionar campo' }).click()
    await expect.soft(tdlg.getByText('Obrigatório').first()).toBeVisible()
    await tdlg.getByPlaceholder('chave_api').fill('-ruim')
    await expect.soft(tdlg.getByText('Slug inválido')).toBeVisible()
    await tdlg.getByPlaceholder('chave_api').fill('Nome Completo')
    await expect
      .soft(tdlg.getByPlaceholder('chave_api'), 'minusculas e espaco vira _')
      .toHaveValue('nome_completo')
    await tdlg.getByPlaceholder('Rótulo').fill('Nome completo')
    await tdlg.getByRole('button', { name: 'Adicionar campo' }).click()
    await tdlg.getByPlaceholder('chave_api').nth(1).fill('ativo')
    await tdlg.getByPlaceholder('Rótulo').nth(1).fill('Ativo')
    await tdlg.getByRole('combobox').nth(1).click()
    await page.getByRole('option', { name: 'Booleano' }).click()
    await tdlg.getByRole('button', { name: 'Adicionar campo' }).click()
    await tdlg.getByRole('button', { name: 'Remover campo' }).nth(2).click()
    res = waitApi(page, 'PATCH', /\/tools\/doc-transcription\/config$/)
    await save.click()
    const typeSaved = await res
    expect
      .soft(
        typed<{ documentTypes: Array<unknown> }>(
          typeSaved.request().postDataJSON(),
        ).documentTypes,
      )
      .toHaveLength(1)
    await expectToast(page, 'success', 'Tipo de documento salvo')
    await expect.soft(tdlg, 'dialog fecha depois de salvar o tipo').toBeHidden()
    await clickIfVisible(tdlg.getByRole('button', { name: 'Cancelar' }))
    await expect.soft(tool.getByText('2 campos')).toBeVisible()

    const openEditType = (): Promise<void> =>
      tool.getByRole('button', { name: 'Editar tipo de documento' }).click()
    await exerciseDialogClose(page, openEditType, 'Editar tipo de documento')
    await openEditType()
    const edlg = page.getByRole('dialog', { name: 'Editar tipo de documento' })
    await expect(edlg).toBeVisible()
    await expect.soft(edlg.getByLabel('Nome')).toHaveValue('CNH E2E')
    // Confirming the edit: renames and saves (PATCH), the list shows the new name.
    await edlg.getByLabel(/Descrição/).fill('Carteira de motorista (editada)')
    res = waitApi(page, 'PATCH', /\/tools\/doc-transcription\/config$/)
    await edlg.getByRole('button', { name: 'Salvar' }).click()
    expect.soft((await res).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tipo de documento salvo')
    await expect.soft(edlg, 'dialog fecha depois de salvar').toBeHidden()
    await clickIfVisible(edlg.getByRole('button', { name: 'Cancelar' }))

    // Transcribe: real error (closed port) and simulated result.
    await tool.getByRole('tab', { name: 'Transcrição' }).click()
    await expect.soft(tool.getByText('Enviar documento')).toBeVisible()
    const send = tool.getByRole('button', { name: 'Transcrever', exact: true })
    await expect.soft(send, 'sem tipo/arquivo nao transcreve').toBeDisabled()
    await tool.locator('#dt-transcription-document-type').click()
    await page.getByRole('option', { name: 'CNH E2E' }).click()
    await tool.locator('#doc-upload').setInputFiles(PDF)
    await expect.soft(tool.getByText('doc.pdf')).toBeVisible()
    await tool.getByRole('button', { name: 'Remover arquivo' }).click()
    await expect
      .soft(tool.getByText('Clique para selecionar (PDF, JPG, PNG, WEBP)'))
      .toBeVisible()
    await tool.locator('#doc-upload').setInputFiles(PDF)
    res = waitApi(
      page,
      'POST',
      /\/tools\/doc-transcription\/transcribe$/,
      120_000,
    )
    await send.click()
    const tr = await res
    await failThenSimulate(page, send, tr)
    await expect(tool.getByText('Resultado')).toBeVisible({ timeout: 60_000 })
    await expect.soft(tool.getByText('CNH E2E').last()).toBeVisible()
    await expectSimulatedFields(tool)
    await tool.getByRole('button', { name: 'Ver resposta bruta' }).click()
    await expect
      .soft(tool.getByRole('button', { name: 'Ocultar resposta bruta' }))
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Delete type: asks first (ConfirmDialog in -config-tab.tsx), then saves without it.
    await tool.getByRole('tab', { name: 'Configurações' }).click()
    await tool
      .getByRole('button', { name: 'Excluir tipo de documento' })
      .click()
    const confirmRemove = page.getByRole('alertdialog', {
      name: 'Remover o tipo de documento CNH E2E?',
    })
    await expect(confirmRemove).toBeVisible()
    res = waitApi(page, 'PATCH', /\/tools\/doc-transcription\/config$/)
    await confirmRemove.getByRole('button', { name: 'Remover' }).click()
    expect
      .soft((await res).request().postDataJSON())
      .toMatchObject({ documentTypes: [] })
    await expect.soft(page.getByRole('alertdialog')).toHaveCount(0)
    await expectToast(page, 'success', 'Tipo de documento removido')
    await expect.soft(tool.getByText('Nenhum tipo configurado')).toBeVisible()
    await tool.getByRole('tab', { name: 'Transcrição' }).click()
    await expect
      .soft(
        tool.getByText(
          'Adicione ao menos um tipo de documento na aba Configurações.',
        ),
      )
      .toBeVisible()
  } finally {
    await restoreConfig()
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-079 F-TOOL-080 F-EXT-003 F-EXT-004
test('TOOL-07a "Transcrever documento" button on the record form (table.row.create slot)', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  allowDupKeyWarning(errors)
  const api = await master()
  const restore = await withExtension(api, 'doc-transcription')
  const restoreConfig = await snapshotConfig(api)
  const t = await scratch(api, 'Transcrever', [
    { name: 'Obs', type: 'TEXT_SHORT' },
  ])
  const restoreDash = await snapshotExtension(api, 'dashboard')
  try {
    await ok(
      await api.patch('/tools/doc-transcription/config', {
        data: {
          apiUrl: UNREACHABLE,
          apiKey: 'e2e-chave-falsa',
          documentTypes: [
            {
              id: 'cnh-e2e',
              name: 'CNH E2E',
              description: null,
              responseFields: [{ key: 'obs', label: 'Obs', type: 'string' }],
            },
          ],
        },
      }),
    )
    await openNewRow(page, t.slug)
    // Table scope only applies to plugins (PATCH table-scope of a TOOL -> 400
    // TABLE_SCOPE_NOT_APPLICABLE) and the tool is born with `mode: none`: the slot filters by
    // scope (extension-slot.tsx:38-45) and the button never shows on a table form.
    await expect
      .soft(
        page.getByRole('button', { name: 'Transcrever documento' }),
        'botao do slot table.row.create no form de registro',
      )
      .toBeVisible({ timeout: 15_000 })

    // To exercise the dialog: "all" scope simulated in the active list. The list comes from SSR:
    // the simulation only kicks in when the app refetches (toggling invalidates ['extensions']).
    await page.route(
      (u) => u.pathname === '/extensions/active',
      async (r) => {
        const res = await r.fetch()
        const body = typed<Array<{ extensionId: string; tableScope: unknown }>>(
          await res.json(),
        )
        await r.fulfill({
          json: body.map((e) => {
            if (e.extensionId === 'doc-transcription')
              return { ...e, tableScope: { mode: 'all', tableIds: [] } }
            return e
          }),
        })
      },
    )
    // The record form leaves the sidebar out of the viewport: goes straight to /extensoes.
    await page.goto('/extensions')
    await waitHydrated(page)
    await expect(page.getByTestId('extensions-page')).toBeVisible({
      timeout: 30_000,
    })
    const dash = await extension(api, 'dashboard')
    for (let i = 0; i < 2; i++) {
      const refetch = waitApi(page, 'GET', /^\/extensions\/active$/)
      await page.getByTestId(`extension-toggle-${dash._id}`).click()
      await refetch
    }
    await clientNav(page, `/tables/${t.slug}`)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByRole('link', { name: 'Registro', exact: true }).click()
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 20_000,
    })
    const btn = page.getByRole('button', { name: 'Transcrever documento' })
    await expect(btn).toBeVisible({ timeout: 20_000 })
    const dlg = page.getByRole('dialog', { name: 'Transcrever documento' })
    await btn.click()
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg)
      .toContainText('Envie um documento e escolha o tipo para transcrever')
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, () => btn.click(), 'Transcrever documento')

    await page.route(/\/tools\/doc-transcription\/transcribe$/, (r) =>
      r.fulfill({
        json: {
          ...RESULT,
          fields: [
            { key: 'obs', label: 'Obs', value: 'Preenchido E2E', type: 'text' },
          ],
        },
      }),
    )
    await btn.click()
    const send = dlg.getByRole('button', { name: 'Transcrever', exact: true })
    await expect.soft(send).toBeDisabled()
    await dlg.locator('#dt-fill-document-type').click()
    await page.getByRole('option', { name: 'CNH E2E' }).click()
    await dlg.locator('#dt-fill-upload').setInputFiles(PDF)
    await expect.soft(dlg.getByText('doc.pdf')).toBeVisible()
    await dlg.getByRole('button', { name: 'Remover arquivo' }).click()
    await dlg.locator('#dt-fill-upload').setInputFiles(PDF)
    await send.click()
    await expectToast(page, 'success', 'Campos preenchidos')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '1 campo preenchido',
        }),
      )
      .toBeVisible()
    await expect.soft(dlg).toBeHidden()
    await expect
      .soft(
        page
          .getByTestId('create-row-fields')
          .getByRole('textbox', { name: 'Obs', exact: true }),
      )
      .toHaveValue('Preenchido E2E')
  } finally {
    // Leaves the form before deleting the table: filling schedules an auto-save, and it went out
    // after the `drop` (PATCH 404 TABLE_NOT_FOUND + error toast in the collector).
    await page.goto('about:blank').catch(() => null)
    await restoreConfig()
    await restore()
    await restoreDash()
    await drop(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
