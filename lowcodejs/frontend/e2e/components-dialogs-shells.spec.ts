import { statePath } from './support/actors'
import {
  createTempMenu,
  createTempUser,
  destroyMenu,
  destroyUser,
} from './support/admin'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  captchaAnswerOf,
  clientNav,
  gotoMenus,
  parsesAsJson,
  pickCombobox,
  rowAction,
  rowWith,
  toast,
  waitApi,
} from './support/base-ui'
import { WS_A, uniq } from './support/env'
import { scopeExtension } from './support/extensions'
import { allowEditorNoise, drop } from './support/rich-editor'
import { scratch } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * CMP-07..11 — generic dialogs and shells (`components/common/{confirm-dialog,action-dialog,
 * permanent-delete-confirm-dialog,bulk-action-bar,form-shell,page-shell,meta-row,stat-card,
 * extension-slot}`). Map: 10.8 to 10.14. Surface: disposable menus and users.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

const PREFIX = 'E2E F'

// covers: F-CMP-006 F-CMP-007 F-CMP-008 F-CMP-003 F-CMP-004 F-CMP-005 F-CMP-009 F-CMP-010 F-CMP-011 F-CMP-012
// covers: F-CMP-013 F-CMP-014 F-CMP-015 F-CMP-016 F-CMP-001 F-CMP-002
test('CMP-07 ActionDialog (error keeps it open, success invalidates and navigates) and PermanentDelete (captcha, new question, count warning)', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  errors.allow({ kind: 'http', status: 500, url: /\/menu\/[^/]+\/archive$/ })
  errors.allow({
    kind: 'toast-error',
    text: /Erro ao enviar menu para lixeira|Erro forçado/,
  })
  const api = await master()
  const tag = uniq('')
  const m1 = await createTempMenu(api, { name: `${PREFIX} ${tag} Um` })
  try {
    await gotoMenus(page, tag)
    // ActionDialog: structure (ConfirmDialog), destructive by default.
    await rowAction(page, rowWith(page, m1.name), 'Enviar para lixeira')
    const d = page.getByTestId('trash-menu-dialog')
    await expect(d).toBeVisible()
    await expect.soft(d).toHaveAttribute('role', 'alertdialog')
    await expect
      .soft(d.locator('[data-slot="confirm-dialog-title"]'))
      // The title names the menu (menus_menu_actions_cell_move_menu_trash).
      .toHaveText(`Enviar o menu ${m1.name} para a lixeira?`)
    const confirm = page.getByTestId('trash-menu-confirm-btn')
    await expect
      .soft(confirm)
      .toHaveAttribute('data-slot', 'confirm-dialog-confirm')
    await expect
      .soft(confirm, 'ActionDialog destrutivo por padrao')
      .toHaveClass(/destructive/)
    await expect
      .soft(d.getByRole('button', { name: 'Cancelar' }))
      .toHaveAttribute('data-slot', 'confirm-dialog-cancel')
    // Outside click does not close; Esc closes (cancels), the Base UI default.
    await page.mouse.click(3, 3)
    // A dismiss flips the popup to `data-closed` inside the click handler: readable right away.
    await expect
      .soft(d, 'clique fora fechou o alert-dialog')
      .not.toHaveAttribute('data-closed')
    await expect.soft(d, 'clique fora fechou o alert-dialog').toBeVisible()
    await page.keyboard.press('Escape')
    await expect.soft(d, 'Esc nao fechou o alert-dialog').toBeHidden()
    // Reopens to check Cancel.
    await rowAction(page, rowWith(page, m1.name), 'Enviar para lixeira')
    await expect(d).toBeVisible()
    await d.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(d, 'Cancelar fecha o alert-dialog').toBeHidden()
    // Error: error toast and the alert stays open; confirm becomes a spinner while pending.
    await page.route(
      (u) => new RegExp(`/menu/${m1._id}/archive$`).test(u.pathname),
      async (route) => {
        await new Promise((r) => setTimeout(r, 1_200))
        await route.fulfill({
          status: 500,
          json: {
            message: 'Erro forçado pelo teste',
            status: 500,
            code: 'E2E_FORCED',
          },
        })
      },
    )
    await rowAction(page, rowWith(page, m1.name), 'Enviar para lixeira')
    await expect(d).toBeVisible()
    await confirm.click()
    await expect
      .soft(confirm, 'confirmar desabilitado enquanto pendente')
      .toBeDisabled()
    await expect
      .soft(
        d.getByRole('button', { name: 'Cancelar' }),
        'Cancelar nunca desabilita',
      )
      .toBeEnabled()
    await expect
      .soft(toast(page, 'error').first())
      .toBeVisible({ timeout: 20_000 })
    await expect.soft(d, 'em erro o ActionDialog continua aberto').toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // Success: toast, closes and the row leaves. FE-097 (85c93a060): sending from the row no longer
    // navigates (it went to /menus?page=1&perPage=50 and lost the filter): the URL keeps the search.
    const tr = waitApi(page, 'PATCH', new RegExp(`/menu/${m1._id}/archive$`))
    await confirm.click()
    expect.soft((await tr).status()).toBeLessThan(300)
    await expect
      .soft(toast(page, 'success', 'Menu enviado para lixeira.').first())
      .toBeVisible()
    await expect.soft(d).toBeHidden()
    await expect
      .soft(page)
      .toHaveURL(
        (u) => u.pathname === '/menus' && u.searchParams.get('search') === tag,
      )

    // PermanentDelete: warning, question, confirm disabled until the right answer.
    await gotoMenus(page, tag, '&trashed=true&perPage=50')
    await rowAction(page, rowWith(page, m1.name), 'Excluir permanentemente')
    const pd = alertDialog(page, /Excluir o menu .* permanentemente/)
    await expect(pd).toBeVisible()
    await expect
      .soft(pd.locator('[data-slot="permanent-delete-header"]'))
      .toBeVisible()
    const warn = pd.locator('[data-slot="permanent-delete-warning"]')
    await expect.soft(warn).toContainText('Esta ação não pode ser desfeita.')
    await expect
      .soft(warn)
      .toContainText('1 item será excluído permanentemente.')
    const label = pd.locator('label[for="permanent-delete-captcha"]')
    await expect
      .soft(label)
      .toHaveText(
        /^Para confirmar, responda: Quanto é \d \+ \d\?$|^Para confirmar, responda: Quanto é \d - \d\?$/,
      )
    const input = pd.locator('#permanent-delete-captcha')
    // Base UI NumberField renders type="text" + inputmode="numeric" (d8649b721,
    // permanent-delete-parts.tsx), not type="number".
    await expect.soft(input).toHaveAttribute('inputmode', 'numeric')
    await expect.soft(input).toHaveAttribute('placeholder', 'Digite a resposta')
    const del = page.getByTestId('permanent-delete-confirm')
    await expect.soft(del).toBeDisabled()
    await expect.soft(del).toHaveClass(/destructive/)
    // Wrong answer: no message, stays disabled; Enter does not confirm.
    const ans = await captchaAnswerOf(pd)
    await input.fill(String(ans + 1))
    await expect.soft(del).toBeDisabled()
    await expect.soft(pd.locator('[data-slot="field-error"]')).toHaveCount(0)
    // Accepts a leading zero (Number("07") === 7).
    await input.fill(`0${ans}`)
    await expect.soft(del, 'resposta "0N" e aceita').toBeEnabled()
    await page.keyboard.press('Enter')
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(300)
    await expect.soft(pd, 'Enter nao confirma (nao ha form)').toBeVisible()
    // "Gerar nova pergunta" clears the answer.
    await pd.getByRole('button', { name: 'Gerar nova pergunta' }).click()
    await expect.soft(input).toHaveValue('')
    await expect.soft(del).toBeDisabled()
    // Cancel (default test-id) closes; reopening brings a new question (state unmounts).
    await expect
      .soft(page.getByTestId('permanent-delete-cancel'))
      .toHaveText('Cancelar')
    await page.getByTestId('permanent-delete-cancel').click()
    await expect.soft(pd).toBeHidden()
    await rowAction(page, rowWith(page, m1.name), 'Excluir permanentemente')
    await expect(pd).toBeVisible()
    await expect.soft(input).toHaveValue('')
    await input.fill(String(await captchaAnswerOf(pd)))
    const dr = waitApi(page, 'DELETE', /\/menu\/bulk-delete$/)
    await del.click()
    expect.soft((await dr).request().postDataJSON()).toEqual({ ids: [m1._id] })
    await expect
      .soft(toast(page, 'success', 'Menu excluído permanentemente.').first())
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await destroyMenu(api, m1._id)
  }
})

// covers: F-CMP-017 F-CMP-018 F-CMP-019 F-CMP-020 F-CMP-021 F-CMP-022 F-CMP-010 F-DT-023
test('CMP-08 BulkActionBar on users: count, clear selection, trash, change status, restore and delete (trash + MASTER)', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const tag = uniq('bulkf').toLowerCase()
  const u1 = await createTempUser(api, tag)
  const u2 = await createTempUser(api, tag)
  try {
    const goto = async (extra = ''): Promise<void> => {
      await page.goto(`/users?search=${tag}${extra}`)
      await waitHydrated(page)
      await expect(page.getByTestId('data-table')).toBeVisible({
        timeout: 30_000,
      })
      await expect(
        page.getByTestId('data-table').getByText(u1.email),
      ).toBeVisible({ timeout: 30_000 })
    }
    await goto()
    const bar = page.locator('[data-slot="bulk-action-bar"]')
    await expect.soft(bar).toHaveCount(0)
    await page
      .getByRole('checkbox', { name: 'Selecionar usuário' })
      .first()
      .click()
    await expect.soft(bar.getByText('1 item selecionado')).toBeVisible()
    await expect
      .soft(page.getByTestId('table-row-0'))
      .toHaveAttribute('data-state', 'selected')
    await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
    await expect.soft(bar.getByText('2 itens selecionados')).toBeVisible()
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-trash"]'))
      .toHaveText(/Enviar para lixeira/)
    await expect
      .soft(
        page.getByTestId('bulk-user-status-btn'),
        'extra "Alterar status" fora da lixeira',
      )
      .toBeVisible()
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-restore"]'))
      .toHaveCount(0)
    await bar.getByRole('button', { name: 'Limpar seleção' }).click()
    await expect.soft(bar).toHaveCount(0)
    // Bulk trash.
    await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
    await bar.locator('[data-slot="bulk-action-bar-trash"]').click()
    const t = page.getByRole('alertdialog')
    await expect(t).toBeVisible()
    await t
      .getByRole('button', { name: /Enviar para lixeira|Confirmar/ })
      .last()
      .click()
    await expect
      .soft(toast(page, 'success').first())
      .toBeVisible({ timeout: 20_000 })
    // In the trash: Restaurar and Excluir (MASTER), without Lixeira/extra.
    await goto('&trashed=true')
    await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-restore"]'))
      .toHaveText(/Restaurar/)
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-delete"]'))
      .toHaveText(/Excluir permanentemente/)
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-delete"]'))
      .toHaveClass(/destructive/)
    await expect
      .soft(bar.locator('[data-slot="bulk-action-bar-trash"]'))
      .toHaveCount(0)
    await expect.soft(page.getByTestId('bulk-user-status-btn')).toHaveCount(0)
    await bar.locator('[data-slot="bulk-action-bar-delete"]').click()
    const pd = page.getByRole('alertdialog')
    await expect
      .soft(pd.locator('[data-slot="permanent-delete-warning"]'))
      .toContainText('2 itens serão excluídos permanentemente.')
    await page.getByTestId('permanent-delete-cancel').click()
    await bar.locator('[data-slot="bulk-action-bar-restore"]').click()
    const r = page.getByRole('alertdialog')
    await r
      .getByRole('button', { name: /Restaurar|Confirmar/ })
      .last()
      .click()
    await expect
      .soft(toast(page, 'success').first())
      .toBeVisible({ timeout: 20_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await destroyUser(api, u1._id)
    await destroyUser(api, u2._id)
  }
})

// covers: F-CMP-023 F-CMP-024 F-CMP-025 F-CMP-026 F-CMP-027 F-CMP-028 F-CMP-029 F-CMP-030 F-CMP-031 F-CMP-032
test('CMP-09 FormShell/PageShell on "Criar novo usuário": slots, h1, Back reopens the sidebar, Cancel, Save outside the form and double-submit guard', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  errors.allow({ kind: 'http', status: 500, url: /\/users$/ })
  errors.allow({ kind: 'toast-error' })
  await page.goto('/users')
  await waitHydrated(page)
  await expect(page.getByTestId('data-table')).toBeVisible({ timeout: 30_000 })
  const shell = page.locator('[data-slot="page-shell"]').first()
  await expect.soft(shell).toBeVisible()
  await expect
    .soft(page.locator('[data-slot="page-shell-content"]').first())
    .toBeVisible()
  await page.goto('/users/new')
  await waitHydrated(page)
  const pageEl = page.getByTestId('create-user-page')
  await expect(pageEl).toBeVisible({ timeout: 30_000 })
  await expect
    .soft(pageEl.locator('[data-slot="form-shell-header"]'))
    .toBeVisible()
  await expect.soft(pageEl.locator('h1')).toHaveText('Criar novo usuário')
  const back = pageEl.getByRole('button', { name: 'Voltar' })
  await expect.soft(back).toBeVisible()
  const form = page.getByTestId('create-user-form')
  await expect.soft(form).toHaveAttribute('data-slot', 'form-shell-form')
  const formId = await form.getAttribute('id')
  const footer = pageEl.locator('[data-slot="form-shell-footer"]')
  await expect.soft(footer).toBeVisible()
  const submit = footer.locator('[data-slot="form-shell-submit"]')
  await expect.soft(submit).toHaveText('Criar')
  await expect.soft(submit).toHaveAttribute('type', 'submit')
  // eslint-disable-next-line playwright/prefer-web-first-assertions -- compares with a value read from the page earlier, which can be null
  expect
    .soft(await submit.getAttribute('form'), 'Salvar aponta para o form por id')
    .toBe(formId)
  await expect
    .soft(
      form.locator('[data-slot="form-shell-submit"]'),
      'botao fica fora do <form>',
    )
    .toHaveCount(0)
  const discard = footer.locator('[data-slot="form-shell-discard"]')
  await expect.soft(discard).toHaveText('Cancelar')
  await expect.soft(discard).toHaveAttribute('type', 'button')
  // Enter on an input submits the form (native submit) — empty, validation only.
  await form.locator('input').first().press('Enter')
  await expect.soft(form.getByText(/Informe|Digite/).first()).toBeVisible()
  // Double-submit guard: with a slow POST, Salvar disables with a spinner.
  const email = `${uniq('shell')}@e2e-f.local`
  await form.getByLabel(/^Nome/).fill('E2E F Shell')
  await form.getByLabel(/^E-mail/).fill(email)
  await form.getByLabel(/^Senha/).fill('Senha@Forte123')
  // "Grupo" is required: without it the form does not validate and the POST never goes out (the last combobox is the optional multi-select).
  await pickCombobox(
    page,
    form.getByTestId('field-group-combobox').getByRole('combobox'),
    'Regis',
    /^Registrado/,
  )
  await page.route(/:3000\/users$/, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await new Promise((r) => setTimeout(r, 1_500))
    await route.fulfill({
      status: 500,
      json: {
        message: 'Erro forçado pelo teste',
        status: 500,
        code: 'E2E_FORCED',
      },
    })
  })
  let posts = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && /:3000\/users$/.test(r.url())) posts += 1
  })
  await submit.click()
  await expect
    .soft(submit, 'Salvar desabilitado enquanto pendente')
    .toBeDisabled()
  await expect
    .soft(discard, 'Cancelar desabilitado enquanto pendente')
    .toBeDisabled()
  // eslint-disable-next-line playwright/no-force-option -- the button is disabled on purpose: the second click proves the pending submit sends no second POST
  await submit.click({ force: true }).catch(() => null)
  await expect
    .soft(toast(page, 'error').first())
    .toBeVisible({ timeout: 20_000 })
  expect.soft(posts, 'um POST so').toBeLessThanOrEqual(1)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // The form is a focus route (`staticData.focus`, T2.1): the sidebar is already collapsed, without
  // touching the cookie. Back navigates with replace and the listing returns with the preference.
  await expect
    .poll(() =>
      page.locator('[data-slot="sidebar"]').first().getAttribute('data-state'),
    )
    .toBe('collapsed')
  await back.click()
  // The form is dirty (filled above): leaving asks first (form-shell-leave-guard.tsx).
  await page.getByTestId('form-leave-guard-confirm').click()
  await expect(page).toHaveURL(/\/users(\?|$)/)
  await expect
    .soft(
      page.locator('[data-slot="sidebar"]').first(),
      'Fora da rota de foco a sidebar volta a preferencia',
    )
    .toHaveAttribute('data-state', 'expanded')
  await page.goBack()
  await expect
    .soft(page, 'Voltar usa replace: Back nao reabre o form')
    .not.toHaveURL(/\/users\/new$/)
  // Cancel = go back.
  await page.goto('/users/new')
  await waitHydrated(page)
  await page
    .getByTestId('create-user-page')
    .locator('[data-slot="form-shell-discard"]')
    .click()
  await expect.soft(page).toHaveURL(/\/users(\?|$)/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CMP-033 F-CMP-034 F-CMP-035 F-CMP-036
test('CMP-10 StatCard, MetaRow, JsonBlock and detail skeleton in action and error history', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  await page.goto('/logs')
  await waitHydrated(page)
  await expect(page.getByTestId('history-page')).toBeVisible({
    timeout: 30_000,
  })
  // Only the total: the "(pagina)" cards only added up the open page and are gone.
  await expect
    .soft(page.getByText('Total', { exact: true }).first(), 'StatCard Total')
    .toBeVisible()
  await expect.soft(page.getByText(/\(página\)/)).toHaveCount(0)
  // Detail skeleton: holds the log GET.
  // The skeleton is the route `pendingComponent`: it only exists while the loader waits, before `log-detail-page`.
  await page.route(/:3000\/logs\/[0-9a-f]{24}$/, async (r) => {
    await new Promise((res) => setTimeout(res, 3_000))
    await r.fallback()
  })
  await page.getByTestId('data-table').locator('tbody tr').first().click()
  await expect
    .soft(
      page.locator('[data-slot="skeleton"]').first(),
      'MetaRowsDetailSkeleton',
    )
    .toBeVisible({ timeout: 2_500 })
  await expect(page.getByTestId('log-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  const view = page.getByTestId('log-detail-view')
  await expect(view).toBeVisible({ timeout: 30_000 })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // MetaRow (uppercase label + value) and JsonBlock (<pre> or empty message).
  const pre = view.locator('pre')
  const empty = view.getByText(
    'Esta ação não enviou body, query ou parâmetros; sem conteúdo adicional para exibir.',
  )
  await expect.soft(pre.or(empty).first()).toBeVisible()
  // Without <pre> (empty message) the list comes out empty and there is no JSON to check.
  const blocks = (await pre.allTextContents()).slice(0, 1)
  expect
    .soft(
      blocks.filter((txt) => !parsesAsJson(txt)),
      'JsonBlock com JSON indentado',
    )
    .toEqual([])
  // Errors: own StatCards.
  await page.goto('/error-logs')
  await waitHydrated(page)
  await expect
    .soft(page.getByText('Total', { exact: true }).first(), 'StatCard Total')
    .toBeVisible({ timeout: 30_000 })
  await expect.soft(page.getByText(/\(página\)/)).toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CMP-037 F-CMP-038 F-CMP-039
test('CMP-11 ExtensionSlot by table scope, anonymous without plugin, and ExtensionEntryPage (loading / not found)', async ({
  page,
  browser,
  errors,
}) => {
  test.setTimeout(150_000)
  errors.allow({ kind: 'http', status: 404 })
  errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
  const api = await master()
  const t = await scratch(api, 'Slot')
  const restore = await scopeExtension(api, 'print-table', [t._id])
  try {
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByTestId('plugin-print-table'),
        'plugin no slot table.actions da tabela no escopo',
      )
      .toBeVisible({ timeout: 20_000 })
    // Outside the scope: only the plugin disappears (no error on screen).
    const ext = await ok<
      | Array<{
          extensionId: string
          tableScope: { mode: string; tableIds: Array<string> }
        }>
      | {
          data: Array<{
            extensionId: string
            tableScope: { mode: string; tableIds: Array<string> }
          }>
        }
    >(await api.get('/extensions'))
    const exts = [ext].flatMap((x) => {
      if (Array.isArray(x)) return x
      return x.data
    })
    const pt = exts.find((e) => e.extensionId === 'print-table')
    const alvo = await ok<{ _id: string }>(await api.get('/tables/e2e-alvo'))
    // The `scopeExtension` above left the plugin only on the test table: e2e-alvo is outside.
    expect(pt?.tableScope.mode, 'escopo do print-table').toBe('specific')
    expect(pt?.tableScope.tableIds, 'escopo do print-table').not.toContain(
      alvo._id,
    )
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByTestId('plugin-print-table'),
        'tabela fora do escopo nao ve o plugin',
      )
      .toHaveCount(0)
    // Anonymous never sees plugins (active extensions list only when signed in).
    const anon = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    })
    const ap = await anon.newPage()
    await ap.goto(`/w/${WS_A}/tables/e2e-publica`)
    await ap.waitForLoadState('load')
    await expect.soft(ap.getByTestId('plugin-print-table')).toHaveCount(0)
    await anon.close()
    // ExtensionEntryPage: unknown module -> RouteNotFound.
    await page.goto('/e/core/nao-existe-e2e')
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('route-not-found-page'))
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(page.getByText('Página não encontrada')).toBeVisible()
    await expect
      .soft(
        page
          .getByRole('link', { name: 'Voltar ao início' })
          .or(page.getByRole('button', { name: 'Voltar ao início' })),
      )
      .toBeVisible()
    // Loading tool: the fallback is the entry chunk Suspense; holds the chunk and navigates on the client
    // (on a direct goto SSR already delivers the screen and hydration does not show the fallback).
    await page.route(
      /extensions\/core\/tools\/clone-table\/index\.tsx|\/assets\/clone-table-[\w-]+\.js/,
      async (r) => {
        await new Promise((res) => setTimeout(res, 1_500))
        await r.fallback()
      },
    )
    await clientNav(page, '/tools/core/clone-table')
    await expect
      .soft(page.getByRole('heading', { name: 'Carregando ferramenta…' }))
      .toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await restore()
    await drop(api, t.slug)
  }
})
