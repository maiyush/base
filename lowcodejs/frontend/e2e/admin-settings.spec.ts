import { ok } from './support/api'
import {
  countRequests,
  exerciseAlertDialog,
  exerciseDialogClose,
  expectToast,
  force500,
  toast,
  waitApi,
  waitOk,
} from './support/base-ui'
import { uniq } from './support/env'
import {
  SettingsWorkspace,
  cancelBtn,
  card,
  edit,
  openSettings,
  save,
  saveBtn,
} from './support/settings'
import { expect, test } from './support/test'

/**
 * Script section 2.8 (SET-01, SET-02) and map 4.1-4.4 (F-SET-*): name,
 * language and storage. SET-03 to SET-07 are in `admin-settings-features.spec.ts`;
 * the disposable workspace and the card helpers, in `support/settings.ts`.
 */
const env = SettingsWorkspace.register()

test.describe('Settings (SET-*)', () => {
  // covers: F-SET-001 F-SET-004 F-SET-005 F-SET-006 F-SET-007 F-SET-008 F-SET-009 F-SET-010 F-SET-011 F-SET-013 F-SET-014 F-SET-015 F-SET-016 F-SET-061 F-SET-062
  test('SET-01 name, description and language (per-card editing)', async ({
    page,
    errors,
    a11y,
  }) => {
    errors.allow({ kind: 'http', status: 500, url: /\/setting$/ })
    errors.allow({
      kind: 'toast-error',
      text: /Erro ao atualizar configurações/,
    })
    const name = `LowCode E2E 2 ${uniq('')}`
    try {
      await openSettings(page)
      await expect
        .soft(page.getByText('Configurações do Sistema'))
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Configurações/)
      const view = page.getByTestId('settings-view')
      await expect
        .soft(card(page, 'Nome do Sistema').getByText('LowCodeJs'))
        .toBeVisible()
      await expect
        .soft(card(page, 'Idioma do Sistema').getByText('Português (Brasil)'))
        .toBeVisible()
      await a11y('settings')

      // Cancel goes back to read mode without a request (F-SET-011).
      let form = await edit(page, 'system-name')
      const puts = countRequests(page, 'PUT', /^\/setting$/)
      // One card at a time: the others' "Editar" stays disabled.
      await expect
        .soft(page.getByTestId('settings-language-edit-btn'))
        .toBeDisabled()
      await form
        .getByLabel('Nome do sistema', { exact: true })
        .fill('Descartar')
      await cancelBtn(page).click()
      await expect.soft(view).toBeVisible()
      await expect.soft(form).toHaveCount(0)
      await expect
        .soft(
          page.getByTestId('settings-system-name-edit-btn'),
          'foco nao voltou ao Editar',
        )
        .toBeFocused()
      await expect
        .soft(card(page, 'Nome do Sistema').getByText('Descartar'))
        .toHaveCount(0)
      expect.soft(puts()).toBe(0)

      form = await edit(page, 'system-name')
      await expect
        .soft(form.getByLabel('Nome do sistema', { exact: true }))
        .toHaveValue('LowCodeJs')
      await form.getByLabel('Nome do sistema', { exact: true }).fill('')
      await form.getByLabel('Descrição do sistema', { exact: true }).click()
      await expect
        .soft(form.getByText('Informe o nome do sistema'))
        .toBeVisible()
      // (a) empty SUBMITTED: the message stays on the field and nothing goes to the server.
      await saveBtn(page).click()
      await expect
        .soft(
          form.getByText('Informe o nome do sistema'),
          'submit com nome vazio sem a mensagem',
        )
        .toBeVisible()
      await form
        .getByLabel('Nome do sistema', { exact: true })
        .fill('x'.repeat(101))
      await form.getByLabel('Descrição do sistema', { exact: true }).click()
      await expect
        .soft(form.getByText('Informe no máximo 100 caracteres'))
        .toBeVisible()
      // (b) invalid SUBMITTED: name over 100.
      await saveBtn(page).click()
      await expect
        .soft(
          form.getByText('Informe no máximo 100 caracteres'),
          'submit com nome longo sem a mensagem',
        )
        .toBeVisible()
      // The message is the anchor: validation failed, so no PUT left.
      expect.soft(puts(), 'form vazio/invalido fez PUT').toBe(0)
      await form
        .getByLabel('Descrição do sistema', { exact: true })
        .fill('y'.repeat(201))
      await form.getByLabel('Nome do sistema', { exact: true }).click()
      await expect
        .soft(form.getByText('Informe no máximo 200 caracteres'))
        .toBeVisible()
      await form.getByLabel('Nome do sistema', { exact: true }).fill(name)
      await form
        .getByLabel('Descrição do sistema', { exact: true })
        .fill('Descricao E2E')

      // 5xx: toast with "Tentar de novo", the form stays in edit mode.
      await force500(page, /^\/setting$/, 'PUT')
      await saveBtn(page).click()
      await expectToast(page, 'error', 'Erro ao atualizar configurações')
      await expect
        .soft(
          toast(page, 'error', 'Erro ao atualizar configurações').getByRole(
            'button',
            { name: 'Tentar de novo' },
          ),
        )
        .toBeVisible()
      await expect
        .soft(form.getByLabel('Nome do sistema', { exact: true }))
        .toHaveValue(name)
      await page.unrouteAll({ behavior: 'wait' })

      const before = puts()
      const put = waitOk(page, 'PUT', /^\/setting$/)
      await saveBtn(page).dblclick()
      const r = await put
      expect(r.status()).toBeLessThan(300)
      // Only the edited card changes; the rest goes with the saved value.
      expect.soft(r.request().postDataJSON()).toMatchObject({
        SYSTEM_NAME: name,
        SYSTEM_DESCRIPTION: 'Descricao E2E',
        LOCALE: 'pt-br',
      })
      await expectToast(page, 'success', 'Configurações atualizadas')
      expect.soft(puts() - before, 'duplo clique mandou dois PUT').toBe(1)
      await expect
        .soft(card(page, 'Nome do Sistema').getByText(name))
        .toBeVisible()

      // Language on its own card.
      const lang = await edit(page, 'language')
      await lang.getByTestId('settings-locale-select').click()
      for (const o of ['Português (Brasil)', 'English (United States)'])
        await expect.soft(page.getByRole('option', { name: o })).toBeVisible()
      await page
        .getByRole('option', { name: 'English (United States)' })
        .click()
      const langBody = await save(page)
      expect
        .soft(langBody)
        .toMatchObject({ SYSTEM_NAME: name, LOCALE: 'en-us' })
      await expect
        .soft(
          card(page, 'Idioma do Sistema').getByText('English (United States)'),
        )
        .toBeVisible()
      // The name in the rest of the app only changes after F5 (B-041): <title> without reloading.
      await expect
        .soft(
          page,
          '<title> nao mudou sem F5 (setting/public com staleTime Infinity)',
        )
        .toHaveTitle(new RegExp(name))

      await page.reload()
      await expect.soft(page).toHaveTitle(new RegExp(name))
      const html = await (await page.request.get('/settings')).text()
      expect
        .soft(html, 'SSR <title> sem o nome novo')
        .toMatch(new RegExp(`<title>[^<]*${name}`))
      expect
        .soft(html, 'SSR og:title sem o nome novo')
        .toMatch(
          new RegExp(
            `og:title"[^>]*content="[^"]*${name}|content="[^"]*${name}[^"]*"[^>]*og:title`,
          ),
        )
      form = await edit(page, 'system-name')
      await expect
        .soft(form.getByLabel('Nome do sistema', { exact: true }))
        .toHaveValue(name)
      await cancelBtn(page).click()
      form = await edit(page, 'language')
      await expect
        .soft(form.getByTestId('settings-locale-select'))
        .toHaveText(/English/)
      await cancelBtn(page).click()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await env.restore()
    }
  })

  // covers: F-SET-017 F-SET-018 F-SET-019 F-SET-020 F-SET-021 F-SET-022 F-SET-023 F-SET-024 F-SET-025 F-SET-063
  test('SET-02 S3 storage: fields, validation and invalid data without a raw 500', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', url: /\/setting$/ })
    errors.allow({ kind: 'toast-error' })
    try {
      await openSettings(page)
      await expect
        .soft(card(page, 'Armazenamento').getByText('Local'))
        .toBeVisible()
      const form = await edit(page, 'storage')
      const sw = form.getByTestId('settings-storage-driver-switch')
      await expect
        .soft(form.getByLabel('Endpoint', { exact: true }))
        .toHaveCount(0)
      await sw.click()
      for (const id of [
        'endpoint',
        'region',
        'bucket',
        'access-key',
        'secret-key',
      ])
        await expect
          .soft(form.getByTestId(`settings-storage-${id}-input`))
          .toBeVisible()
      await expect
        .soft(form.getByLabel('Região', { exact: true }))
        .toHaveValue('us-east-1')
      await form.getByLabel('Região', { exact: true }).fill('sa-east-1')
      await expect
        .soft(form.getByLabel('Região', { exact: true }))
        .toHaveValue('sa-east-1')
      // Key eye toggles.
      await form.getByLabel('Chave de acesso', { exact: true }).fill('AKIAE2E')
      await form.getByTestId('settings-storage-access-key-toggle-btn').click()
      await expect
        .soft(form.getByLabel('Chave de acesso', { exact: true }))
        .toHaveAttribute('type', 'text')
      await form
        .getByLabel('Chave secreta', { exact: true })
        .fill('segredo-e2e')
      await form.getByTestId('settings-storage-secret-key-toggle-btn').click()
      await expect
        .soft(form.getByLabel('Chave secreta', { exact: true }))
        .toHaveAttribute('type', 'text')
      await form.getByLabel('Endpoint', { exact: true }).fill('x'.repeat(2049))
      await form.getByLabel('Bucket', { exact: true }).click()
      await expect
        .soft(form.getByText('Informe no máximo 2048 caracteres'))
        .toBeVisible()

      // Empty endpoint/bucket: the API rejects; the screen must say why.
      await form.getByLabel('Endpoint', { exact: true }).fill('')
      const put1 = waitApi(page, 'PUT', /^\/setting$/)
      await saveBtn(page).click()
      const r1 = await put1
      expect
        .soft(r1.status(), 'S3 sem endpoint/bucket aceito')
        .toBeGreaterThanOrEqual(400)
      expect.soft(r1.status(), 'S3 incompleto virou 500 cru').toBeLessThan(500)
      await expect
        .soft(
          page
            .locator(
              '[data-slot="field-error"], [data-sonner-toast][data-type="error"]',
            )
            .first(),
          'S3 incompleto sem mensagem',
        )
        .toBeVisible({ timeout: 5_000 })

      // Invalid data (endpoint that does not exist): clear message, not a raw 500.
      await form
        .getByLabel('Endpoint', { exact: true })
        .fill('http://s3-que-nao-existe.invalid')
      await form.getByLabel('Bucket', { exact: true }).fill('bucket-e2e')
      const put2 = waitApi(page, 'PUT', /^\/setting$/, 60_000)
      await saveBtn(page).click()
      const r2 = await put2
      test.info().annotations.push({
        type: 'info',
        description: `S3 invalido: PUT /setting -> ${r2.status()}`,
      })
      expect.soft(r2.status(), 'S3 invalido virou 500').toBeLessThan(500)
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await page.waitForTimeout(1_000)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await env.W.put('/setting', { data: { STORAGE_DRIVER: 'local' } }).catch(
        () => null,
      )
      await env.restore()
    }
  })

  test('SET-02 with real S3: save, reopen and a blank secret keeps the key', async ({
    page,
    errors,
  }) => {
    test.skip(!process.env.E2E_S3_ENDPOINT, 'sem S3 (TASKS 4.5)')
    try {
      await openSettings(page)
      const form = await edit(page, 'storage')
      await form.getByTestId('settings-storage-driver-switch').click()
      await form
        .getByLabel('Endpoint', { exact: true })
        .fill(process.env.E2E_S3_ENDPOINT ?? '')
      await form
        .getByLabel('Região', { exact: true })
        .fill(process.env.E2E_S3_REGION ?? 'us-east-1')
      await form
        .getByLabel('Bucket', { exact: true })
        .fill(process.env.E2E_S3_BUCKET ?? '')
      await form
        .getByLabel('Chave de acesso', { exact: true })
        .fill(process.env.E2E_S3_ACCESS_KEY ?? '')
      await form
        .getByLabel('Chave secreta', { exact: true })
        .fill(process.env.E2E_S3_SECRET_KEY ?? '')
      await save(page)
      await expect
        .soft(card(page, 'Armazenamento').getByText('S3'))
        .toBeVisible()
      await expect
        .soft(card(page, 'Armazenamento').getByText('••••••••'))
        .toBeVisible()
      const f2 = await edit(page, 'storage')
      await expect
        .soft(f2.getByLabel('Chave secreta', { exact: true }))
        .toHaveAttribute(
          'placeholder',
          'Configurada. Deixe em branco para manter',
        )
      await save(page)
      const s = await ok<{ SECRETS_CONFIGURED: Record<string, boolean> }>(
        await env.W.get('/setting'),
      )
      expect.soft(s.SECRETS_CONFIGURED.STORAGE_SECRET_KEY).toBe(true)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await env.W.put('/setting', { data: { STORAGE_DRIVER: 'local' } }).catch(
        () => null,
      )
    }
  })

  // covers: F-SET-072 F-SET-073 F-SET-074 F-SET-075 F-SET-076 F-SET-077 F-SET-078 F-SET-079 F-SET-080 F-SET-081 F-SET-082
  test('SET-02 storage migration card: migrate, retry, clean up (simulated status, no S3)', async ({
    page,
    errors,
  }) => {
    // Without S3 there is no file in the previous driver: the status and the actions are simulated in the browser,
    // in the `{ data }` envelope the API returns (queries.ts:1334-1338).
    let status = {
      current_driver: 'local',
      previous_driver: 's3',
      total_files: 4,
      by_location: { local: 1, s3: 3 },
      by_status: { idle: 0, pending: 0, in_progress: 0, failed: 1 },
      migration_in_progress: false,
      active_job_id: null,
      last_run_at: null,
      can_cleanup: false,
    }
    const starts: Array<unknown> = []
    const cleanups: Array<unknown> = []
    await page.route(
      (u) => u.pathname === '/storage/migration/status',
      (r) => r.fulfill({ json: { data: status } }),
    )
    await page.route(
      (u) => u.pathname === '/storage/migration/start',
      (r) => {
        starts.push(r.request().postDataJSON())
        return r.fulfill({
          json: { data: { queued_count: 3, job_id: 'job-e2e' } },
        })
      },
    )
    await page.route(
      (u) => u.pathname === '/storage/migration/cleanup',
      (r) => {
        cleanups.push(r.request().postDataJSON())
        return r.fulfill({
          json: { data: { queued_count: 3, job_id: 'job-e2e-clean' } },
        })
      },
    )
    await openSettings(page)
    await expect
      .soft(page.getByText('3 arquivos ainda no driver "Amazon S3"'))
      .toBeVisible()
    await expect
      .soft(page.getByText('Local (filesystem)').first())
      .toBeVisible()
    await page.getByRole('button', { name: 'Tentar novamente (1)' }).click()
    await expect.poll(() => starts.length).toBe(1)
    expect.soft(starts[0]).toEqual({ retry_failed_only: true })
    await expectToast(page, 'success', 'Migração iniciada')
    const prog = page.getByRole('dialog', {
      name: 'Migração de arquivos em andamento',
    })
    await expect.soft(prog).toBeVisible()
    await expect
      .soft(
        prog.getByText('Acompanhe o progresso em tempo real.', {
          exact: false,
        }),
      )
      .toBeVisible()
    await prog.getByRole('button', { name: 'Fechar' }).last().click()
    await expect.soft(prog).toBeHidden()

    await page.getByRole('button', { name: 'Migrar agora' }).click()
    await expect.poll(() => starts.length).toBe(2)
    expect.soft(starts[1]).toEqual({})
    // The "Tentar novamente" toast (same simulated response) may still be on screen: the last one is the "Migrar agora" one.
    await expect
      .soft(page.getByText('3 arquivos na fila, job job-e2e').last())
      .toBeVisible()
    await exerciseDialogClose(
      page,
      async () => {
        if (!(await prog.isVisible()))
          await page.getByRole('button', { name: 'Migrar agora' }).click()
      },
      'Migração de arquivos em andamento',
      { cancel: /^Fechar$/ },
    )

    // Completed: cleanup card + "Confirmar limpeza" AlertDialog.
    status = {
      ...status,
      by_location: { local: 4, s3: 0 },
      by_status: { ...status.by_status, failed: 0 },
      can_cleanup: true,
    }
    await page.reload()
    await expect.soft(page.getByText('Migração concluída')).toBeVisible()
    const clean = page.getByRole('button', { name: 'Limpar driver antigo' })
    const a = await exerciseAlertDialog(
      page,
      () => clean.click(),
      'Confirmar limpeza',
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(
          'Os arquivos do driver "Amazon S3" serão apagados de vez. Não dá para desfazer.',
        ),
      )
      .toBeVisible()
    await a.getByRole('button', { name: 'Confirmar' }).click()
    await expect.poll(() => cleanups.length).toBe(1)
    expect.soft(cleanups[0]).toEqual({ confirm: true })
    await expectToast(page, 'success', 'Limpeza iniciada')
    await expect
      .soft(page.getByText('3 arquivos sendo removidos do driver antigo'))
      .toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // The test above stops before the cleanup when the progress dialog does not close; here the migration is
  // born completed (simulated status) and only the cleanup confirmation is exercised.
  // covers: F-SET-063
  test('SET-02b migration completed: "Confirmar limpeza" AlertDialog (simulated status, no S3)', async ({
    page,
    errors,
  }) => {
    const status = {
      current_driver: 'local',
      previous_driver: 's3',
      total_files: 4,
      by_location: { local: 4, s3: 0 },
      by_status: { idle: 0, pending: 0, in_progress: 0, failed: 0 },
      migration_in_progress: false,
      active_job_id: null,
      last_run_at: null,
      can_cleanup: true,
    }
    const cleanups: Array<unknown> = []
    await page.route(
      (u) => u.pathname === '/storage/migration/status',
      (r) => r.fulfill({ json: { data: status } }),
    )
    await page.route(
      (u) => u.pathname === '/storage/migration/cleanup',
      (r) => {
        cleanups.push(r.request().postDataJSON())
        return r.fulfill({
          json: { data: { queued_count: 3, job_id: 'job-e2e-clean' } },
        })
      },
    )
    await openSettings(page)
    await expect.soft(page.getByText('Migração concluída')).toBeVisible()
    const clean = page.getByRole('button', { name: 'Limpar driver antigo' })
    const a = await exerciseAlertDialog(
      page,
      () => clean.click(),
      'Confirmar limpeza',
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(
          'Os arquivos do driver "Amazon S3" serão apagados de vez. Não dá para desfazer.',
        ),
      )
      .toBeVisible()
    await a.getByRole('button', { name: 'Confirmar' }).click()
    await expect.poll(() => cleanups.length).toBe(1)
    expect.soft(cleanups[0]).toEqual({ confirm: true })
    await expectToast(page, 'success', 'Limpeza iniciada')
    await page.unrouteAll({ behavior: 'wait' })
    expect.soft(errors.unexpected()).toEqual([])
  })
})
