import { ANON, actor } from './support/actors'
import { ok, signIn } from './support/api'
import { waitHydrated } from './support/auth'
import {
  countRequests,
  expectToast,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import {
  MASTER_EMAIL,
  MASTER_PASSWORD,
  SYSTEM_NAME,
  WS_A,
  resetRateLimit,
} from './support/env'
import { typed } from './support/narrow'
import {
  allowAnon,
  allowKnownUncaught,
  cookie,
  email,
  password,
  submit,
  tempUser,
  tempWorkspace,
  trackApi,
} from './support/session'
import { expect, test } from './support/test'

/**
 * AUTH-01 to AUTH-03 (docs/USER-FLOWS.md 2.2): sign-in screen `/` (routes/_authentication/-components/sign-in.tsx).
 * Anonymous context; wrong password only with a disposable user (the lockout is by IP+email).
 */
test.use({ storageState: ANON })

// covers: F-AUTH-001 F-AUTH-005 F-AUTH-007 F-AUTH-008 F-AUTH-009 F-AUTH-010 F-AUTH-011 F-AUTH-012 F-AUTH-014
// covers: F-AUTH-015 F-AUTH-016 F-AUTH-017 F-AUTH-018 F-AUTH-019 F-AUTH-020 F-AUTH-021 F-AUTH-022 F-AUTH-077
// covers: F-RT-002 F-RT-005 F-RT-058 F-RT-061 F-RT-075
test('AUTH-01 successful sign-in (registered)', async ({
  page,
  errors,
  axe,
}) => {
  allowAnon(errors)
  const reg = actor('registered')
  await page.goto('/')
  await waitHydrated(page)

  // Shell and texts of the public screen.
  await expect(page.getByTestId('auth-layout')).toBeVisible()
  await expect(page.getByTestId('sign-in-page')).toBeVisible()
  await expect(page.locator('[data-slot="auth-shell"]')).toBeVisible()
  const brand = page.locator('aside[data-slot="brand-panel"]')
  await expect
    .soft(brand)
    .toContainText('Construa aplicações sem escrever todo o código')
  await expect
    .soft(brand)
    .toContainText(
      'Tabelas, formulários, dashboards e automações numa plataforma só.',
    )
  for (const t of [
    'Tabelas dinâmicas',
    'Formulários & dashboards',
    'Automações',
  ])
    await expect.soft(brand.locator('li', { hasText: t })).toBeVisible()
  const site = brand.getByRole('link', { name: /lowcodejs\.org/ })
  await expect.soft(site).toHaveAttribute('href', 'https://lowcodejs.org')
  await expect.soft(site).toHaveAttribute('target', '_blank')
  await expect.soft(site).toHaveAttribute('rel', /noopener/)
  // No fake app preview with made-up numbers (`_standards/frontend.md` §10.8):
  // the panel shows the brand, the pitch and the three features.
  await expect.soft(brand.getByText('registros hoje')).toHaveCount(0)

  await expect(page.getByText('Entrar', { exact: true }).first()).toBeVisible()
  await expect(
    page.getByText('Faça login para acessar a plataforma'),
  ).toBeVisible()
  await expect.soft(page).toHaveTitle(`Login - ${SYSTEM_NAME}`)
  await expect
    .soft(page.getByLabel('E-mail'))
    .toHaveAttribute('placeholder', 'exemplo@mail.com')
  // `exact`: the eye button is named "Mostrar senha" (FE-100) and would match by substring.
  await expect
    .soft(page.getByLabel('Senha', { exact: true }))
    .toHaveAttribute('placeholder', '••••••••')

  // Links (the `sign-up-link` test-id is duplicated: by name).
  await expect
    .soft(page.getByRole('link', { name: 'Esqueceu a senha?' }))
    .toHaveAttribute('href', '/forgot-password')
  await expect
    .soft(page.getByRole('link', { name: 'Criar conta' }))
    .toHaveAttribute('href', '/sign-up')
  await expect
    .soft(
      page.getByTestId('sign-up-link'),
      'data-testid sign-up-link duplicado (sign-in.tsx:217/234)',
    )
    .toHaveCount(1)

  // The eye toggles the type.
  await password(page).fill('abc')
  await expect(password(page)).toHaveAttribute('type', 'password')
  await page.getByTestId('sign-in-password-toggle-btn').click()
  await expect(password(page)).toHaveAttribute('type', 'text')
  await page.getByTestId('sign-in-password-toggle-btn').click()
  await expect(password(page)).toHaveAttribute('type', 'password')
  await expect
    .soft(
      page.getByTestId('sign-in-password-toggle-btn'),
      'aria-label em ingles',
    )
    .toHaveAttribute('aria-label', /senha/i)
  await axe('login')

  // Submit: button disabled while pending; order of the requests.
  const seen = trackApi(
    page,
    /^\/(authentication\/sign-in|profile|workspaces|menu)$/,
  )
  await page.route(
    (u) => u.pathname === '/authentication/sign-in',
    async (r) => {
      await new Promise((res) => setTimeout(res, 600))
      await r.fallback()
    },
  )
  await email(page).fill(reg.email)
  await password(page).fill(reg.password)
  await submit(page).click()
  await expect.soft(submit(page)).toBeDisabled()
  await expectToast(page, 'success', 'Login realizado com sucesso.')
  await expect
    .soft(toast(page, 'success', 'Seja bem-vindo.').first())
    .toBeVisible()
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('private-layout')).toBeVisible()
  await expect.soft(page).not.toHaveURL(/\/$/)
  await expect.soft(page).toHaveURL(/\/tables/)
  const order = seen.map((s) => `${s.method} ${s.path}`)
  // The workspace is elected (cookie) before the profile, so the capabilities come from the right plan
  // (mutations.ts signIn, GRP-01/MENU-06).
  const idx = [
    'POST /authentication/sign-in',
    'GET /workspaces',
    'GET /profile',
    'GET /menu',
  ].map((s) => order.indexOf(s))
  expect
    .soft(
      idx.every((i) => i >= 0),
      `requisicoes do login: ${order.join(', ')}`,
    )
    .toBe(true)
  expect
    .soft(idx, 'ordem sign-in -> workspaces -> profile -> menu')
    .toEqual([...idx].sort((a, b) => a - b))
  expect.soft(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(WS_A)
  await expect.soft(page.getByTestId('workspace-switcher')).toBeVisible()

  // Back does not return to sign-in (replace) and `/` while signed in leads to the home route.
  await page.goBack()
  await expect.soft(page.getByTestId('sign-in-page')).toBeHidden()
  await page.goto('/')
  await expect.soft(page).not.toHaveURL(/localhost:\d+\/$/)
  await expect.soft(page.getByTestId('sign-in-page')).toBeHidden()
  await page.goto('/sign-up')
  await expect
    .soft(page, '/sign-up logado vai para a rota inicial')
    .not.toHaveURL(/\/sign-up/)
  // Repeated GETs within < 1 s right after sign-in (sign-in already fetched /profile and /workspaces and the
  // onSuccess `queryClient.clear()` throws them away): reported here, allowed in the other tests.
  const dups = errors
    .all()
    .filter((e) => e.kind === 'dup-request')
    .map((e) => String(e.detail.url))
  expect.soft([...new Set(dups)], 'requisicoes duplicadas no login').toEqual([])
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-015 F-AUTH-016 F-AUTH-017
test('AUTH-01a empty fields show validation on blur and nothing is sent', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await page.goto('/')
  await waitHydrated(page)
  const posts = countRequests(page, 'POST', /\/authentication\/sign-in$/)
  await email(page).focus()
  await password(page).focus()
  await expect.soft(page.getByText('Informe o email')).toBeVisible()
  await page.getByText('Faça login para acessar a plataforma').click()
  await expect.soft(page.getByText('Informe a senha')).toBeVisible()
  await submit(page).click()
  await expect(page.getByText('Informe o email')).toBeVisible()
  await email(page).fill('nao-e-email')
  await email(page).blur()
  await expect.soft(page.getByText('Digite um email válido')).toBeVisible()
  await submit(page).click()
  // Anchor: the invalid submit ran (react-hook-form focuses the first field with error).
  await expect(email(page)).toBeFocused()
  expect(posts(), 'form invalido nao pode chamar a API').toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-016
test('AUTH-01b e-mail with spaces is trimmed while typing', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await page.goto('/')
  await waitHydrated(page)
  await email(page).pressSequentially('  registered @e2e.local ')
  await expect.soft(email(page)).toHaveValue('registered@e2e.local')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-015 F-AUTH-019
test('AUTH-01c Enter on the password field submits the form', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  const u = await tempUser('enter')
  await page.goto('/')
  await waitHydrated(page)
  await email(page).fill(u.email)
  await password(page).fill(u.password)
  const res = waitApi(page, 'POST', /\/authentication\/sign-in$/)
  await password(page).press('Enter')
  expect((await res).status()).toBe(204)
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-026 F-AUTH-027
test('AUTH-01d 5xx on sign-in becomes a toast with "Tentar de novo"; failure on /workspaces undoes the session', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 500 })
  errors.allow({ kind: 'toast-error', text: /Erro ao fazer login/ })
  allowKnownUncaught(errors)
  const u = await tempUser('err')
  await page.goto('/')
  await waitHydrated(page)
  await force500(page, /\/authentication\/sign-in$/, 'POST')
  await email(page).fill(u.email)
  await password(page).fill(u.password)
  await submit(page).click()
  await expectToast(page, 'error', 'Erro ao fazer login')
  await expect
    .soft(toast(page, 'error', 'Erro forçado pelo teste').first())
    .toBeVisible()
  await expect
    .soft(page.getByRole('button', { name: 'Tentar de novo' }))
    .toBeVisible()
  await expect.soft(email(page)).toHaveValue(u.email)
  await expect.soft(password(page)).toHaveValue(u.password)
  await page.unrouteAll({ behavior: 'ignoreErrors' })

  // Partial failure: sign-in ok, /workspaces 500 -> POST sign-out and an error on screen.
  await force500(page, /^\/workspaces$/, 'GET')
  const signOut = waitApi(page, 'POST', /\/authentication\/sign-out$/)
  await page
    .getByRole('button', { name: 'Tentar de novo' })
    .click()
    .catch(() => submit(page).click())
  expect
    .soft((await signOut).status(), 'falha parcial deveria desfazer a sessao')
    .toBe(200)
  await expect.soft(page.getByTestId('sign-in-page')).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.reload()
  await expect
    .soft(
      page.getByTestId('sign-in-page'),
      'F5 depois da falha nao pode entrar logado',
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-006 F-AUTH-023 F-RT-059 F-RT-060 F-RT-061
test('AUTH-02 sign-in with an external home menu leaves the app (and javascript: is rejected)', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  // A script error from the external destination site is not the app's.
  errors.allow({ kind: 'pageerror', url: /^https:\/\/example\.com/ })
  // Disposable workspace: its home menu only affects the user created in it.
  const ws = await tempWorkspace()
  try {
    const u = await tempUser('ext', { api: ws.api, group: ws.registered })
    // `javascript:` does not pass the server (and the menu form rejects it too).
    const bad = await ws.api.post('/menu', {
      data: {
        name: 'JS',
        type: 'EXTERNAL',
        url: 'javascript:alert(1)',
        isInitial: true,
      },
    })
    expect
      .soft(bad.status(), 'menu javascript: deveria ser recusado com 4xx')
      .toBeGreaterThanOrEqual(400)
    expect.soft(bad.status()).toBeLessThan(500)

    const menu = await ok<{ _id: string }>(
      await ws.api.post('/menu', {
        // Explicit visibility: without it REGISTERED does not get the menu on GET /menu.
        data: {
          name: 'Site externo',
          type: 'EXTERNAL',
          url: 'https://example.com/',
          isInitial: true,
          visibility: { kind: 'GROUP', group: ws.registered },
        },
      }),
    )
    await page.route('https://example.com/**', (r) =>
      r.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<h1>externo</h1>',
      }),
    )

    await page.goto('/')
    await waitHydrated(page)
    await email(page).fill(u.email)
    await password(page).fill(u.password)
    await submit(page).click()
    await page.waitForURL(/example\.com/, { timeout: 30_000 })
    await expect
      .soft(
        toast(page, 'success', 'Login realizado com sucesso.'),
        'externo nao mostra toast',
      )
      .toHaveCount(0)

    // Signed in opening `/`: the layout guard also leads to the external URL. Checked on the SSR redirect:
    // `page.route` only sees the first URL of a redirect chain, so a `goto` would leave the
    // sandbox for the real example.com (class-page.md, route).
    const home = await page.request.get('/', { maxRedirects: 0 })
    expect.soft(home.status()).toBeGreaterThanOrEqual(300)
    expect.soft(home.status()).toBeLessThan(400)
    expect.soft(home.headers()['location']).toMatch(/^https:\/\/example\.com/)

    // A home menu in the trash is ignored: lands on /tables.
    await ok(await ws.api.patch(`/menu/${menu._id}/archive`))
    await page.goto('/')
    await expect
      .soft(page, 'menu inicial na lixeira deveria ser ignorado')
      .toHaveURL(/\/tables/)
  } finally {
    await ws.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-024 F-AUTH-025 F-AUTH-078
test('AUTH-03 wrong password: 401 on the field, no toast; 6th attempt 429 with a message', async ({
  page,
  errors,
}) => {
  resetRateLimit()
  errors.allow({ kind: 'http', status: 401 })
  errors.allow({ kind: 'http', status: 429, url: /sign-in/ })
  const u = await tempUser('senha')
  try {
    await page.goto('/')
    await waitHydrated(page)
    const refresh = countRequests(page, 'POST', /refresh-token$/)
    await email(page).fill(u.email)
    await password(page).fill('Errada@123')
    for (let i = 1; i <= 5; i++) {
      const res = waitApi(page, 'POST', /\/authentication\/sign-in$/)
      await submit(page).click()
      const r = await res
      expect(r.status()).toBe(401)
      expect
        .soft(typed<{ code: string }>(await r.json()).code)
        .toBe('INVALID_CREDENTIALS')
    }
    await expect
      .soft(page.getByText('E-mail ou senha inválidos'))
      .toHaveCount(2)
    await expect
      .soft(toast(page, 'error'), 'senha errada nao pode virar toast generico')
      .toHaveCount(0)
    await expect.soft(email(page)).toHaveValue(u.email)
    await expect.soft(password(page)).toHaveValue('Errada@123')
    expect.soft(refresh(), '401 do sign-in nao pode disparar refresh').toBe(0)

    const res6 = waitApi(page, 'POST', /\/authentication\/sign-in$/)
    await submit(page).click()
    const r6 = await res6
    expect(r6.status()).toBe(429)
    expect
      .soft(typed<{ code: string }>(await r6.json()).code)
      .toBe('TOO_MANY_REQUESTS')
    await expect
      .soft(
        page.getByText(/Muitas tentativas/),
        '429 sem feedback na tela (form.setError root nao renderizado)',
      )
      .toBeVisible()
    // The error without a field becomes a toast (FE-029): it is the 429 feedback, not an unexpected error.
    errors.allow({ kind: 'toast-error', text: /Muitas tentativas/ })
    const uncaught = errors.all().filter((e) => e.kind === 'pageerror')
    expect
      .soft(
        uncaught.map((e) => e.detail.message),
        'rejeicao nao tratada do mutateAsync no submit (F-AUTH-078)',
      )
      .toEqual([])
    errors.allow({ kind: 'pageerror' }) // already reported on the line above
  } finally {
    resetRateLimit()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-024
test('AUTH-03a unknown e-mail answers the same as a wrong password (no enumeration)', async ({
  page,
  errors,
}) => {
  resetRateLimit()
  errors.allow({ kind: 'http', status: 401 })
  try {
    await page.goto('/')
    await waitHydrated(page)
    await email(page).fill(`ninguem-${Date.now()}@e2e.local`)
    await password(page).fill('Errada@123')
    const res = waitApi(page, 'POST', /\/authentication\/sign-in$/)
    await submit(page).click()
    const r = await res
    expect(r.status()).toBe(401)
    const body = typed<{ code: string; errors?: Record<string, string> }>(
      await r.json(),
    )
    expect.soft(body.code).toBe('INVALID_CREDENTIALS')
    await expect
      .soft(page.getByText('E-mail ou senha inválidos').first())
      .toBeVisible()
    expect
      .soft(
        errors.all().filter((e) => e.kind === 'pageerror'),
        'Uncaught (in promise) no submit (F-AUTH-078)',
      )
      .toHaveLength(0)
    errors.allow({ kind: 'pageerror' })
  } finally {
    resetRateLimit()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-013
test('AUTH-01e custom sign-in background replaces the brand panel', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  // Instance setting: without X-Workspace (with it the write does not reach /setting/public).
  const api = await signIn(MASTER_EMAIL, MASTER_PASSWORD)
  const bg = 'http://localhost:3000/storage/logo-large.webp'
  try {
    await ok(await api.put('/setting', { data: { LOGIN_BACKGROUND_URL: bg } }))
    await page.goto('/')
    const brand = page.locator('aside[data-slot="brand-panel"]')
    await expect
      .soft(brand.locator('img.object-cover'))
      .toHaveAttribute('src', /logo-large\.webp/)
    await expect
      .soft(brand.locator('img.object-cover'))
      .toHaveAttribute('aria-hidden', 'true')
    await expect.soft(brand).not.toContainText('Construa aplicações')
  } finally {
    await api.put('/setting', { data: { LOGIN_BACKGROUND_URL: null } })
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
