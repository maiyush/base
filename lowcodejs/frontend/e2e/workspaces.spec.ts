import { statePath } from './support/actors'
import {
  api,
  archiveWorkspace,
  createTempUser,
  createTempWorkspace,
  destroyUser,
} from './support/admin'
import type { WorkspaceDoc } from './support/admin'
import { ok, seed } from './support/api'
import { uiLogin } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  countRequests,
  dialog,
  exerciseAlertDialog,
  exerciseDialogClose,
  expectToast,
  pickOption,
  sidebarItem,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { API_URL, WS_A, WS_B, uniq } from './support/env'
import { typed } from './support/narrow'
import { actorContext, setWorkspaceCookie } from './support/session'
import { expect, test } from './support/test'
import {
  cookieWs,
  openWorkspaces,
  wsMenuItem,
  wsRow,
} from './support/workspaces'

/**
 * Script section 2.3 (WS-01..WS-07) and map 4.10 (F-WS-*).
 * Shared state: every edit/archive/default uses a DISPOSABLE workspace created here;
 * the default goes back to `ambiente-e2e` in the finally. The workspace switch only touches the
 * test context cookie (the storageState on disk does not change).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Workspaces (WS-*)', () => {
  // covers: F-WS-001 F-WS-003 F-WS-005 F-WS-017 F-WS-018 F-WS-019 F-WS-020 F-WS-021 F-WS-022 F-WS-023
  test('WS-01 create an empty workspace and one copying the structure (Novo ambiente dialog)', async ({
    page,
    errors,
    axe,
  }) => {
    test.setTimeout(240_000)
    const created: Array<string> = []
    const master = await api('master')
    try {
      await openWorkspaces(page)
      await expect
        .soft(
          page.getByText('Ambientes isolados desta instalação.', {
            exact: false,
          }),
        )
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Ambientes/) // tab title is workspaces_page_title ("Ambientes") since the i18n commit fbf85e5cc
      await axe('workspaces')

      // Header with 4 columns (the last one is the actions one, untitled) — WS-05c.
      await expect.soft(page.locator('thead th')).toHaveCount(4)
      for (const h of ['Nome', 'Identificador', 'Descrição'])
        await expect
          .soft(page.getByRole('columnheader', { name: h }))
          .toBeVisible()
      const def = wsRow(page, 'Ambiente E2E')
      await expect.soft(def.getByText('Padrão', { exact: true })).toBeVisible()
      await expect.soft(def.getByText('Ativo', { exact: true })).toBeVisible()

      // Dialog: Cancelar / Esc / outside click (WS-01e).
      const trigger = page.getByTestId('workspace-create-trigger')
      await exerciseDialogClose(page, () => trigger.click(), 'Novo ambiente')

      // Empty: FE-035 replaced the disabled and mute "Criar" with validation on submit — the message
      // goes to the field and nothing goes out to the server.
      await trigger.click()
      const d = dialog(page, 'Novo ambiente')
      await expect(d).toBeVisible()
      await expect
        .soft(d.getByText('Cria um ambiente isolado', { exact: false }))
        .toBeVisible()
      const emptyPosts = countRequests(page, 'POST', /^\/workspaces$/)
      await d.getByTestId('workspace-create-submit').click()
      await expect.soft(d.getByText('Informe o nome')).toBeVisible()
      await expect.soft(d.getByText('Informe o identificador')).toBeVisible()
      expect.soft(emptyPosts(), 'Criar vazio fez POST').toBe(0)

      // Happy path 1: empty. The identifier follows the name.
      const tag = uniq('')
      const name = `E2E WS Vazio ${tag}`
      const slug = `e2e-ws-vazio-${tag}`
      await d.getByLabel('Nome').fill(name)
      await expect.soft(d.getByLabel('Identificador')).toHaveValue(slug)
      await expect.soft(d.getByText(`/w/${slug}`)).toBeVisible()
      await d.getByLabel('Descrição').fill('Criado pelo WS-01')
      const tpl = d.getByTestId('workspace-template-select')
      await expect.soft(tpl).toHaveText(/Ambiente vazio/)
      await pickOption(page, tpl, 'Ambiente vazio')
      const posts = countRequests(page, 'POST', /^\/workspaces$/)
      const res = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === '/workspaces' &&
          r.status() < 300,
        { timeout: 120_000 },
      )
      await d.getByTestId('workspace-create-submit').dblclick()
      const r1 = await res
      expect(r1.status()).toBe(201)
      const ws1 = typed<WorkspaceDoc>(await r1.json())
      created.push(ws1._id)
      expect
        .soft(r1.request().postDataJSON())
        .toMatchObject({ name, slug, description: 'Criado pelo WS-01' })
      expect
        .soft(
          typed<{ cloneFrom?: unknown }>(r1.request().postDataJSON()).cloneFrom,
          'vazio nao manda cloneFrom',
        )
        .toBeUndefined()
      // The success toast comes after the response; a second POST from the double click would
      // already be on the wire by then.
      await expectToast(page, 'success', `Ambiente "${name}" criado`)
      expect.soft(posts(), 'duplo clique criou mais de um ambiente').toBe(1)
      await expect.soft(d).toBeHidden()
      await expect.soft(wsRow(page, name)).toBeVisible()
      await expect
        .soft(wsRow(page, name).getByText('Criado pelo WS-01'))
        .toBeVisible()

      // The workspace selector lists the new one without F5.
      await page.getByTestId('workspace-switcher').click()
      await expect
        .soft(page.getByRole('menuitem', { name: new RegExp(name) }))
        .toBeVisible()
      await page.keyboard.press('Escape')

      // Happy path 2: copy of the default workspace structure.
      await trigger.click()
      const d2 = dialog(page, 'Novo ambiente')
      const name2 = `E2E WS Copia ${tag}`
      const slug2 = `e2e-ws-copia-${tag}`
      await d2.getByLabel('Nome').fill(name2)
      await pickOption(
        page,
        d2.getByTestId('workspace-template-select'),
        'Cópia da estrutura de Ambiente E2E',
      )
      await expect
        .soft(d2.getByTestId('workspace-template-select'))
        .toHaveText(/Cópia da estrutura de Ambiente E2E/)
      const res2 = waitApi(page, 'POST', /^\/workspaces$/, 180_000)
      await d2.getByTestId('workspace-create-submit').click()
      const r2 = await res2
      expect(
        r2.status(),
        'copia da estrutura com campo de relacionamento: 500 ($set em relationship null, import-relationships.service.ts:78-87)',
      ).toBe(201)
      const ws2 = typed<WorkspaceDoc>(await r2.json())
      created.push(ws2._id)
      expect
        .soft(
          typed<{ cloneFrom?: unknown }>(r2.request().postDataJSON()).cloneFrom,
        )
        .toBe(seed().WS_A_ID)
      await expectToast(page, 'success', `Ambiente "${name2}" criado`)

      // Persistiu: F5.
      await page.reload()
      await expect.soft(wsRow(page, name)).toBeVisible()
      await expect.soft(wsRow(page, name2)).toBeVisible()

      // Copy: WS_A tables and fields, no records.
      const copy = await api('master', slug2)
      const alvo = await copy.get('/tables/e2e-todos-campos')
      // Without the table there are no fields nor records to check: stops here.
      expect(alvo.status(), 'copia sem a tabela e2e-todos-campos').toBe(200)
      const t = typed<{ fields: Array<{ slug: string }> }>(await alvo.json())
      expect
        .soft(t.fields.map((f) => f.slug))
        .toEqual(expect.arrayContaining(['texto', 'email', 'situacao']))
      const rows = await ok<{ meta: { total: number } }>(
        await copy.get('/tables/e2e-todos-campos/rows/paginated', {
          params: { page: 1, perPage: 10 },
        }),
      )
      expect
        .soft(rows.meta.total, 'copia da estrutura trouxe registros')
        .toBe(0)
      await copy.dispose()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const id of created) await archiveWorkspace(master, id)
      await master.dispose()
    }
  })

  test('WS-01a empty name does not create and shows a message', async ({
    page,
    errors,
  }) => {
    await openWorkspaces(page)
    await page.getByTestId('workspace-create-trigger').click()
    const d = dialog(page, 'Novo ambiente')
    const posts = countRequests(page, 'POST', /^\/workspaces$/)
    await d.getByLabel('Nome').fill('x')
    await d.getByLabel('Nome').fill('')
    // FE-035: "Criar" stays enabled and validation runs on submit, with `Informe o nome` under the field.
    await d.getByTestId('workspace-create-submit').click()
    await expect
      .soft(d.getByText('Informe o nome'), 'sem mensagem de nome obrigatorio')
      .toBeVisible({ timeout: 2_000 })
    // A whitespace-only name is empty too (B-056).
    await d.getByLabel('Nome').fill('   ')
    await d.getByLabel('Identificador').fill('')
    await d.getByTestId('workspace-create-submit').click()
    await expect
      .soft(d.getByText('Informe o nome'), 'nome so com espacos aceito')
      .toBeVisible()
    await expect.soft(d.getByText('Informe o identificador')).toBeVisible()
    expect.soft(posts()).toBe(0)
    await d.getByRole('button', { name: 'Cancelar' }).click()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-01b repeated identifier returns 409 on the Identificador field', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 409, url: /\/workspaces$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar ambiente/ })
    await openWorkspaces(page)
    await page.getByTestId('workspace-create-trigger').click()
    const d = dialog(page, 'Novo ambiente')
    await d.getByLabel('Nome').fill('E2E Outro')
    await expect(d.getByLabel('Identificador')).toHaveValue(WS_B)
    const res = waitApi(page, 'POST', /^\/workspaces$/)
    await d.getByTestId('workspace-create-submit').click()
    const r = await res
    expect(r.status()).toBe(409)
    expect
      .soft(typed<{ code?: string }>(await r.json()).code)
      .toBe('WORKSPACE_ALREADY_EXISTS')
    // FE-035: the 409 marks the "Identificador" field instead of becoming just a toast.
    await expect
      .soft(d.getByLabel('Identificador'), '409 nao foi para o campo')
      .toHaveAttribute('aria-invalid', 'true')
    await expect
      .soft(
        d.locator('[data-slot="field-error"]').first(),
        '409 sem mensagem no campo',
      )
      .toBeVisible({ timeout: 2_000 })
    await expect.soft(d, 'dialog fechou apesar do erro').toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-01c identifier of an archived workspace is rejected (WORKSPACE_SLUG_TRASHED)', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 409, url: /\/workspaces$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar ambiente/ })
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-arq')
    await archiveWorkspace(master, ws._id)
    try {
      await openWorkspaces(page)
      await page.getByTestId('workspace-create-trigger').click()
      const d = dialog(page, 'Novo ambiente')
      await d.getByLabel('Nome').fill('Reuso')
      await d.getByLabel('Identificador').fill(ws.slug)
      const res = waitApi(page, 'POST', /^\/workspaces$/)
      await d.getByTestId('workspace-create-submit').click()
      const r = await res
      expect(r.status()).toBe(409)
      expect
        .soft(typed<{ code?: string }>(await r.json()).code)
        .toBe('WORKSPACE_SLUG_TRASHED')
      // FE-035: the 409 goes to the "Identificador" field, not to the toast.
      await expect
        .soft(d.getByLabel('Identificador'))
        .toHaveAttribute('aria-invalid', 'true')
      await expect
        .soft(d.locator('[data-slot="field-error"]').first())
        .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await master.dispose()
    }
  })

  // covers: F-WS-008
  test('WS-02 switching workspace does a full reload and nothing from the previous one leaks', async ({
    page,
    errors,
    context,
  }) => {
    test.setTimeout(120_000)
    // The workspace switch is a hard reload (what the test checks): the previous page socket drops mid-handshake.
    errors.allow({
      kind: 'console',
      text: /WebSocket is closed before the connection is established/,
    })
    // `perPage=50`: with the installation perPage (10) and the tables the suite creates,
    // E2E Todos Campos lands on page 2 and the check depended on the run order.
    await page.goto('/tables?perPage=50')
    await expect(page.getByText('E2E Todos Campos').first()).toBeVisible()
    await page.getByTestId('workspace-switcher').click()
    await expect
      .soft(
        // Scoped to the switcher menu: the sidebar also has an "Ambientes" item.
        page
          .getByRole('menu', { name: /Trocar ambiente/ })
          .getByText('Ambientes', { exact: true }),
      )
      .toBeVisible()
    const headers: Array<string> = []
    page.on('request', (r) => {
      if (
        r.url().startsWith(API_URL) &&
        /\/(tables|menu|notifications)/.test(new URL(r.url()).pathname)
      )
        headers.push(r.headers()['x-workspace'] ?? '(sem header)')
    })
    let navigated = 0
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) navigated += 1
    })
    await page.getByRole('menuitem', { name: /E2E Outro/ }).click()
    await page.waitForURL(/\/tables(\?|$)/)
    await page.waitForLoadState('load')
    expect
      .soft(navigated, 'troca de ambiente sem recarga do documento')
      .toBeGreaterThan(0)
    expect(await cookieWs(page)).toBe(WS_B)
    await expect(page.getByText('E2E Outro Privada').first()).toBeVisible()
    await expect
      .soft(
        page.getByText('E2E Todos Campos'),
        'tabela do ambiente anterior vazou',
      )
      .toHaveCount(0)
    await expect
      .soft(page.getByTestId('workspace-switcher'))
      .toContainText('E2E Outro')
    expect.soft(headers.length).toBeGreaterThan(0)
    expect
      .soft(
        headers.filter((h) => h !== WS_B),
        'requisicao de dominio sem X-Workspace do ambiente novo',
      )
      .toEqual([])

    // Second tab: the cookie is per browser; reloading shows the new workspace.
    const second = await context.newPage()
    await second.goto('/tables')
    await expect
      .soft(second.getByText('E2E Outro Privada').first())
      .toBeVisible()
    await second.close()

    // "Entrar" on the workspaces screen goes back to the default (reload to /tables).
    await openWorkspaces(page)
    await wsRow(page, 'Ambiente E2E')
      .getByRole('button', { name: 'Entrar' })
      .click()
    await page.waitForURL(/\/tables(\?|$)/)
    await page.waitForLoadState('load')
    expect.soft(await cookieWs(page)).toBe(WS_A)
    await page.goto('/tables?perPage=50')
    await expect.soft(page.getByText('E2E Todos Campos').first()).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-02a instance administration (MASTER only) without domain data and without 5xx', async ({
    page,
    errors,
  }) => {
    await page.goto('/tables')
    await page.getByTestId('workspace-switcher').click()
    await page
      .getByRole('menuitem', { name: /Administração da instância/ })
      .click()
    await page.waitForURL(/\/tables(\?|$)/)
    await page.waitForLoadState('load')
    await expect(page.getByTestId('workspace-switcher')).toContainText(
      'contas e ambientes',
    )
    await expect
      .soft(page.getByTestId('workspace-switcher'))
      .toContainText('Administração da instância')
    await expect
      .soft(
        page.getByText('E2E Todos Campos'),
        'plano da instancia mostra tabela de ambiente',
      )
      .toHaveCount(0)
    await expect.soft(page.getByTestId('route-error-page')).toHaveCount(0)
    const fivexx = errors
      .all()
      .filter((e) => e.kind === 'http' && Number(e.detail.status) >= 500)
    expect.soft(fivexx).toEqual([])
    // Back to the default (only in this context).
    await page.getByTestId('workspace-switcher').click()
    await page.getByRole('menuitem', { name: /Ambiente E2E/ }).click()
    await page.waitForURL(/\/tables(\?|$)/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-02b user with one workspace sees the selector without broken options; without a workspace the selector disappears', async ({
    browser,
    errors,
  }) => {
    test.setTimeout(120_000)
    const master = await api('master')
    const one = await createTempUser(master, 'ws-um')
    const none = await createTempUser(master, 'ws-zero')
    const ctxs: Array<{ close: () => Promise<void> }> = []
    try {
      // Removes the second one from every workspace.
      await master.delete(`/workspaces/${seed().WS_A_ID}/members/${none._id}`)

      const a = await actorContext(browser, 'anon')
      ctxs.push(a.context)
      await uiLogin(a.page, one.email, one.password)
      await a.page.getByTestId('workspace-switcher').click()
      const items = a.page.getByRole('menuitem')
      await expect.soft(items).toHaveCount(1)
      await expect.soft(items.first()).toContainText('Ambiente E2E')
      await expect
        .soft(
          a.page.getByRole('menuitem', {
            name: /Gerenciar ambientes|Administração da instância/,
          }),
        )
        .toHaveCount(0)

      const b = await actorContext(browser, 'anon')
      ctxs.push(b.context)
      await b.page.goto('/')
      await b.page.getByLabel('E-mail', { exact: true }).fill(none.email)
      await b.page.getByLabel('Senha', { exact: true }).fill(none.password)
      const signedIn = waitApi(b.page, 'POST', /\/authentication\/sign-in$/)
      await b.page.getByRole('button', { name: 'Entrar' }).click()
      await signedIn
      await expect
        .soft(
          b.page.getByLabel('E-mail', { exact: true }),
          'login saiu da tela de entrada',
        )
        .toHaveCount(0)
      await expect
        .soft(
          b.page.getByTestId('workspace-switcher'),
          'seletor visivel sem ambiente',
        )
        .toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const c of ctxs) await c.close()
      await destroyUser(master, one._id)
      await destroyUser(master, none._id)
      await master.dispose()
    }
  })

  test('WS-03 /w/$workspace/$ deep link pins the workspace and keeps the query', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(120_000)
    // Base UI warning on the Entrar button: finding recorded in AUTH-09.
    errors.allow({
      kind: 'console',
      text: /Base UI: A component that acts as a button expected a native <button>/,
    })
    // (d) below: staying on the host and showing 404 is the expected outcome.
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    errors.allow({
      kind: 'console',
      text: /changing the default value state of an uncontrolled Select/,
    })
    // (a) another workspace: the cookie switches and replace to the real route.
    await page.goto('/tables')
    await page.goto(`/w/${WS_B}/tables/e2e-outro-privada`)
    await page.waitForURL(/:5173\/tables\/e2e-outro-privada/)
    expect(await cookieWs(page)).toBe(WS_B)
    await expect
      .soft(page.getByRole('heading', { level: 1, name: 'E2E Outro Privada' }))
      .toBeVisible()
    await page.goBack()
    await expect
      .soft(page, 'replace: Back nao volta ao link /w/')
      .not.toHaveURL(/\/w\//)

    // (b) same workspace: router navigation and ?page=2 kept.
    await page.goto(`/w/${WS_B}/tables/e2e-outro-privada?page=2`)
    await page.waitForURL(/:5173\/tables\/e2e-outro-privada\?.*page=2/)
    expect.soft(page.url()).toContain('page=2')

    // (d) leading slashes and backslashes do not lead to another host.
    for (const evil of [`/w/${WS_B}//evil.com`, `/w/${WS_B}/%5C%5Cevil.com`]) {
      await page.goto(evil)
      await expect
        .soft(page.getByTestId('route-not-found-page'), `${evil} sem o 404`)
        .toBeVisible()
      expect
        .soft(new URL(page.url()).hostname, `${evil} saiu do host`)
        .toBe('localhost')
    }

    // (c) non-member: goes back to /tables of the current workspace, cookie intact.
    const reg = await actorContext(browser, 'registered')
    try {
      reg.page.on('response', () => undefined)
      await reg.page.goto(`/w/${WS_B}/tables`)
      await reg.page.waitForURL(/\/tables(\?|$)/)
      await expect(reg.page.getByTestId('tables-page')).toBeVisible({
        timeout: 30_000,
      })
      await expect
        .poll(async () => {
          const c = (await reg.context.cookies()).find(
            (x) => x.name === 'activeWorkspaceSlug',
          )
          return c && decodeURIComponent(c.value)
        })
        .toBe(WS_A)
      await expect.soft(reg.page.getByText('E2E Outro Privada')).toHaveCount(0)
    } finally {
      await reg.context.close()
    }
    const forbidden = errors
      .all()
      .filter((e) => e.kind === 'http' && e.detail.status === 403)
    expect
      .soft(forbidden, 'NOT_A_WORKSPACE_MEMBER fora do caso (c)')
      .toEqual([])
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-WS-010 F-WS-035 F-WS-036 F-WS-037 F-WS-038 F-WS-039 F-WS-040 F-WS-041 F-WS-042 F-WS-043 F-WS-044 F-WS-045
  test('WS-04 members: add, search, sort, change groups and remove (Membros de sheet)', async ({
    page,
    errors,
    axe,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-mem')
    const s = seed()
    try {
      await openWorkspaces(page)
      const row = wsRow(page, ws.name)
      const open = async (): Promise<void> =>
        (await wsMenuItem(page, row, 'Membros')).click()
      const sheetName = `Membros de ${ws.name}`
      await exerciseDialogClose(page, open, sheetName, { cancel: /^Fechar$/ })

      await open()
      const sh = page.getByRole('dialog', { name: sheetName })
      await expect(sh).toBeVisible()
      await expect
        .soft(sh.getByText('Quem entra neste ambiente', { exact: false }))
        .toBeVisible()
      await axe('workspace-members')
      // Only the creator (master) is a member.
      await expect.soft(sh.getByText('master@e2e.local')).toBeVisible()

      // (a) without a group: button disabled.
      // The placeholder disappears after the 1st chip (user-multi-select.tsx:163): locate it by the input.
      const input = sh.locator('input[data-slot="combobox-chip-input"]').first()
      await input.click()
      await input.fill('outsider@')
      await page.getByRole('option', { name: /outsider@e2e\.local/ }).click()
      await input.fill('admin@e2e')
      // Exact: the seed also has "t-admin@e2e.local", which matched the bare regex.
      await page
        .getByRole('option', { name: /^Admin E2E\s+admin@e2e\.local$/ })
        .click()
      // Closes the list by clicking inside the sheet: Esc with the list open closes the sheet too.
      await sh.getByText('Só contas que já existem na instalação.').click()
      const invite = sh.getByTestId('workspace-member-invite-submit')
      await expect.soft(invite, 'convite habilitado sem grupo').toBeDisabled()

      // Workspace groups (checkboxes).
      const groups = sh.getByRole('group', { name: 'Grupos neste ambiente' })
      const boxes = groups.getByRole('checkbox')
      expect.soft(await boxes.count()).toBeGreaterThanOrEqual(1)
      await boxes.last().click()
      await expect(invite).toBeEnabled()
      const posts = countRequests(page, 'POST', /\/workspaces\/[^/]+\/members$/)
      await invite.click()
      await expectToast(page, 'success', '2 membros adicionados', false)
      expect.soft(posts()).toBe(2)
      await expect.soft(sh.getByText('outsider@e2e.local')).toBeVisible()
      await expect.soft(sh.getByText('admin@e2e.local')).toBeVisible()

      // Search and sorting (client-side).
      const search = sh.getByRole('textbox', { name: 'Buscar membros' })
      await search.fill('outsider')
      await expect.soft(sh.getByText('admin@e2e.local')).toHaveCount(0)
      await expect.soft(sh.getByText('outsider@e2e.local')).toBeVisible()
      await search.fill('ninguem-assim')
      await expect
        .soft(sh.getByText('Nenhum membro corresponde a "ninguem-assim".'))
        .toBeVisible()
      await search.fill('')
      // The member row is an `Item` (members-sheet.tsx): `data-slot="item-title"` holds the name.
      const names = async (): Promise<Array<string>> =>
        sh.locator('[data-slot="item-title"]').allInnerTexts()
      const asc = await names()
      await sh.getByRole('button', { name: /^Nome/ }).click()
      const desc = await names()
      expect.soft(desc).toEqual([...asc].reverse())

      // Change the outsider groups.
      const card = sh
        .locator('[data-slot="item"]')
        .filter({ hasText: 'outsider@e2e.local' })
      await card.getByRole('button', { name: 'Alterar' }).click()
      const cbs = card.getByRole('checkbox')
      await cbs.first().click()
      const put = waitApi(page, 'PUT', /\/workspaces\/[^/]+\/members\/[^/]+$/)
      await card.getByRole('button', { name: 'Salvar' }).click()
      expect.soft((await put).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Grupos atualizados')
      // Edit Cancel restores without saving.
      await card.getByRole('button', { name: 'Alterar' }).click()
      await card.getByRole('button', { name: 'Cancelar' }).click()
      await expect
        .soft(card.getByRole('button', { name: 'Alterar' }))
        .toBeVisible()

      // Remove (AlertDialog: Esc/outside do not close — WS-04c).
      const removeBtn = sh.getByRole('button', { name: 'Remover Outsider E2E' })
      const a = await exerciseAlertDialog(
        page,
        () => removeBtn.click(),
        'Remover do ambiente',
        { leaveOpen: true },
      )
      await expect
        .soft(
          a.getByText(`Outsider E2E perde o acesso a ${ws.name}.`, {
            exact: false,
          }),
        )
        .toBeVisible()
      const del = waitApi(
        page,
        'DELETE',
        /\/workspaces\/[^/]+\/members\/[^/]+$/,
      )
      await a.getByRole('button', { name: 'Remover' }).click()
      expect.soft((await del).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Membro removido do ambiente')
      await expect.soft(sh.getByText('outsider@e2e.local')).toHaveCount(0)

      // The removed user no longer sees the workspace in their list.
      const out = await api('outsider', s.WS_B)
      const list = await ok<{ data: Array<{ slug: string }> }>(
        await out.get('/workspaces'),
      )
      expect.soft(list.data.map((w) => w.slug)).not.toContain(ws.slug)
      await out.dispose()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await archiveWorkspace(master, ws._id)
      await master.dispose()
    }
  })

  test('WS-04b inviting 2 users where the 1st is already a member: 409 and the loop stops', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 409, url: /\/members$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao convidar/ })
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-mem2')
    try {
      await openWorkspaces(page)
      await (await wsMenuItem(page, wsRow(page, ws.name), 'Membros')).click()
      const sh = page.getByRole('dialog', { name: `Membros de ${ws.name}` })
      // The placeholder disappears after the 1st chip (user-multi-select.tsx:163): locate it by the input.
      const input = sh.locator('input[data-slot="combobox-chip-input"]').first()
      await input.click()
      await input.fill('master@e2e')
      await page.getByRole('option', { name: /master@e2e\.local/ }).click()
      await input.fill('manager@e2e')
      await page.getByRole('option', { name: /manager@e2e\.local/ }).click()
      // Closes the list by clicking inside the sheet: Esc with the list open closes the sheet too.
      await sh.getByText('Só contas que já existem na instalação.').click()
      await sh
        .getByRole('group', { name: 'Grupos neste ambiente' })
        .getByRole('checkbox')
        .last()
        .click()
      await sh.getByTestId('workspace-member-invite-submit').click()
      // The toast comes after the API answered: the member list below is final.
      await expectToast(page, 'error', 'Erro ao convidar')
      const members = await ok<{ data: Array<{ user: { email: string } }> }>(
        await master.get(`/workspaces/${ws._id}/members`),
      )
      // Expected: the 2nd invite to go on (or the screen to say who got in). members-sheet.tsx:252-266 stops at the 1st error.
      expect
        .soft(
          members.data.map((m) => m.user.email),
          'o 2o usuario nao foi adicionado (laco parou no 409)',
        )
        .toContain('manager@e2e.local')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await archiveWorkspace(master, ws._id)
      await master.dispose()
    }
  })

  // covers: F-WS-004 F-WS-011 F-WS-012 F-WS-013 F-WS-014 F-WS-015 F-WS-016 F-WS-030 F-WS-031 F-WS-032 F-WS-033 F-WS-034
  test('WS-05 edit, make default, archive and restore (disposable workspace)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-ed')
    const newName = `${ws.name} Editado`
    try {
      await openWorkspaces(page)
      let row = wsRow(page, ws.name)
      const openEdit = async (): Promise<void> =>
        (await wsMenuItem(page, row, 'Editar')).click()
      await exerciseDialogClose(page, openEdit, 'Editar ambiente')

      await openEdit()
      const d = dialog(page, 'Editar ambiente')
      await expect
        .soft(d.getByText(`Altera o nome e a descrição de ${ws.name}.`))
        .toBeVisible()
      // The slug is locked as read-only text (update-dialog.tsx:129), no longer a disabled input.
      await expect
        .soft(d.getByTestId('workspace-update-slug'))
        .toHaveText(ws.slug)
      await d.getByLabel('Nome').fill('')
      await expect.soft(d.getByTestId('workspace-update-submit')).toBeDisabled()
      await d.getByLabel('Nome').fill(newName)
      await d.getByLabel('Descrição').fill('Descricao WS-05')
      const put = waitApi(page, 'PUT', /^\/workspaces\/[^/]+$/)
      await d.getByTestId('workspace-update-submit').click()
      const pr = await put
      expect.soft(pr.status()).toBeLessThan(300)
      expect
        .soft(pr.request().postDataJSON())
        .toEqual({ name: newName, description: 'Descricao WS-05' })
      await expectToast(page, 'success', `Ambiente "${newName}" atualizado`)
      row = wsRow(page, newName)
      await expect.soft(row).toBeVisible()
      await page.reload()
      await expect
        .soft(wsRow(page, newName).getByText('Descricao WS-05'))
        .toBeVisible()
      row = wsRow(page, newName)

      // Export: only in the active workspace.
      const exp = await wsMenuItem(page, row, /^Exportar/)
      await expect.soft(exp).toHaveAttribute('aria-disabled', 'true')
      await expect.soft(exp).toContainText('entre no ambiente')
      await page.keyboard.press('Escape')

      // Make default (and restore it right away: the default is everyone's sign-in destination).
      try {
        const star = async (): Promise<void> =>
          (await wsMenuItem(page, row, 'Tornar padrão')).click()
        const a = await exerciseAlertDialog(
          page,
          star,
          'Tornar o ambiente padrão',
          { leaveOpen: true },
        )
        await expect
          .soft(
            a.getByText(`${newName} passa a ser o destino do login`, {
              exact: false,
            }),
          )
          .toBeVisible()
        const patch = waitApi(page, 'PATCH', /\/workspaces\/[^/]+\/default$/)
        await a.getByRole('button', { name: 'Tornar padrão' }).click()
        expect.soft((await patch).status()).toBeLessThan(300)
        await expectToast(
          page,
          'success',
          `"${newName}" agora é o ambiente padrão`,
        )
        await expect
          .soft(wsRow(page, newName).getByText('Padrão', { exact: true }))
          .toBeVisible()
        await expect
          .soft(
            wsRow(page, 'Ambiente E2E').getByText('Padrão', { exact: true }),
          )
          .toHaveCount(0)
        // The default one offers neither archive nor "make default".
        await wsMenuItem(page, wsRow(page, newName), 'Membros')
        await expect
          .soft(page.getByRole('menuitem', { name: 'Arquivar' }))
          .toHaveCount(0)
        await expect
          .soft(page.getByRole('menuitem', { name: 'Tornar padrão' }))
          .toHaveCount(0)
        await page.keyboard.press('Escape')
      } finally {
        await master.patch(`/workspaces/${seed().WS_A_ID}/default`)
      }
      await page.reload()
      await expect(
        wsRow(page, 'Ambiente E2E').getByText('Padrão', { exact: true }),
      ).toBeVisible()
      row = wsRow(page, newName)

      // Archive.
      const arch = async (): Promise<void> =>
        (await wsMenuItem(page, row, 'Arquivar')).click()
      const a2 = await exerciseAlertDialog(page, arch, 'Arquivar ambiente', {
        leaveOpen: true,
      })
      await expect
        .soft(
          a2.getByText(`o identificador "${ws.slug}" segue ocupado`, {
            exact: false,
          }),
        )
        .toBeVisible()
      const del = waitApi(page, 'PATCH', /^\/workspaces\/[^/]+\/archive$/)
      await a2.getByRole('button', { name: 'Arquivar' }).click()
      expect.soft((await del).status()).toBeLessThan(300)
      await expectToast(page, 'success', `Ambiente "${newName}" arquivado`)
      await expect.soft(wsRow(page, newName)).toHaveCount(0)
      await page.getByTestId('workspace-switcher').click()
      // Waits for the menu to open: `toHaveCount(0)` passed right away, Esc went out before the menu mounted
      // and it stayed open over the screen, intercepting the next click.
      await expect(page.getByRole('menuitem').first()).toBeVisible()
      await expect
        .soft(page.getByRole('menuitem', { name: new RegExp(newName) }))
        .toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)

      // See archived -> Restore.
      await page.getByRole('button', { name: 'Ver arquivados' }).click()
      await expect
        .soft(page.getByTestId('workspace-create-trigger'))
        .toHaveCount(0)
      await expect
        .soft(page.getByTestId('workspace-import-trigger'))
        .toHaveCount(0)
      const trow = wsRow(page, newName)
      await expect(trow).toBeVisible()
      const rest = waitApi(page, 'PATCH', /\/workspaces\/[^/]+\/unarchive$/)
      await trow.getByRole('button', { name: 'Restaurar' }).click()
      expect.soft((await rest).status()).toBeLessThan(300)
      await expectToast(page, 'success', `Ambiente "${newName}" restaurado`)
      await page.getByRole('button', { name: 'Ver ativos' }).click()
      await expect.soft(wsRow(page, newName)).toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await master
        .patch(`/workspaces/${seed().WS_A_ID}/default`)
        .catch(() => null)
      await archiveWorkspace(master, ws._id)
      await master.dispose()
    }
  })

  test('WS-05a archive the ACTIVE workspace (not default): the session must not stay in an archived workspace', async ({
    page,
    context,
    errors,
  }) => {
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-ativo')
    try {
      await setWorkspaceCookie(context, ws.slug)
      await openWorkspaces(page)
      const row = wsRow(page, ws.name)
      await expect(row.getByText('Ativo', { exact: true })).toBeVisible()
      await (await wsMenuItem(page, row, 'Arquivar')).click()
      await alertDialog(page, 'Arquivar ambiente')
        .getByRole('button', { name: 'Arquivar' })
        .click()
      // FE-037 fixed: archiving the active one switches to the default with a hard reload (/tables), the same
      // path as the workspace selector. The reload clears the toast; the feedback is the switch itself.
      await page.waitForURL(/\/tables(\?|$)/)
      await page.waitForLoadState('load')
      expect
        .soft(await cookieWs(page), 'cookie continua no ambiente arquivado')
        .not.toBe(ws.slug)
      await expect
        .soft(page.getByTestId('workspace-switcher'))
        .not.toContainText(ws.name)
      await page.goto('/tables')
      await expect.soft(page.getByTestId('route-error-page')).toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await archiveWorkspace(master, ws._id)
      await master.dispose()
    }
  })

  // covers: F-WS-006 F-WS-007 F-WS-002
  test('WS-05b empty states and skeleton of the workspaces list', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    // There is no way to really empty the instance: the list response is swapped for an empty list.
    await page.route(
      (u) =>
        u.pathname === '/workspaces' &&
        u.searchParams.get('trashed') === 'true',
      (r) => r.fulfill({ json: { data: [] } }),
    )
    await openWorkspaces(page)
    await page.getByRole('button', { name: 'Ver arquivados' }).click()
    // The empty state is drawn twice: the desktop table (`hidden md:block`) and the mobile
    // list (view.tsx). This screen uses the kit `Table`, not the DataTable, so there is no
    // `data-table-body`; scoped to the table, the one visible at this viewport.
    const tableBody = page.getByRole('table')
    await expect
      .soft(
        tableBody.getByText(
          // view.tsx: the message already ends with a period; the extra one of the old string is gone.
          'Nenhum ambiente arquivado. Ambientes arquivados aparecem aqui.',
        ),
      )
      .toBeVisible()
    await page.getByRole('button', { name: 'Ver ativos' }).click()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Empty actives: the list comes from SSR and the cache (staleTime 60 s). After the cache expires, the
    // client navigation refetches, which here comes back empty. The browser clock advances the
    // 61 s (_doc-lib/playwright.md#docs/clock), installed before the page.
    await page.clock.install()
    await page.goto('/tables')
    await page.route(
      (u) =>
        u.pathname === '/workspaces' &&
        u.searchParams.get('trashed') !== 'true',
      async (r) => {
        await new Promise((done) => setTimeout(done, 800))
        await r.fulfill({ json: { data: [] } })
      },
    )
    await page.clock.fastForward(61_000)
    await sidebarItem(page, 'Ambientes').first().click()
    await expect
      .soft(tableBody.getByText('Nenhum ambiente visível para você'))
      .toBeVisible({ timeout: 15_000 })
    // Title and hint are separate elements in DataTableEmpty (view.tsx:137-142).
    await expect
      .soft(tableBody.getByText('Peça acesso a um administrador da instância.'))
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-05c workspaces table header and body aligned', async ({
    page,
    errors,
  }) => {
    await openWorkspaces(page)
    const ths = await page.locator('thead tr').first().locator('th').count()
    const tds = page.locator('tbody tr').first().locator('td')
    await expect
      .soft(tds, 'corpo com numero de celulas diferente do cabecalho')
      .toHaveCount(ths)
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test('WS-01 F-WS-001 entry through "Gerenciar ambientes" in the selector', async ({
  page,
  errors,
}) => {
  await page.goto('/tables')
  await page.getByTestId('workspace-switcher').click()
  await page.getByRole('menuitem', { name: 'Gerenciar ambientes' }).click()
  await expect(page).toHaveURL(/\/workspaces$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ambientes' }),
  ).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})
