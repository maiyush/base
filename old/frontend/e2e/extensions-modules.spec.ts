import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickIfVisible,
  countRequests,
  exerciseAlertDialog,
  exerciseDialogClose,
  expectToast,
  force500,
  reopenIfClosed,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { SYSTEM_NAME, uniq } from './support/env'
import {
  expectCollisionRenamed,
  openArea,
  publishLocalCatalog,
  setEnabled,
  withExtension,
} from './support/extensions'
import { typed } from './support/narrow'
import { allowRowNoise, drop } from './support/rows'
import { expect, test } from './support/test'

/**
 * MOD-01..04 (docs/USER-FLOWS.md 2.17) — modules at `/e/$package/$id`
 * (`src/routes/_private/e/-components/entry.tsx`): welcome, apps repository,
 * password vault and dashboard. Module enabled/disabled and restored in the `finally`.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ page }) => trackCoverageGaps(page))

// covers: F-EXT-005 F-MOD-001 F-MOD-002 F-MOD-003 F-MOD-004 F-MOD-005 F-MOD-006
test('MOD-01 core/welcome module: loads, shortcuts, disabled and unknown become 404', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  // The 404 screens below are triggered by the test (module disabled, unknown id and package).
  errors.allow({
    kind: 'error-screen',
    url: /\/e\/(core\/(welcome|nao-existe)|pacote-x\/y)$/,
  })
  // page.goto drops the previous page's socket.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  const api = await master()
  const restore = await withExtension(api, 'welcome')
  try {
    // Suspense loading ("Carregando modulo...") while the entry chunk downloads.
    await page.goto('/profile')
    await waitHydrated(page)
    await page.route(
      /extensions\/core\/modules\/welcome\/index\.tsx|\/assets\/welcome-[\w-]+\.js/,
      async (r) => {
        await new Promise((res) => setTimeout(res, 1500))
        await r.fallback()
      },
    )
    await page.evaluate(() => {
      window.history.pushState({}, '', '/e/core/welcome')
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }))
    })
    await expect
      .soft(page.getByRole('heading', { name: 'Carregando módulo…' }))
      .toBeVisible()
    const welcome = page.getByTestId('module-welcome')
    await expect(welcome).toBeVisible({ timeout: 30_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // The tab carries the module name (manifest "Boas-vindas"), not the generic "Modulo" (e/$package/$id/index.tsx head).
    await expect.soft(page).toHaveTitle(/^Boas-vindas/)
    await expect
      .soft(
        welcome.getByRole('heading', { name: `Bem-vindo ao ${SYSTEM_NAME}` }),
      )
      .toBeVisible()
    await expect
      .soft(welcome)
      .toContainText('Esta é uma página de boas-vindas oferecida pela extensão')
    await a11y('module-welcome')
    for (const [title, desc, footer] of [
      [
        'Tabelas',
        'Crie e gerencie tabelas dinâmicas com campos tipados.',
        'Ir para tabelas',
      ],
      [
        'Ferramentas',
        'Acesse ferramentas administrativas como Clonar Tabela.',
        'Ir para ferramentas',
      ],
      [
        'Extensões',
        'Ative ou desative plugins, módulos e ferramentas.',
        'Ir para extensões',
      ],
    ] as const) {
      const link = welcome.getByRole('link', { name: new RegExp(title) })
      await expect.soft(link).toContainText(desc)
      await expect.soft(link).toContainText(footer)
    }
    await welcome.getByRole('link', { name: /Tabelas/ }).click()
    // /tables redirects adding perPage/order-* to the search (tables/index.tsx beforeLoad).
    await expect.soft(page).toHaveURL(/\/tables(\?|$)/)
    await page.goBack()
    await welcome.getByRole('link', { name: /Ferramentas/ }).click()
    await expect.soft(page).toHaveURL(/\/tools$/)
    await page.goBack()
    await welcome.getByRole('link', { name: /Extensões/ }).click()
    await expect.soft(page).toHaveURL(/\/extensions$/)
    await page.goBack()
    await welcome.getByRole('link', { name: 'Menus > Criar' }).click()
    await expect.soft(page).toHaveURL(/\/menus\/new$/)

    // Disabled -> 404.
    await setEnabled(api, 'welcome', false)
    await page.goto('/e/core/welcome')
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('route-not-found-page'))
      .toBeVisible({ timeout: 20_000 })
    await expect.soft(page.getByText('Página não encontrada')).toBeVisible()
    await expect.soft(page).toHaveTitle(/^Página não encontrada/)
    await expect.soft(page.getByTestId('module-welcome')).toHaveCount(0)
    await setEnabled(api, 'welcome', true)

    // Unknown (id and package) -> 404 with "Voltar ao início".
    for (const url of ['/e/core/nao-existe', '/e/pacote-x/y']) {
      await page.goto(url)
      await waitHydrated(page)
      await expect
        .soft(page.getByTestId('route-not-found-page'), url)
        .toBeVisible({ timeout: 20_000 })
    }
    await page
      .getByRole('link', { name: 'Voltar ao início' })
      .or(page.getByRole('button', { name: 'Voltar ao início' }))
      .first()
      .click()
    await expect.soft(page).not.toHaveURL(/\/e\/pacote-x/)
  } finally {
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-MOD-001
test('MOD-01a module without a capability guard: registered opens /e/core/welcome', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/e/core/welcome')
    await waitHydrated(page)
    // The script asks to record what is seen: the module opens (only the _private authentication).
    await expect
      .soft(
        page.getByTestId('module-welcome'),
        'registered ve o modulo welcome',
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

type Menu = { _id: string }

// covers: F-MOD-007 F-MOD-008 F-MOD-010 F-MOD-011 F-MOD-012 F-MOD-013 F-MOD-014 F-MOD-015 F-MOD-016
// covers: F-MOD-017 F-MOD-018 F-MOD-020
test('MOD-02 apps repository: search, categories and install "Reserva de Salas" (renames the collision)', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'repository')
  const menusBefore = new Set(
    (await ok<Array<Menu>>(await api.get('/menu'))).map((m) => m._id),
  )
  const restoreCatalog = await publishLocalCatalog(api)
  // The app tables come prefixed with the app ("Salas - Salas", seed-repository-apps.mjs):
  // that name already existing makes the app come in as "Salas - Salas 2" ("Renomeadas...").
  const collision = await ok<{ slug: string }>(
    await api.post('/tables', {
      data: { name: 'Salas - Salas', style: 'LIST' },
    }),
  ).catch(() => null)
  let installed: Array<string> = []
  try {
    await page.goto('/profile')
    await waitHydrated(page)
    await page.route(
      (u) => u.pathname === '/e/core/repository/apps',
      async (r) => {
        await new Promise((res) => setTimeout(res, 1200))
        await r.fallback()
      },
    )
    await openArea(page, 'Repositório', 'module-repository')
    await expect
      .soft(
        page
          .locator(
            '[data-testid="module-repository"] svg.animate-spin, [data-testid="module-repository"] [role="status"]',
          )
          .first(),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    const mod = page.getByTestId('module-repository')
    await expect
      .soft(mod.getByRole('heading', { name: 'Repositório de Apps' }))
      .toBeVisible()
    await expect
      .soft(mod)
      .toContainText(
        'Aplicações prontas: instalar cria as tabelas do app, já relacionadas.',
      )
    const appCard = (name: string): Locator =>
      mod.locator('[data-slot="card"]', { hasText: name }).first()
    await expect(appCard('Reserva de Salas')).toBeVisible({ timeout: 60_000 })
    await a11y('module-repository')

    // Card: tables, version/author.
    const salas = appCard('Reserva de Salas')
    await expect.soft(salas).toContainText('3 tabelas')
    await expect
      .soft(salas)
      .toContainText('Salas · Reservas · Registros de Uso')
    await expect.soft(salas).toContainText(/v\d+\.\d+\.\d+ • /)
    await expect.soft(salas).toContainText('Produtividade')

    // Search and category.
    const search = mod.getByPlaceholder('Buscar app')
    await search.fill('reserva de sal')
    await expect.soft(mod.locator('[data-slot="card"]')).toHaveCount(1)
    await search.fill('zzz-nenhum-app')
    await expect.soft(mod.getByText('Nenhum app encontrado')).toBeVisible()
    await expect
      .soft(mod.getByText('Ajuste a busca ou escolha outra categoria.'))
      .toBeVisible()
    await search.fill('')
    // Category is a Select (it used to be ~20 buttons).
    await mod.getByRole('combobox', { name: 'Categoria' }).click()
    await page.getByRole('option', { name: 'Financeiro', exact: true }).click()
    await expect.soft(appCard('Contas a Pagar')).toBeVisible()
    await expect.soft(appCard('Reserva de Salas')).toHaveCount(0)
    await mod.getByRole('combobox', { name: 'Categoria' }).click()
    await page
      .getByRole('option', { name: 'Todas as categorias', exact: true })
      .click()
    await expect.soft(appCard('Reserva de Salas')).toBeVisible()

    // Dialog: Cancel, Esc and outside click before installing.
    // The title follows the state ("Instalar …?", "Instalando …", "… instalado",
    // install-dialog.tsx): the dialog is found by the app name, present in all of them.
    const dlg = page.getByRole('dialog', { name: /Reserva de Salas/ })
    const open = async (): Promise<void> => {
      await appCard('Reserva de Salas')
        .getByRole('button', { name: 'Instalar' })
        .click()
      await expect(dlg).toBeVisible()
    }
    await open()
    await expect
      .soft(dlg)
      .toContainText(
        'As tabelas abaixo serão criadas nesta instalação, com os relacionamentos entre elas já ligados.',
      )
    await expect
      .soft(dlg)
      .toContainText(
        'Se já existir uma tabela com o mesmo nome, a nova entra renomeada',
      )
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, open, 'Instalar Reserva de Salas?')

    // Install.
    await open()
    const res = waitApi(
      page,
      'POST',
      /\/e\/core\/repository\/install$/,
      180_000,
    )
    await dlg.getByRole('button', { name: 'Instalar', exact: true }).click()
    await expect
      .soft(
        dlg.getByRole('button', { name: 'Instalar', exact: true }),
        'botao some depois do clique (sem duplo envio)',
      )
      .toHaveCount(0)
    await expect
      .soft(dlg)
      .toContainText('Instalando o app. Não feche esta janela.')
    await expect
      .soft(dlg.getByRole('button', { name: 'Fechar' }).last())
      .toBeEnabled()
    const r = await res
    expect(r.status()).toBeLessThan(300)
    const reqBody = typed<{ appId: string; jobId: string }>(
      r.request().postDataJSON(),
    )
    // The id is the one of the `apps` row the local catalog just published.
    expect.soft(reqBody.appId).toMatch(/^[0-9a-f]{24}$/)
    expect.soft(reqBody.jobId).toMatch(/^[0-9a-f-]{36}$/)
    const result = typed<{
      tables: Array<{ slug: string; name: string }>
      renamed: Array<{ from: string; to: string }>
    }>(await r.json())
    installed = result.tables.map((t) => t.slug)
    await expectToast(page, 'success', 'Reserva de Salas instalado.')
    await expect
      .soft(dlg)
      .toContainText('Reserva de Salas está pronto para uso.')
    await expect
      .soft(dlg)
      .toContainText(`${result.tables.length} tabelas criadas.`)
    await expectCollisionRenamed(dlg, collision)
    await dlg.getByRole('button', { name: 'Concluir' }).click()
    await expect.soft(dlg).toBeHidden()

    // The app tables show on /tables.
    await page.goto(`/tables?name=${encodeURIComponent('Reservas')}`)
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByTestId('tables-table')
          .getByRole('row')
          .filter({ hasText: 'Reservas' })
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    for (const slug of installed) await drop(api, slug)
    // `drop` ignores the collision the API never got to create.
    await drop(api, collision?.slug)
    const menusAfter = await ok<Array<Menu>>(await api.get('/menu')).catch(
      (): Array<Menu> => [],
    )
    const extra = menusAfter
      .map((m) => m._id)
      .filter((id) => !menusBefore.has(id))
    for (const id of extra) {
      await api.patch(`/menu/${id}/archive`).catch(() => null)
      await api
        .delete('/menu/bulk-delete', { data: { ids: [id] } })
        .catch(() => null)
    }
    await restoreCatalog()
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-MOD-009 F-MOD-012 F-MOD-014 F-MOD-019
test('MOD-02a catalog unavailable, empty, install without capability and install failure', async ({
  page,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'http', status: 500, url: /\/e\/core\/repository\// })
  errors.allow({ kind: 'toast-error' })
  const api = await master()
  const restore = await withExtension(api, 'repository')
  try {
    // Down: "Catálogo indisponível" + "Tentar de novo" (React Query retries 3x).
    await force500(page, /\/e\/core\/repository\/apps$/, 'GET')
    await page.goto('/e/core/repository')
    await waitHydrated(page)
    const mod = page.getByTestId('module-repository')
    await expect(mod.getByText('Catálogo indisponível')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(mod.getByText('Erro forçado pelo teste')).toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page.route(/\/e\/core\/repository\/apps$/, (r) =>
      r.fulfill({ json: [] }),
    )
    await mod.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect
      .soft(mod.getByText('Nenhum app encontrado'))
      .toBeVisible({ timeout: 20_000 })
    await expect
      .soft(
        mod.getByText(
          'O repositório configurado ainda não publicou nenhum app.',
        ),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Install failure: "A instalacao nao foi concluida." dialog without retrying.
    const app = {
      id: 'e2e-falha',
      name: 'App Falha E2E',
      description: 'App simulado',
      category: 'Teste',
      version: '1.0.0',
      author: 'E2E',
      tables: ['Uma'],
      fileUrl: 'https://example.invalid/x.json',
      // Apps without `installable` (method code) are hidden behind "Mostrar indisponíveis".
      installable: true,
    }
    await page.route(/\/e\/core\/repository\/apps$/, (r) =>
      r.fulfill({ json: [app] }),
    )
    await force500(page, /\/e\/core\/repository\/install$/, 'POST')
    await page.reload()
    await waitHydrated(page)
    await mod.getByRole('button', { name: 'Instalar' }).click()
    const dlg = page.getByRole('dialog', { name: /App Falha E2E/ })
    await dlg.getByRole('button', { name: 'Instalar', exact: true }).click()
    // The dialog title follows the state (install-dialog.tsx, `repository_install_failed_title`),
    // so after the failure its accessible name is no longer "Instalar ...?".
    const failedDlg = page.getByRole('dialog', {
      name: 'Falha ao instalar App Falha E2E',
    })
    await expect
      .soft(failedDlg)
      .toContainText('A instalação não foi concluída.')
    await expect
      .soft(failedDlg.getByRole('button', { name: 'Fechar' }).last())
      .toBeVisible()
    await expect
      .soft(failedDlg.getByRole('button', { name: /Tentar/ }))
      .toHaveCount(0)
    await failedDlg.getByRole('button', { name: 'Fechar' }).last().click()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Without USE_TABLE_IMPORT_EXPORT: the card shows a disabled "Indisponível" button (app-card.tsx,
    // `focusableWhenDisabled`) and the reason is in its Tooltip, not in a `title`; the capability is
    // named "Importar e exportar tabela" (`repository_requires_import_export`).
    const ctx = await browser.newContext({ storageState: statePath('manager') })
    const p2 = await ctx.newPage()
    await p2.route(/\/e\/core\/repository\/apps$/, (r) =>
      r.fulfill({ json: [app] }),
    )
    await p2.goto('/e/core/repository')
    await waitHydrated(p2)
    const mod2 = p2.getByTestId('module-repository')
    await expect
      .soft(mod2.getByRole('button', { name: 'Instalar' }))
      .toHaveCount(0)
    const btn = mod2.getByRole('button', { name: 'Indisponível' })
    await expect.soft(btn).toBeDisabled({ timeout: 30_000 })
    await btn.hover()
    await expect
      .soft(
        p2.locator('[data-slot="tooltip-content"]', {
          hasText: 'Requer a capacidade Importar e exportar tabela',
        }),
      )
      .toBeVisible()
    await ctx.close()
  } finally {
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

type Channel = { _id: string; name: string }

// covers: F-MOD-027 F-MOD-028 F-MOD-029 F-MOD-030 F-MOD-031 F-MOD-032 F-MOD-033 F-MOD-034 F-MOD-035
// covers: F-MOD-036 F-MOD-037 F-MOD-038 F-MOD-039 F-MOD-040 F-MOD-041 F-MOD-042 F-MOD-043 F-MOD-044
// covers: F-MOD-045 F-MOD-046 F-MOD-047 F-MOD-048 F-MOD-049 F-MOD-050 F-MOD-051 F-MOD-052 F-MOD-053
// covers: F-MOD-054 F-MOD-055
test('MOD-03 password vault: channel, password, reveal/copy, edit and delete', async ({
  page,
  context,
  errors,
  a11y,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  errors.allow({
    kind: 'toast-error',
    text: /Informe o nome do canal|Informe o título|Informe a senha|Erro ao criar senha/,
  })
  errors.allow({ kind: 'http', status: 422, url: /\/e\/apps\/passwords\// })
  errors.allow({ kind: 'http', status: 400, url: /\/e\/apps\/passwords\// })
  // Reveal, copy and edit each read the entry with the secret on the click (`passwordEntryQueryOptions`,
  // gcTime/staleTime 0 on purpose: the secret never stays in the cache), so clicking them one after
  // the other repeats the GET of the same entry within a second.
  errors.allow({
    kind: 'dup-request',
    url: /\/e\/apps\/passwords\/channels\/[^/]+\/entries\/[^/]+$/,
  })
  const api = await master()
  const restore = await withExtension(api, 'passwords')
  const channelName = uniq('Canal E2E ')
  const secret = `Seg${uniq()}!x`
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/e/apps/passwords')
    await waitHydrated(page)
    const mod = page.getByTestId('module-passwords')
    await expect(mod).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(mod.getByRole('heading', { name: 'Senhas' }))
      .toBeVisible()
    await expect.soft(mod.getByText('Canais', { exact: true })).toBeVisible()
    await a11y('module-passwords')

    // "Novo canal" dialog: Cancelar/Esc/outside; empty -> toast.
    const dlg = page.getByRole('dialog', { name: 'Novo canal' })
    const openNew = async (): Promise<void> => {
      await mod.getByRole('button', { name: 'Novo', exact: true }).click()
      await expect(dlg).toBeVisible()
    }
    await openNew()
    await expect
      .soft(dlg)
      .toContainText('Canais agrupam senhas e controlam quem tem acesso.')
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, openNew, 'Novo canal')
    await openNew()
    await expect.soft(dlg.locator('#channel-name')).toBeFocused()
    await dlg.locator('#channel-name').fill('   ')
    await dlg.getByRole('button', { name: 'Criar canal' }).click()
    await expect
      .soft(
        dlg.locator('[data-slot="field-error"]', { hasText: /^Informe/ }),
        'erro no campo, nao mais toast',
      )
      .toBeVisible()
    await expect(dlg).toBeVisible()

    await dlg.getByLabel('Nome').fill(channelName)
    await dlg.getByLabel('Descrição').fill('Canal do teste E2E')
    const priv = dlg.locator('#channel-private')
    await expect.soft(priv, 'Canal privado nasce ligado').toBeChecked()
    await expect
      .soft(dlg)
      .toContainText(
        'Privado: só membros veem. Público: qualquer usuário autenticado pode visualizar.',
      )
    // The id sits on the Switch hidden <input> (Base UI): click through the label, which toggles the input.
    const privLabel = dlg.getByText('Canal privado', { exact: true })
    await privLabel.click()
    await expect.soft(priv).not.toBeChecked()
    await privLabel.click()
    await expect.soft(priv).toBeChecked()
    const members = dlg.locator('#channel-members')
    await members.fill('Editor Tabela')
    const opt = page.getByRole('option', { name: /Editor Tabela/ }).first()
    await expect.soft(opt).toBeVisible({ timeout: 15_000 })
    await clickIfVisible(opt)
    // Closes the combobox list by clicking the title (Esc would close the dialog too).
    await dlg.getByRole('heading', { name: 'Novo canal' }).click()
    await expect
      .soft(page.getByRole('option', { name: /Editor Tabela/ }))
      .toHaveCount(0)
    await reopenIfClosed(dlg, async () => {
      await openNew()
      await dlg.getByLabel('Nome').fill(channelName)
    })
    await expect
      .soft(dlg)
      .toContainText(
        'Membros podem ver e editar as senhas do canal. Você (dono) já tem acesso total.',
      )
    const created = waitApi(page, 'POST', /\/e\/apps\/passwords\/channels$/)
    await dlg.getByRole('button', { name: 'Criar canal' }).click()
    const cr = await created
    expect(cr.status()).toBeLessThan(300)
    expect
      .soft(cr.request().postDataJSON())
      .toMatchObject({ name: channelName, private: true })
    await expectToast(page, 'success', 'Canal criado')
    await expect.soft(dlg, 'dialog fecha depois de criar o canal').toBeHidden()
    // If the dialog stayed open (finding above), close it with Cancelar to continue the flow.
    await clickIfVisible(dlg.getByRole('button', { name: 'Cancelar' }))

    // Selects the channel (click) and the header shows name/description.
    const item = mod.locator('[aria-current]', { hasText: channelName }).first()
    await item.click()
    await expect.soft(item).toHaveAttribute('aria-current', 'true')
    await expect
      .soft(mod.getByRole('heading', { name: channelName }))
      .toBeVisible()
    await expect.soft(mod.getByText('Nenhuma senha neste canal')).toBeVisible()
    await expect
      .soft(
        mod.getByText(
          'Adicione a primeira senha; ela será criptografada no banco.',
        ),
      )
      .toBeVisible()

    // New password: empty -> toasts; generate a strong password; reveal; create.
    const edlg = page.getByRole('dialog', { name: 'Nova senha' })
    const openEntry = async (): Promise<void> => {
      await mod.getByRole('button', { name: 'Nova senha' }).click()
      await expect(edlg).toBeVisible()
    }
    await exerciseDialogClose(page, openEntry, 'Nova senha')
    await openEntry()
    await expect
      .soft(edlg)
      .toContainText('O segredo é criptografado antes de ser salvo no banco.')
    await edlg.getByRole('button', { name: 'Criar senha' }).click()
    await expect
      .soft(
        edlg.locator('[data-slot="field-error"]', {
          hasText: 'Informe o título',
        }),
      )
      .toBeVisible()
    await edlg.getByLabel('Título').fill('AWS E2E')
    await edlg.getByRole('button', { name: 'Criar senha' }).click()
    await expect
      .soft(
        edlg.locator('[data-slot="field-error"]', {
          hasText: 'Informe o segredo',
        }),
      )
      .toBeVisible()
    await edlg.getByLabel('Usuário / login').fill('root-e2e')
    await edlg.getByLabel('URL').fill('javascript:alert(1)')
    await edlg.locator('#entry-secret').fill('x')
    await edlg.getByRole('button', { name: 'Gerar senha forte' }).click()
    const generated = await edlg.locator('#entry-secret').inputValue()
    expect.soft(generated).toHaveLength(20)
    await expect
      .soft(edlg.locator('#entry-secret'), 'gerar revela o campo')
      .toHaveAttribute('type', 'text')
    await edlg.getByRole('button', { name: 'Ocultar' }).click()
    await expect
      .soft(edlg.locator('#entry-secret'))
      .toHaveAttribute('type', 'password')
    await edlg.locator('#entry-secret').fill(secret)
    await edlg.getByLabel('Anotações').fill('Nota secreta E2E')
    // javascript: URL -> the form rejects it (safeHref) before reaching the API.
    const posted = countRequests(
      page,
      'POST',
      /\/e\/apps\/passwords\/channels\/[^/]+\/entries$/,
    )
    await edlg.getByRole('button', { name: 'Criar senha' }).click()
    await expect
      .soft(
        edlg.locator('[data-slot="field-error"]', {
          // `tel:` left the allowed set (commit 582826af7): the rule says http, https or mailto.
          hasText: 'Informe um endereço http, https ou mailto',
        }),
      )
      .toBeVisible()
    expect.soft(posted(), 'URL javascript: nao vai para a API').toBe(0)
    await edlg.getByLabel('URL').fill('https://aws.example.com')
    const good = waitApi(
      page,
      'POST',
      /\/e\/apps\/passwords\/channels\/[^/]+\/entries$/,
    )
    await edlg.getByRole('button', { name: 'Criar senha' }).click()
    expect((await good).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Senha criada')
    await expect.soft(edlg, 'dialog fecha depois de criar a senha').toBeHidden()
    await clickIfVisible(edlg.getByRole('button', { name: 'Cancelar' }))

    // List: mask; secret out of the DOM until Revelar.
    const table = mod.getByRole('table')
    await expect(table.getByRole('cell', { name: /AWS E2E/ })).toBeVisible()
    for (const col of ['Título', 'Usuário', 'Senha', 'URL', 'Atualizado'])
      await expect
        .soft(table.getByRole('columnheader', { name: col, exact: true }))
        .toBeVisible()
    expect
      .soft(await page.content(), 'segredo no HTML antes de Revelar')
      .not.toContain(secret)
    await expect.soft(table.getByText('••••••••••••').first()).toBeVisible()
    await table.getByRole('button', { name: 'Revelar' }).first().click()
    await expect.soft(table.getByText(secret)).toBeVisible()
    await table.getByRole('button', { name: 'Ocultar' }).first().click()
    await table.getByRole('button', { name: 'Copiar senha' }).first().click()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: /Senha copiad[oa]/ }),
      )
      .toBeVisible()
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe(secret)
    await table.getByRole('button', { name: 'Copiar usuário' }).first().click()
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe('root-e2e')
    // The password was created with a URL (https://aws.example.com, above): the list shows the link.
    const link = table.getByRole('link').first()
    await expect.soft(link).toHaveAttribute('target', '_blank')
    await expect.soft(link).toHaveAttribute('rel', 'noopener noreferrer')

    // Cards view persists in localStorage.
    await mod.getByRole('button', { name: 'Cards' }).click()
    await expect.soft(mod.getByText(/^Por .+ · /).first()).toBeVisible()
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:passwords-view:v1'),
        ),
      )
      .toBe('cards')
    await page.reload()
    await waitHydrated(page)
    await mod
      .locator('[aria-current]', { hasText: channelName })
      .first()
      .press('Enter')
    await expect
      .soft(mod.getByText('Nota secreta E2E'))
      .toBeVisible({ timeout: 20_000 })
    await mod.getByRole('button', { name: 'Lista (tabela)' }).click()

    // Edit password.
    const edit = page.getByRole('dialog', { name: 'Editar senha' })
    const openEdit = async (): Promise<void> => {
      await mod.getByRole('button', { name: 'Editar' }).first().click()
      await expect(edit).toBeVisible()
    }
    await exerciseDialogClose(page, openEdit, 'Editar senha')
    await openEdit()
    await expect.soft(edit.getByLabel('Título')).toHaveValue('AWS E2E')
    await edit.getByLabel('Título').fill('AWS E2E 2')
    await edit.getByRole('button', { name: 'Salvar' }).click()
    await expectToast(page, 'success', 'Senha atualizada')
    await expect
      .soft(edit, 'dialog fecha depois de salvar a senha')
      .toBeHidden()
    await clickIfVisible(edit.getByRole('button', { name: 'Cancelar' }))
    await expect
      .soft(mod.getByRole('table').getByText('AWS E2E 2'))
      .toBeVisible()

    // Edit channel (owner menu).
    const channelItem = mod
      .locator('[aria-current]', { hasText: channelName })
      .first()
    const cedit = page.getByRole('dialog', { name: 'Editar canal' })
    const openCedit = async (): Promise<void> => {
      await channelItem.hover()
      await channelItem.getByRole('button', { name: 'Ações do canal' }).click()
      await page.getByRole('menuitem', { name: 'Editar' }).click()
      await expect(cedit).toBeVisible()
    }
    await exerciseDialogClose(page, openCedit, 'Editar canal')
    await openCedit()
    await expect.soft(cedit.getByLabel('Nome')).toHaveValue(channelName)
    await cedit.getByLabel('Descrição').fill('Descricao editada')
    await cedit.getByRole('button', { name: 'Salvar' }).click()
    await expectToast(page, 'success', 'Canal atualizado')
    await expect
      .soft(cedit, 'dialog fecha depois de salvar o canal')
      .toBeHidden()
    await clickIfVisible(cedit.getByRole('button', { name: 'Cancelar' }))

    // Delete password (AlertDialog: Esc/outside do not close).
    const openDelEntry = async (): Promise<void> => {
      await mod.getByRole('button', { name: 'Excluir' }).first().click()
    }
    const a = await exerciseAlertDialog(
      page,
      openDelEntry,
      'Excluir a senha "AWS E2E 2"?',
      { leaveOpen: true },
    )
    await expect.soft(a).toContainText('Esta ação não pode ser desfeita.')
    await a.getByRole('button', { name: 'Excluir' }).click()
    await expectToast(page, 'success', 'Senha excluída')

    // Delete channel.
    const openDelChannel = async (): Promise<void> => {
      await channelItem.hover()
      await channelItem.getByRole('button', { name: 'Ações do canal' }).click()
      await page.getByRole('menuitem', { name: 'Excluir' }).click()
    }
    const c = await exerciseAlertDialog(
      page,
      openDelChannel,
      `Excluir o canal "${channelName}"?`,
      { leaveOpen: true },
    )
    await expect
      .soft(c)
      .toContainText('TODAS as senhas do canal serão excluídas.')
    await c.getByRole('button', { name: 'Excluir' }).click()
    await expectToast(page, 'success', 'Canal excluído')
    await expect
      .soft(mod.locator('[aria-current]', { hasText: channelName }))
      .toHaveCount(0)
  } finally {
    const list = await ok<Array<Channel>>(
      await api.get('/e/apps/passwords/channels'),
    ).catch((): Array<Channel> => [])
    for (const ch of list.filter((x) => x.name === channelName))
      await api.delete(`/e/apps/passwords/channels/${ch._id}`).catch(() => null)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-MOD-027 F-MOD-028 F-MOD-029
test('MOD-03a vault without the USE_PASSWORD_VAULT capability: access error; empty list and error with "Tentar novamente"', async ({
  page,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'http', status: 403, url: /\/e\/apps\/passwords\// })
  errors.allow({ kind: 'http', status: 500, url: /\/e\/apps\/passwords\// })
  // The LoadError of the forced 500 is the goal of the step: the "Houve um problema" screen is expected.
  errors.allow({ kind: 'error-screen', text: /Houve um problema/ })
  const api = await master()
  const restore = await withExtension(api, 'passwords')
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  try {
    const p = await ctx.newPage()
    await p.goto('/e/apps/passwords')
    await waitHydrated(p)
    await expect
      .soft(
        p.getByTestId('load-error-page'),
        'sem USE_PASSWORD_VAULT: LoadError',
      )
      .toBeVisible({ timeout: 40_000 })

    await page.route(/\/e\/apps\/passwords\/channels$/, (r) =>
      r.fulfill({ json: [] }),
    )
    await page.goto('/e/apps/passwords')
    await waitHydrated(page)
    const mod = page.getByTestId('module-passwords')
    await expect
      .soft(
        mod.getByText('Nenhum canal ainda. Crie o primeiro cofre de senhas.'),
      )
      .toBeVisible({ timeout: 20_000 })
    await expect
      .soft(mod.getByText('Selecione ou crie um canal para começar.'))
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await force500(page, /\/e\/apps\/passwords\/channels$/, 'GET')
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('load-error-page'))
      .toBeVisible({ timeout: 40_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page
      .getByTestId('load-error-page')
      .getByRole('button', { name: 'Tentar novamente' })
      .click()
    await expect
      .soft(mod.getByText('Canais', { exact: true }))
      .toBeVisible({ timeout: 20_000 })
  } finally {
    await ctx.close()
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

type Stats = {
  totals: {
    tables: number
    users: number
    records: number
    activeUsers: number
  }
}

// covers: F-MOD-021 F-MOD-022 F-MOD-023 F-MOD-024 F-MOD-025 F-MOD-026
test('MOD-04 apps dashboard: numbers match the API; loading, error and empty', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  errors.allow({
    kind: 'http',
    status: 500,
    url: /\/e\/apps\/dashboard\/stats/,
  })
  // The LoadError of the forced 500 is the goal of the step: the "Houve um problema" screen is expected.
  errors.allow({ kind: 'error-screen', text: /Houve um problema/ })
  const api = await master()
  const restore = await withExtension(api, 'dashboard')
  try {
    await page.route(/\/e\/apps\/dashboard\/stats/, async (r) => {
      await new Promise((res) => setTimeout(res, 1500))
      await r.fallback()
    })
    await page.goto('/e/apps/dashboard')
    await waitHydrated(page)
    const mod = page.getByTestId('module-dashboard')
    await expect(mod).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(mod.locator('[data-slot="skeleton"]').first())
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    const stats = await ok<Stats>(await api.get('/e/apps/dashboard/stats'))
    await expect(page.getByTestId('stat-card-Total de Tabelas')).toContainText(
      String(stats.totals.tables),
      { timeout: 20_000 },
    )
    await expect
      .soft(page.getByTestId('stat-card-Total de Usuários'))
      .toContainText(String(stats.totals.users))
    await expect
      .soft(page.getByTestId('stat-card-Total de Registros'))
      .toContainText(String(stats.totals.records))
    await expect
      .soft(page.getByTestId('stat-card-Usuários Ativos'))
      .toContainText(String(stats.totals.activeUsers))
    const pct = Math.round(
      (stats.totals.activeUsers / stats.totals.users) * 100,
    )
    await expect
      .soft(page.getByTestId('stat-card-Usuários Ativos'))
      .toContainText(`${pct}% do total`)
    await expect
      .soft(page.getByTestId('chart-tables'))
      .toContainText('Tabelas Criadas por Mês')
    await expect
      .soft(page.getByTestId('chart-users'))
      .toContainText('Usuários por Status')
    await expect
      .soft(page.getByTestId('recent-activity'))
      .toContainText('Atividades Recentes')
    await expect
      .soft(page.getByTestId('recent-activity'))
      .toContainText(/há |atrás|agora/)
    await a11y('module-dashboard')

    // Empty activities.
    await page.route(/\/e\/apps\/dashboard\/stats/, (r) =>
      r.fulfill({ json: { ...stats, recentActivity: [] } }),
    )
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page.getByText(
          'Nenhuma atividade recente. As ações em tabelas e registros aparecem aqui.',
        ),
      )
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Error -> LoadError with "Tentar novamente".
    await force500(page, /\/e\/apps\/dashboard\/stats/, 'GET')
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('load-error-page'))
      .toBeVisible({ timeout: 40_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page
      .getByTestId('load-error-page')
      .getByRole('button', { name: 'Tentar novamente' })
      .click()
    await expect
      .soft(page.getByTestId('stat-card-Total de Tabelas'))
      .toBeVisible({ timeout: 20_000 })
  } finally {
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
