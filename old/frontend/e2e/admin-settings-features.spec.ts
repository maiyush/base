import type { Locator } from '@playwright/test'

import { api } from './support/admin'
import { PNG_1PX, ok } from './support/api'
import {
  comboPick,
  countRequests,
  sidebarItem,
  waitApi,
} from './support/base-ui'
import { DRIVER, uniq } from './support/env'
import { asText } from './support/narrow'
import { actorContext } from './support/session'
import {
  DRIVER_LABEL,
  OTHER_DRIVER,
  SettingsWorkspace,
  cancelBtn,
  card,
  edit,
  openSettings,
  save,
  saveBtn,
  settleMcpSave,
} from './support/settings'
import { expect, test } from './support/test'

/**
 * Script section 2.8 (SET-03 to SET-07) and map 4.1-4.4 (F-SET-*): AI
 * assistant, apps repository, data driver, upload, pagination, logos and the
 * permission gate. SET-01 and SET-02 are in `admin-settings.spec.ts`.
 */
const env = SettingsWorkspace.register()

test.describe('Settings (SET-*)', () => {
  // covers: F-SET-012 F-SET-041 F-SET-042 F-SET-043 F-SET-044 F-SET-045 F-SET-046 F-SET-047 F-SET-048 F-SET-049 F-SET-050 F-SET-051 F-SET-069
  test('SET-03 AI assistant: providers, model, MCP and write-only key', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    try {
      await openSettings(page)
      await expect
        .soft(page.getByRole('button', { name: 'Assistente', exact: true }))
        .toHaveCount(0)
      let form = await edit(page, 'ai-assistant')
      await form
        .getByRole('switch', { name: 'Habilitar Assistente IA' })
        .click()
      await form
        .getByRole('switch', { name: 'Salvar histórico do chat' })
        .click()
      const prov = form.getByTestId('settings-llm-provider-select')
      await prov.click()
      for (const o of [
        'OpenAI',
        'Google Gemini',
        'Anthropic Claude',
        'OpenRouter',
        'Ollama (local)',
      ])
        await expect.soft(page.getByRole('option', { name: o })).toBeVisible()
      await page.getByRole('option', { name: 'Google Gemini' }).click()
      await expect
        .soft(form.getByText('Modelos Gemini via Google AI Studio'))
        .toBeVisible()
      await expect
        .soft(form.getByTestId('settings-llm-model-select'))
        .toHaveText(/Gemini 2\.0 Flash/)
      await prov.click()
      await page.getByRole('option', { name: 'OpenRouter' }).click()
      await expect
        .soft(form.getByTestId('settings-llm-model-input'))
        .toHaveValue('openai/gpt-4o-mini')
      await prov.click()
      await page.getByRole('option', { name: 'Ollama (local)' }).click()
      await expect
        .soft(
          form.getByLabel('Chave da API', { exact: true }),
          'chave da API visivel com Ollama',
        )
        .toHaveCount(0)
      const base = form.getByLabel('URL base do Ollama', { exact: true })
      await expect.soft(base).toHaveValue('http://127.0.0.1:11434/v1')
      await expect
        .soft(form.getByTestId('settings-llm-model-input'))
        .toHaveValue('llama3.2')
      // Invalid URL: no PUT may go out (native type=url validation — B-044).
      const puts = countRequests(page, 'PUT', /^\/setting$/)
      await base.fill('nao-e-url')
      await saveBtn(page).click()
      // Native constraint validation blocks the submit inside the click: an invalid input is the
      // anchor that nothing was sent.
      expect
        .soft(
          await base.evaluate(
            (el) => el instanceof HTMLInputElement && !el.validity.valid,
          ),
          'campo URL do Ollama invalido para o navegador',
        )
        .toBe(true)
      expect.soft(puts(), 'URL do Ollama invalida enviada').toBe(0)
      await base.fill('http://127.0.0.1:11434/v1')

      await prov.click()
      await page.getByRole('option', { name: 'Anthropic Claude' }).click()
      await expect
        .soft(form.getByText('Modelos Claude via API Anthropic'))
        .toBeVisible()
      await form.getByTestId('settings-llm-model-select').click()
      await page.getByRole('option', { name: 'Claude 3.5 Sonnet' }).click()
      const key = form.getByLabel('Chave da API', { exact: true })
      await key.fill('sk-e2e-anthropic-fake')
      await form.getByTestId('settings-llm-api-key-toggle-btn').click()
      await expect.soft(key).toHaveAttribute('type', 'text')
      await form
        .getByLabel('URL do Servidor MCP', { exact: true })
        .fill('http://localhost:3001/mcp')
      await form
        .getByLabel('URL da API (MCP)', { exact: true })
        .fill('http://localhost:3000')
      await form
        .getByLabel('Token MCP (opcional)', { exact: true })
        .fill('token-e2e')
      await form.getByRole('button', { name: 'Mostrar/ocultar token' }).click()
      await expect
        .soft(form.getByLabel('Token MCP (opcional)', { exact: true }))
        .toHaveAttribute('type', 'text')
      // Finding: the backend requires a TLD (`vine.url()`, setting/base/_shared.validator.ts:14) and rejects
      // localhost and the compose internal host (http://mcp:3000/mcp). Measures it and moves on with a TLD URL.
      const probe = waitApi(page, 'PUT', /^\/setting$/)
      await saveBtn(page).click()
      const pr = await probe
      expect
        .soft(pr.status(), 'MCP em localhost recusado com 422 (url exige TLD)')
        .toBeLessThan(300)
      const { body, mcp: MCP } = await settleMcpSave(page, form, errors, pr)
      // The provider id in the contract is `claude` (AI_LLM_PROVIDER), not `anthropic`.
      expect.soft(body).toMatchObject({
        AI_ASSISTANT_ENABLED: true,
        CHAT_HISTORY_ENABLED: true,
        AI_LLM_PROVIDER: 'claude',
        LLM_API_KEY: 'sk-e2e-anthropic-fake',
      })
      // B-042: another provider's key should not go as OPENAI_API_KEY.
      expect
        .soft(
          body.OPENAI_API_KEY,
          'chave Anthropic gravada como OPENAI_API_KEY (detail.tsx:269)',
        )
        .toBeUndefined()

      const ai = card(page, 'Assistente IA')
      for (const t of ['Anthropic Claude', MCP])
        await expect.soft(ai.getByText(t).first()).toBeVisible()
      await expect.soft(ai.getByText('Habilitado').first()).toBeVisible()
      await expect.soft(ai.getByText('••••••••').first()).toBeVisible()
      // "Assistente" button on /tables without F5 (suspected B-041) and after F5.
      await page.getByTestId('sidebar-menu-tabelas').first().click()
      await expect
        .soft(
          page.getByRole('button', { name: 'Assistente', exact: true }),
          'botao Assistente so aparece apos F5',
        )
        .toBeVisible({ timeout: 5_000 })
      await page.reload()
      await expect
        .soft(page.getByRole('button', { name: 'Assistente', exact: true }))
        .toBeVisible()

      // Reopen: saved provider/model and write-only key (placeholder); blank does not erase.
      await page.goto('/settings')
      form = await edit(page, 'ai-assistant')
      await expect
        .soft(form.getByTestId('settings-llm-provider-select'))
        .toHaveText(/Anthropic Claude/)
      await expect
        .soft(form.getByTestId('settings-llm-model-select'))
        .toHaveText(/Claude 3\.5 Sonnet/)
      await expect
        .soft(form.getByLabel('Chave da API', { exact: true }))
        .toHaveValue('')
      await expect
        .soft(form.getByLabel('Chave da API', { exact: true }))
        .toHaveAttribute(
          'placeholder',
          'Configurada. Deixe em branco para manter',
        )
      await expect
        .soft(form.getByLabel('Token MCP (opcional)', { exact: true }))
        .toHaveAttribute(
          'placeholder',
          'Configurada. Deixe em branco para manter',
        )
      const again = await save(page)
      expect
        .soft(again.LLM_API_KEY, 'segredo em branco foi enviado')
        .toBeUndefined()
      const s = await ok<{ SECRETS_CONFIGURED: Record<string, boolean> }>(
        await env.W.get('/setting'),
      )
      expect
        .soft(
          s.SECRETS_CONFIGURED.LLM_API_KEY,
          'salvar com a chave em branco apagou a chave',
        )
        .toBe(true)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await env.restore()
      await env.W.put('/setting', {
        data: {
          MCP_SERVER_URL: null,
          MCP_LOWCODE_API_URL: null,
          MCP_SERVER_TOKEN: 'token-e2e',
        },
      }).catch(() => null)
    }
  })

  test('SET-03 with a real OpenAI key: the assistant answers', async ({
    page,
  }) => {
    test.skip(!process.env.E2E_OPENAI_KEY, 'sem chave OpenAI (TASKS 4.5)')
    await openSettings(page)
    const form = await edit(page, 'ai-assistant')
    await form.getByRole('switch', { name: 'Habilitar Assistente IA' }).click()
    await form
      .getByLabel('Chave da API', { exact: true })
      .fill(process.env.E2E_OPENAI_KEY ?? '')
    await save(page)
    await page.goto('/tables')
    await expect(
      page.getByRole('button', { name: 'Assistente', exact: true }),
    ).toBeVisible()
    await env.restore()
  })

  // covers: F-SET-052 F-SET-053 F-SET-070
  test('SET-04 apps repository: enable, invalid and valid URL', async ({
    page,
    errors,
  }) => {
    try {
      await openSettings(page)
      const rep = card(page, 'Repositório de Apps')
      await expect
        .soft(rep.getByText('https://api.net.lowcodejs.org'))
        .toBeVisible()
      const form = await edit(page, 'repository')
      const sw = form.getByRole('switch', {
        name: 'Habilitar Repositório de Apps',
      })
      await expect.soft(sw).toBeChecked()
      await sw.click()
      const url = form.getByLabel('Endereço do repositório', { exact: true })
      const puts = countRequests(page, 'PUT', /^\/setting$/)
      await url.fill('nao-e-url')
      await saveBtn(page).click()
      await expect
        .soft(
          form.getByText('Informe uma URL válida'),
          'URL invalida sem a mensagem do form (so bolha nativa — B-044)',
        )
        .toBeVisible({ timeout: 3_000 })
      expect.soft(puts(), 'URL invalida enviada ao servidor').toBe(0)
      await url.fill('https://api.net.lowcodejs.org')
      const body = await save(page)
      expect.soft(body).toMatchObject({
        REPOSITORY_ENABLED: false,
        REPOSITORY_URL: 'https://api.net.lowcodejs.org',
      })
      await expect.soft(rep.getByText('Desabilitado')).toBeVisible()
      const f2 = await edit(page, 'repository')
      await f2
        .getByRole('switch', { name: 'Habilitar Repositório de Apps' })
        .click()
      await save(page)
      await expect.soft(rep.getByText('Habilitado')).toBeVisible()
      // Opens the Repository (MOD-02) from the sidebar.
      await page.goto('/tables')
      await sidebarItem(page, 'Repositório').first().click()
      await expect.soft(page).toHaveURL(/\/e\/core\/repository/)
      expect
        .soft(
          errors
            .unexpected()
            .filter(
              (e) =>
                !/lowcodejs\.org|repository/.test(asText(e.detail.url ?? '')),
            ),
        )
        .toEqual([])
    } finally {
      await env.restore()
    }
  })

  // covers: F-SET-026
  test('SET-05 data tables database is read only; PUT with DATA_DRIVER is ignored', async ({
    page,
    errors,
  }) => {
    const label = DRIVER_LABEL[DRIVER]
    await openSettings(page)
    await expect
      .soft(page.getByTestId('settings-data-driver'))
      .toHaveText(label)
    await expect
      .soft(
        card(page, 'Banco das tabelas de dados').getByText(
          'Escolhido na instalação; não pode ser alterado.',
          { exact: false },
        ),
      )
      .toBeVisible()
    // Read only: the card does not even have "Editar".
    await expect
      .soft(
        card(page, 'Banco das tabelas de dados').getByRole('button', {
          name: /Editar/,
        }),
      )
      .toHaveCount(0)
    await expect
      .soft(
        card(page, 'Banco das tabelas de dados').locator(
          'input, button[role="switch"], [role="combobox"]',
        ),
      )
      .toHaveCount(0)
    const other = OTHER_DRIVER[DRIVER]
    const r = await env.W.put('/setting', { data: { DATA_DRIVER: other } })
    test.info().annotations.push({
      type: 'info',
      description: `PUT /setting DATA_DRIVER=${other} -> ${r.status()}`,
    })
    const after = await ok<{ DATA_DRIVER: string }>(await env.W.get('/setting'))
    expect(
      after.DATA_DRIVER,
      'PUT /setting trocou o banco das tabelas de dados',
    ).toBe(DRIVER)
    const def = await api('master')
    expect(
      (await ok<{ DATA_DRIVER: string }>(await def.get('/setting')))
        .DATA_DRIVER,
    ).toBe(DRIVER)
    await def.dispose()
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-SET-027 F-SET-028 F-SET-029 F-SET-030 F-SET-031 F-SET-032 F-SET-033 F-SET-034 F-SET-035 F-SET-036 F-SET-037 F-SET-038 F-SET-039 F-SET-040 F-SET-054 F-SET-055 F-SET-056 F-SET-057 F-SET-058 F-SET-059 F-SET-060 F-SET-064 F-SET-065 F-SET-066 F-SET-067 F-SET-068 F-SET-071 F-SET-002
  test('SET-06 upload, pagination, logos, sign-in background, templates, history and e-mail', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(240_000)
    // The upload limits reject the files the test itself sends: the toast is the expected feedback.
    errors.allow({
      kind: 'toast-error',
      text: /Arquivo grande demais|Máximo de 2 arquivos por envio/,
    })
    const t = await ok<{ _id: string; slug: string; name: string }>(
      await env.W.post('/tables', {
        data: { name: `E2E Modelo ${uniq('')}`, style: 'LIST' },
      }),
    )
    await ok(
      await env.W.post(`/tables/${t.slug}/fields`, {
        data: {
          name: 'Anexos',
          type: 'FILE',
          multiple: true,
          permissions: {
            list: { kind: 'PUBLIC', group: null },
            form: { kind: 'PUBLIC', group: null },
            detail: { kind: 'PUBLIC', group: null },
          },
        },
      }),
    )
    try {
      // Route skeleton (F-SET-002) on client navigation with the GET delayed.
      await page.goto('/tables')
      await page.route(
        (u) => u.pathname === '/setting',
        async (r) => {
          await new Promise((done) => setTimeout(done, 1_500))
          await r.fallback()
        },
      )
      await sidebarItem(page, 'Configurações').first().click()
      await expect(page.getByTestId('settings-page')).toBeVisible({
        timeout: 15_000,
      })
      await page.unrouteAll({ behavior: 'wait' })

      // Upload.
      let form = await edit(page, 'upload')
      const size = form.getByTestId('settings-max-file-size-input')
      await size.fill('0')
      await form
        .getByLabel('Máximo de arquivos por upload', { exact: true })
        .click()
      await expect
        .soft(form.getByText('Informe um número positivo').first())
        .toBeVisible()
      // The size is typed in MB ("MB" addon); the payload stays in bytes.
      await size.fill('5')
      await form
        .getByLabel('Máximo de arquivos por upload', { exact: true })
        .fill('2')
      // Accepted types as chips: removes the current ones and types one by one + Enter.
      const types = form
        .locator('[data-slot="field"]')
        .filter({
          has: page.getByText('Tipos de arquivo aceitos', { exact: true }),
        })
        .first()
      const removeChip = types.locator('[data-slot="combobox-chip-remove"]')
      while ((await removeChip.count()) > 0) await removeChip.first().click()
      const typesInput = form.getByTestId('settings-accepted-types-input')
      for (const ext of ['pdf', 'png', 'txt', 'bin']) {
        await typesInput.fill(ext)
        await typesInput.press('Enter')
      }
      await page.keyboard.press('Escape')
      const body = await save(page)

      // Pagination.
      form = await edit(page, 'paging')
      await form.getByTestId('settings-pagination-select').click()
      for (const n of ['10', '20', '30', '40', '50'])
        await expect
          .soft(page.getByRole('option', { name: n, exact: true }))
          .toBeVisible()
      await page.getByRole('option', { name: '20', exact: true }).click()
      Object.assign(body, await save(page))

      // Logos (small/large with the current image; dark mode with PNG) and the background, each in its own card.
      const uploadIn = async (f: Locator, title: string): Promise<void> => {
        // ImageField overrides the Field slot with data-slot="image-field" (commit 3b6d29684).
        const field = f
          .locator('[data-slot="image-field"]')
          .filter({ has: page.getByText(title, { exact: true }) })
          .first()
        await field.getByTestId('file-upload-input').setInputFiles({
          name: `${title.replace(/\W+/g, '-')}.png`,
          mimeType: 'image/png',
          buffer: PNG_1PX,
        })
      }
      form = await edit(page, 'logos')
      for (const title of [
        'Logo Pequeno',
        'Logo Grande',
        'Logo Pequeno (Modo Escuro)',
        'Logo Grande (Modo Escuro)',
      ])
        await uploadIn(form, title)
      await expect(saveBtn(page)).toBeEnabled({ timeout: 30_000 })
      Object.assign(body, await save(page))
      form = await edit(page, 'login-background')
      await uploadIn(form, 'Imagem de Fundo')
      await expect(saveBtn(page)).toBeEnabled({ timeout: 30_000 })
      Object.assign(body, await save(page))

      // Tables template.
      form = await edit(page, 'clone-template')
      await comboPick(
        page,
        form
          .getByTestId('field-table-multi-select')
          .getByRole('combobox')
          .first(),
        t.name,
        new RegExp(t.name),
      )
      await page.keyboard.press('Escape')
      Object.assign(body, await save(page))

      // Action history: turns on Visualizacao, turns off Exclusao.
      form = await edit(page, 'audit-log')
      await form.getByTestId('settings-audit-action-VIEW').click()
      await form.getByTestId('settings-audit-action-DELETE').click()
      await expect
        .soft(form.getByTestId('settings-audit-action-CREATE'))
        .toBeChecked()
      await expect
        .soft(form.getByTestId('settings-audit-action-UPDATE'))
        .toBeChecked()
      Object.assign(body, await save(page))

      // E-mail server.
      form = await edit(page, 'email')
      await form
        .getByLabel('Servidor SMTP', { exact: true })
        .fill('smtp.e2e.invalid')
      await form.getByLabel('Porta SMTP', { exact: true }).fill('587')
      await form
        .getByLabel('Usuário do e-mail', { exact: true })
        .fill('user@e2e.local')
      await form
        .getByLabel('Remetente (MAIL FROM)', { exact: true })
        .fill('noreply@e2e.local')
      await form
        .getByLabel('Senha do e-mail', { exact: true })
        .fill('senha-smtp-e2e')
      await form.getByTestId('settings-email-password-toggle-btn').click()
      await expect
        .soft(form.getByLabel('Senha do e-mail', { exact: true }))
        .toHaveAttribute('type', 'text')
      Object.assign(body, await save(page))

      // The last PUT carries everything the previous cards saved.
      expect.soft(body).toMatchObject({
        FILE_UPLOAD_MAX_SIZE: 5242880,
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 2,
        FILE_UPLOAD_ACCEPTED: 'pdf;png;txt;bin',
        PAGINATION_PER_PAGE: 20,
        // The built-in templates (KANBAN_TEMPLATE...) always ride along.
        MODEL_CLONE_TABLES: expect.arrayContaining([t._id]),
        EMAIL_PROVIDER_HOST: 'smtp.e2e.invalid',
        EMAIL_PROVIDER_PORT: 587,
      })
      expect
        .soft([body.AUDIT_LOG_ACTIONS].flat().sort())
        .toEqual(['CREATE', 'UPDATE', 'VIEW'])
      for (const k of [
        'LOGO_SMALL_URL',
        'LOGO_LARGE_URL',
        'LOGO_SMALL_DARK_URL',
        'LOGO_LARGE_DARK_URL',
        'LOGIN_BACKGROUND_URL',
      ])
        expect.soft(body[k], `${k} nao foi no payload`).toBeTruthy()

      // Read mode.
      await expect
        .soft(card(page, 'Configurações de Upload').getByText('5,0 MB'))
        .toBeVisible()
      await expect
        .soft(
          card(page, 'Configurações de Upload').getByText('pdf; png; txt; bin'),
        )
        .toBeVisible()
      await expect.soft(card(page, 'Paginação').getByText('20')).toBeVisible()
      await expect
        .soft(card(page, 'Modelo de Tabelas').getByText(t.name))
        .toBeVisible()
      await expect
        .soft(card(page, 'Histórico de ações').getByText('Habilitado'))
        .toHaveCount(3)
      await expect
        .soft(card(page, 'Servidor de Email').getByText('smtp.e2e.invalid'))
        .toBeVisible()
      await expect
        .soft(
          card(page, 'Logos do Sistema').getByAltText('Logo pequeno').first(),
        )
        .toBeVisible()
      await expect
        .soft(
          page.getByText('Imagem de Fundo do Login'),
          'modo leitura nao mostra a imagem de fundo (baixa)',
        )
        .toBeVisible()

      // Reopening shows the saved value; the e-mail password becomes a placeholder.
      await page.reload()
      let f2 = await edit(page, 'upload')
      await expect
        .soft(f2.getByLabel('Máximo de arquivos por upload', { exact: true }))
        .toHaveValue('2')
      await cancelBtn(page).click()
      f2 = await edit(page, 'paging')
      await expect
        .soft(f2.getByTestId('settings-pagination-select'))
        .toHaveText(/20/)
      await cancelBtn(page).click()
      f2 = await edit(page, 'email')
      await expect
        .soft(f2.getByLabel('Senha do e-mail', { exact: true }))
        .toHaveAttribute(
          'placeholder',
          'Configurada. Deixe em branco para manter',
        )
      await cancelBtn(page).click()

      // Effects: new pagination in lists without perPage; /tables/clone offers the template.
      await page.goto('/users')
      await expect.soft(page).toHaveURL(/perPage=20/)
      await page.goto('/tables/clone')
      // The template lives inside the Select (table-fields-clone.tsx:135-151): open before searching.
      await page.getByTestId('clone-model-select').click()
      await expect
        .soft(
          page.getByRole('option', { name: t.name }).first(),
          '/tables/clone nao oferece o modelo',
        )
        .toBeVisible({ timeout: 10_000 })
      await page.keyboard.press('Escape')
      // Logo in the sidebar (private area: sidebar-logo-link with the signed LOGO_LARGE_URL, sidebar.tsx:477-499).
      await page.goto('/tables')
      await expect
        .soft(
          page
            .getByTestId('sidebar-logo-link')
            .getByRole('img', { name: 'Logo' })
            .first(),
        )
        .toBeVisible()

      // Upload limits apply to the record's file field.
      await page.goto(`/tables/${t.slug}/row/new`)
      const up = page.getByTestId('file-upload-input').first()
      await expect(
        up,
        'formulario de registro sem campo de arquivo',
      ).toBeAttached({ timeout: 15_000 })
      await up.setInputFiles({
        name: 'grande.bin',
        mimeType: 'application/octet-stream',
        buffer: Buffer.alloc(6 * 1024 * 1024, 1),
      })
      await expect
        .soft(page.getByText('Arquivo grande demais').first())
        .toBeVisible()
      await up.setInputFiles(
        [1, 2, 3].map((i) => ({
          name: `a${i}.txt`,
          mimeType: 'text/plain',
          buffer: Buffer.from(`arquivo ${i}`),
        })),
      )
      await expect
        .soft(page.getByText('Máximo de 2 arquivos por envio').first())
        .toBeVisible()

      // Sign-in background (anonymous in the same workspace).
      const anon = await actorContext(browser, 'anon', env.ws.slug)
      try {
        await anon.page.goto('/')
        await expect
          .soft(
            anon.page
              .locator(
                'img[src*="login-background"], [style*="login-background"]',
              )
              .first(),
            'fundo do login nao aparece',
          )
          .toBeVisible({ timeout: 10_000 })
      } finally {
        await anon.context.close()
      }
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await env.restore()
      await env.W.put('/setting', {
        data: {
          EMAIL_PROVIDER_HOST: null,
          EMAIL_PROVIDER_PORT: null,
          EMAIL_PROVIDER_USER: null,
          EMAIL_PROVIDER_FROM: null,
          EMAIL_PROVIDER_PASSWORD: 'senha-smtp-e2e',
        },
      }).catch(() => null)
      await env.W.patch(`/tables/${t.slug}/archive`).catch(() => null)
      await env.W.delete(`/tables/${t.slug}`).catch(() => null)
    }
  })

  // One test per actor (playwright.dev/docs/test-parameterize).
  for (const key of ['registered', 'admin'] as const) {
    // covers: F-SET-003
    test(`SET-07 without MANAGE_SETTINGS (${key}): menu disappears and /settings redirects to /tables`, async ({
      browser,
      errors,
    }) => {
      const c = await actorContext(browser, key)
      try {
        const a = await api(key)
        const caps =
          (await ok<{ capabilities?: Array<string> }>(await a.get('/profile')))
            .capabilities ?? []
        await a.dispose()
        const has = caps.includes('MANAGE_SETTINGS')
        await c.page.goto('/tables')
        await expect(c.page.getByTestId('app-sidebar')).toBeVisible()
        await expect
          .soft(
            sidebarItem(c.page, 'Configurações'),
            `${key}: menu x capacidade`,
          )
          .toHaveCount(Number(has))
        await c.page.goto('/settings')
        await c.page.waitForLoadState('load')
        test.skip(has, `${key} tem MANAGE_SETTINGS: /settings abre para ele`)
        await c.page.waitForURL(/\/tables/)
        expect
          .soft(new URL(c.page.url()).pathname, `${key} abriu /settings`)
          .toBe('/tables')
      } finally {
        await c.context.close()
      }
      expect.soft(errors.unexpected()).toEqual([])
    })
  }
})
