import { ANON } from './support/actors'
import { apiAsActor, listRows, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests, waitApi } from './support/base-ui'
import { WS_A, uniq } from './support/env'
import { defined } from './support/narrow'
import {
  allowAnon,
  allowPrivateDenial,
  goToSignIn,
  loginLink,
  on,
  privateOutcome,
  registerButtonState,
  setWorkspaceCookie,
  tempUser,
  trackApi,
} from './support/session'
import { expect, test } from './support/test'

/**
 * AUTH-09 to AUTH-11 (docs/USER-FLOWS.md 2.2): anonymous on public, private and survey tables
 * (routes/_private/layout.tsx:68-83, tables/$slug/-components/table-view.tsx and row-detail.tsx) and link with
 * workspace (routes/_private/w/$workspace/$.tsx).
 */
test.use({ storageState: ANON })

// covers: F-RT-048 F-RT-049 F-RT-071 F-RT-074 F-RT-095 F-RT-097
test('AUTH-09 anonymous on a public table sees list and detail without going to sign-in', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  const s = seed()
  const rows = defined(s.tables['e2e-publica']).rows

  // Without the workspace prefix (no cookie): record what happens.
  errors.allow({ kind: 'http', status: 404, url: /\/tables\/e2e-publica/ })
  // A visitor gets 401 (not 404) for a slug the plan does not see.
  errors.allow({ kind: 'http', status: 401, url: /\/tables\/e2e-publica/ })
  errors.allow({ kind: 'console', text: /401 \(Unauthorized\)/ })
  errors.allow({ kind: 'error-screen' })
  await page.goto('/tables/e2e-publica')
  await waitHydrated(page)
  await expect
    .soft(page, 'tabela publica nao pode mandar para o login')
    .toHaveURL(/\/tables\/e2e-publica$/)
  // Anchor: the table settles on the list or on the "private table" screen.
  await expect(
    page
      .getByText('E2E Publica 1')
      .first()
      .or(page.getByText('Esta tabela é privada')),
  ).toBeVisible()
  const listed = await page.getByText('E2E Publica 1').first().isVisible()
  test.info().annotations.push({
    type: 'AUTH-09',
    description: `anonimo sem cookie de ambiente em /tables/e2e-publica: ${(listed && 'lista') || 'sem lista (API responde 404 no plano da instalacao)'}`,
  })
  await page.context().clearCookies()

  // Link with workspace: writes the cookie and reloads on the table.
  const apiCalls = trackApi(page, /./)
  await page.goto(`/w/${WS_A}/tables/e2e-publica`)
  await page.waitForURL(on('/tables/e2e-publica'), { timeout: 30_000 })
  await page.waitForLoadState('load')
  await expect(loginLink(page).first()).toBeVisible()
  await expect
    .soft(
      page.getByTestId('login-btn'),
      'data-testid login-btn nao chega ao DOM (sobrescrito por login-link)',
    )
    .toHaveCount(1)
  await expect.soft(page.getByTestId('app-sidebar')).toHaveCount(0)
  for (const n of [1, 2, 3])
    await expect.soft(page.getByText(`E2E Publica ${n}`).first()).toBeVisible()
  // Anonymous does not create (CREATE_ROW belongs to the REGISTERED group): no "Registro" button.
  await expect
    .soft(page.getByRole('link', { name: 'Registro', exact: true }))
    .toHaveCount(0)
  const bad401 = apiCalls.filter(
    (c) => c.status === 401 && /^\/tables\//.test(c.path),
  )
  expect.soft(bad401, '401 em rows/table para tabela publica').toEqual([])

  // Record detail.
  await page.goto(`/tables/e2e-publica/row/${rows[0]}`)
  await expect(page.getByTestId('row-detail-page')).toBeVisible()
  await expect
    .soft(page.getByTestId('row-detail-page'))
    .toContainText('E2E Publica 1')
  await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
  const baseUi = errors
    .all()
    .filter(
      (e) => e.kind === 'console' && /nativeButton/.test(String(e.detail.text)),
    )
  expect
    .soft(
      baseUi,
      'aviso do Base UI no botao Entrar do cabecalho (login-button.tsx: Button com render Link)',
    )
    .toHaveLength(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-09a public form: blur does not trigger anonymous auto-save', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  const saves = countRequests(page, 'PATCH', /\/tables\/e2e-pesquisa\/rows/)
  // Fake timers: the auto-save debounce runs on `runFor`, no fixed wait (docs/clock).
  await page.clock.install()
  await page.goto(`/w/${WS_A}/tables/e2e-pesquisa/row/new`)
  // The create form lives at row/new (commit 02376b440); the old /row path only redirects there.
  await page.waitForURL(on('/tables/e2e-pesquisa/row/new'), { timeout: 30_000 })
  await page.waitForLoadState('load')
  const name = page.getByLabel('Nome', { exact: false }).first()
  await expect(
    name,
    'formulario de pesquisa deveria abrir para anonimo',
  ).toBeVisible()
  await name.fill(`Anon ${uniq()}`)
  await page.keyboard.press('Tab')
  // Past the auto-save debounce (300 ms in use-auto-save.ts): a save would be sent by now.
  await page.clock.runFor(1_000)
  expect.soft(saves(), 'auto-save anonimo').toBe(0)
  await expect.soft(page.getByText('Falha ao salvar')).toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-09b plugins do not show for anonymous users', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  const ext = countRequests(page, 'GET', /\/extensions\/active$/)
  await page.goto(`/w/${WS_A}/tables/e2e-publica`)
  await page.waitForURL(on('/tables/e2e-publica'), { timeout: 30_000 })
  await expect(page.getByText('E2E Publica 1').first()).toBeVisible()
  expect.soft(ext(), 'anonimo nao busca extensoes ativas').toBe(0)
  await expect
    .soft(page.getByRole('button', { name: /Copiar link|Registrar IP/ }))
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-RT-072
test('AUTH-09c public table settings subroute leads to sign-in', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await page.goto(`/w/${WS_A}/tables/e2e-publica`)
  await page.waitForURL(on('/tables/e2e-publica'), { timeout: 30_000 })
  for (const sub of ['detail', 'edit', 'methods', 'field/new']) {
    await page.goto(`/tables/e2e-publica/${sub}`)
    await expect
      .soft(page, `/tables/e2e-publica/${sub} anonimo`)
      .toHaveURL(/localhost:\d+\/(?:\?redirect=[^&]+)?$/)
  }
  await expect.soft(page.getByTestId('sign-in-page')).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-10 anonymous on a private table', async ({ page, errors }) => {
  allowPrivateDenial(errors)

  // (a) Private: Acesso negado + sign-in button; no data in the HTML.
  await page.goto(`/w/${WS_A}/tables/e2e-privada`)
  await page.waitForURL((u) => /^\/(tables\/e2e-privada)?$/.test(u.pathname), {
    timeout: 30_000,
  })
  await page.waitForLoadState('load')
  const denied = page.getByText('Acesso negado')
  await expect(denied.or(page.getByTestId('sign-in-page')).first()).toBeVisible(
    { timeout: 20_000 },
  )
  test.info().annotations.push({
    type: 'AUTH-10a',
    description: await privateOutcome(page),
  })
  const html = await page.content()
  expect
    .soft(html.includes('E2E Privada 1'), 'dado da tabela privada no HTML')
    .toBe(false)
  expect.soft(errors.unexpected()).toEqual([])
  // Both outcomes are valid; the message and the button only exist on the access denied screen.
  test.skip(
    !(await denied.isVisible()),
    'o anonimo foi direto ao login: nao ha tela de acesso negado',
  )
  await expect
    .soft(page.getByText('Esta tabela é privada'), 'mensagem de tabela privada')
    .toBeVisible()
  await expect.soft(loginLink(page).first()).toBeVisible()
})

test('AUTH-10 anonymous on the survey form', async ({
  page,
  context,
  errors,
}) => {
  allowPrivateDenial(errors)
  // The workspace that the private table test's `/w/<workspace>/...` link left in the cookie.
  await setWorkspaceCookie(context, WS_A)
  // Survey: the form opens, the list is denied, submitting creates.
  await page.goto('/tables/e2e-pesquisa')
  await expect
    .soft(page.getByText('Apenas o dono pode visualizar tabelas de formulário'))
    .toBeVisible()
  await page.goto('/tables/e2e-pesquisa/row/new')
  const name = page.getByLabel('Nome', { exact: false }).first()
  await expect(
    name,
    'formulario de pesquisa deveria abrir para anonimo',
  ).toBeVisible()
  const value = `Pesquisa ${uniq()}`
  await name.fill(value)
  const res = waitApi(page, 'POST', /\/tables\/e2e-pesquisa\/rows$/)
  await page
    .getByRole('button', { name: /Salvar|Enviar/ })
    .first()
    .click()
  expect((await res).status()).toBeLessThan(300)
  const api = await apiAsActor('master')
  const list = await listRows(api, 'e2e-pesquisa', { search: value })
  await api.dispose()
  expect.soft(list.data, 'resposta anonima gravada').toHaveLength(1)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-10a "Registro" button stays enabled when the list fails', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 401, url: /\/tables\/e2e-pesquisa/ })
  errors.allow({ kind: 'http', status: 403, url: /\/tables\/e2e-pesquisa/ })
  errors.allow({ kind: 'error-screen' })
  await page.goto(`/w/${WS_A}/tables/e2e-pesquisa`)
  await page.waitForURL(on('/tables/e2e-pesquisa'), { timeout: 30_000 })
  await expect(page.getByRole('heading', { name: 'E2E Pesquisa' })).toBeVisible(
    { timeout: 30_000 },
  )
  const btn = page.getByRole('link', { name: 'Registro', exact: true })
  // Waits for the condition, not for a fixed time: the button only mounts after the table, and on the
  // first Vite dev compile the fixed 2.5 s gave 'ausente' with the button on its way.
  await btn.waitFor({ timeout: 15_000 }).catch(() => undefined)
  const state = await registerButtonState(btn)
  test.info().annotations.push({
    type: 'AUTH-10a',
    description: `botao Registro para anonimo na pesquisa: ${state}`,
  })
  // The button depends only on the table (CREATE_ROW PUBLIC and fields), not on the list: with the list
  // denied to the anonymous user it stays enabled (table-view.tsx, `disabled` only with the list pending).
  // 'ausente' here is the anonymous GET /tables/e2e-pesquisa rejected, not the button.
  expect
    .soft(state, 'anonimo chega ao formulario de pesquisa pela tabela')
    .toBe('habilitado')
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-10b /tables/new and /tables/create as anonymous end at sign-in without an error screen', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'error-screen', text: /Acesso negado/ }) // measured by the URL below
  for (const path of [
    '/tables/new',
    '/tables/new/blank',
    '/tables/create',
    '/tables/clone',
    '/tables/import-file',
    '/tables/schema-import',
  ]) {
    await page.goto(path)
    await page.waitForLoadState('load')
    await expect
      .soft(page, `${path} anonimo deveria ir ao login`)
      .toHaveURL(/localhost:\d+\/(?:\?redirect=[^&]+)?$/)
    await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-RT-055 F-RT-070
test('AUTH-11 link with workspace for a signed-out user', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 401, url: /\/tables\/e2e-todos-campos/ })
  errors.allow({ kind: 'http', status: 403, url: /\/tables\/e2e-todos-campos/ })
  const id = defined(defined(seed().tables['e2e-todos-campos']).rows[0])
  const link = `/w/${WS_A}/tables/e2e-todos-campos/row/${id}`
  await page.goto(link)
  await page.waitForURL((u) => !u.pathname.startsWith('/w/'), {
    timeout: 30_000,
  })
  await page.waitForLoadState('load')
  // The private table view (with "Acesso negado" + Entrar) can show for a moment before the
  // record route sends to sign-in: the outcome is the sign-in URL with the link in `redirect`.
  await expect
    .soft(page)
    .toHaveURL(/localhost:\d+\/\?redirect=[^&]+$/, { timeout: 20_000 })
  await expect(
    page.getByTestId('sign-in-page').or(loginLink(page)).first(),
  ).toBeVisible({ timeout: 20_000 })
  const where = page.url()
  const loginVisible = await page.getByTestId('sign-in-page').isVisible()
  test.info().annotations.push({
    type: 'AUTH-11',
    description: `anonimo no link: ${where} (tela de login: ${loginVisible})`,
  })
  // eslint-disable-next-line playwright/prefer-web-first-assertions -- the snapshot feeds the annotation and the branch below; a retrying assertion would not
  expect
    .soft(
      loginVisible,
      'link com ambiente para anonimo deveria ir ao login (mostra "Acesso negado" + Entrar)',
    )
    .toBe(true)
  await goToSignIn(page)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()

  const u = await tempUser('link')
  await waitHydrated(page)
  await page.getByLabel('E-mail', { exact: true }).fill(u.email)
  await page.getByLabel('Senha', { exact: true }).fill(u.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
  await expect
    .soft(page, 'depois do login deveria voltar ao link (perda de destino)')
    .toHaveURL(new RegExp(`/tables/e2e-todos-campos/row/${id}`))
  // The fresh user joins as REGISTERED, and e2e-todos-campos gives VIEW_ROW to that group
  // (the fixture table permissions): back on the link, the record opens.
  await expect
    .soft(page.getByRole('heading', { level: 1, name: 'Registro01' }))
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})
