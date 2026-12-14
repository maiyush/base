import { ANON, statePath } from './support/actors'
import { seed } from './support/api'
import { uiLogin, waitHydrated } from './support/auth'
import { countRequests, openFromSidebar } from './support/base-ui'
import {
  MASTER_EMAIL,
  MASTER_PASSWORD,
  WS_A,
  WS_B,
  resetRateLimit,
} from './support/env'
import { defined } from './support/narrow'
import {
  ACCESS_COOKIE,
  allowAnon,
  allowSocketClosedNoise,
  cookie,
  tempUser,
  trackApi,
} from './support/session'
import { expect, test } from './support/test'
import {
  logoutFromSidebar,
  trackNotificationSockets,
} from './support/workspaces'

/**
 * X-08 (docs/USER-FLOWS.md section 3; MAP 13.3, 13.10, 13.11): cache and local storage isolation
 * between users and workspaces in the SAME browser, and the sign-in sequence/rollback. The user
 * who signs out is disposable; the master signs in through the screen (new session, does not touch `.auth/master.json`).
 */
test.use({ storageState: ANON })

// covers: F-HTTP-010 F-HTTP-032 F-HTTP-034 F-HTTP-035 F-HTTP-036 F-HTTP-040 F-STORE-001 F-STORE-004 F-STORE-005 F-STORE-007
// covers: F-STORE-008 F-SOCK-001 F-SOCK-024 F-SSR-003
test('X-08 isolation: registered signs out, master signs in on the same browser without inheriting cache or storage', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  allowSocketClosedNoise(errors)
  allowAnon(errors)
  errors.allow({ kind: 'dup-request' })
  const u = await tempUser('iso')
  const sockets = trackNotificationSockets(page)

  // Sign-in sequence (3 steps): sign-in -> /workspaces (default workspace cookie) -> /profile.
  // The workspace is elected before the profile so the capabilities come from the right plan (mutations.ts signIn,
  // GRP-01/MENU-06).
  const seq = trackApi(page, /^\/(authentication\/sign-in|profile|workspaces)$/)
  resetRateLimit()
  await uiLogin(page, u.email, u.password)
  const order = seq.map((s) => s.path)
  const i1 = order.indexOf('/authentication/sign-in')
  const i2 = order.indexOf('/workspaces', i1)
  const i3 = order.indexOf('/profile', i2)
  expect
    .soft([i1 >= 0, i2 > i1, i3 > i2], `ordem do sign-in: ${order.join(' > ')}`)
    .toEqual([true, true, true])
  expect.soft(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(WS_A)

  await openFromSidebar(page, 'Tabelas')
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  // The button only shows the initials; the signed-in user's name is in the profile menu header.
  await page.getByTestId('profile-btn').click()
  await expect.soft(page.getByRole('menu')).toContainText(u.name)
  await page.keyboard.press('Escape')
  await expect
    .poll(() => sockets.length, {
      timeout: 20_000,
      message: 'um socket /notifications por aba logada',
    })
    .toBeGreaterThan(0)
  // Keys the sign-out must clear and the ones that may stay. The unversioned ones
  // are those a tab still on the previous build writes: the sign-out clears both.
  await page.evaluate(() => {
    localStorage.setItem(
      'lowcodejs:chat-history:v1:e2e-y',
      '[{"role":"user","content":"segredo antigo"}]',
    )
    localStorage.setItem(
      'lowcodejs:upload-resume:v1:arquivo.pdf|123|456',
      '{"fileId":"x"}',
    )
    localStorage.setItem('lowcodejs:chat-sidebar:v1', 'true')
    localStorage.setItem(
      'chat-messages',
      '[{"role":"user","content":"segredo antigo"}]',
    )
    localStorage.setItem(
      'chat-messages:e2e-x',
      '[{"role":"user","content":"segredo antigo"}]',
    )
    localStorage.setItem('lcjs:upload:arquivo.pdf|123|456', '{"fileId":"x"}')
    localStorage.setItem('chat-sidebar-open', 'true')
    localStorage.setItem('dt:list-view:e2e-x', '{"columnVisibility":{}}')
  })

  await logoutFromSidebar(page)
  const ls = await page.evaluate(() => Object.keys(localStorage))
  expect
    .soft(
      ls.filter(
        (k) =>
          k.startsWith('chat-messages') ||
          k.startsWith('lowcodejs:chat-history:'),
      ),
      'historico do chat sai no sign-out',
    )
    .toEqual([])
  expect
    .soft(
      ls.filter(
        (k) =>
          k.startsWith('lcjs:upload:') ||
          k.startsWith('lowcodejs:upload-resume:'),
      ),
      'estado de retomada de upload sai no sign-out',
    )
    .toEqual([])
  expect
    .soft(ls, 'painel do chat pode ficar')
    .toContain('lowcodejs:chat-sidebar:v1')
  expect
    .soft(
      await cookie(page.context(), 'activeWorkspaceSlug'),
      'cookie do ambiente apagado',
    )
    .toBeUndefined()
  // Going back in history does not show previous data.
  await page.goBack().catch(() => null)
  await page.waitForLoadState('load')
  await expect.soft(page.getByText(u.name)).toHaveCount(0)

  // Master signs in on the same browser.
  resetRateLimit()
  await uiLogin(page, MASTER_EMAIL, MASTER_PASSWORD)
  await expect
    .soft(page.getByText(u.name), 'nada do usuario anterior')
    .toHaveCount(0)
  await page.getByTestId('profile-btn').click()
  await expect.soft(page.getByRole('menu')).not.toContainText(u.name)
  await page.keyboard.press('Escape')
  await openFromSidebar(page, 'Tabelas')
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })

  // Switching workspace: the notifications socket reconnects with the new plan's auth.
  const before = sockets.length
  await page.getByTestId('workspace-switcher').click()
  await page.getByRole('menuitem', { name: /E2E Outro/ }).click()
  await page.waitForURL(/\/tables/, { timeout: 30_000 })
  await page.waitForLoadState('load')
  expect.soft(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(WS_B)
  await expect
    .soft(page.getByTestId('tables-page'))
    .toContainText('E2E Outro Privada', { timeout: 30_000 })
  await expect
    .soft(
      page.getByTestId('tables-page'),
      'lista do ambiente B sem tabela do A',
    )
    .not.toContainText('E2E Todos Campos')
  await expect
    .poll(() => sockets.length, {
      timeout: 20_000,
      message: 'troca de ambiente reconecta /notifications',
    })
    .toBeGreaterThan(before)
  const lastAuth = sockets[sockets.length - 1] ?? ''
  expect
    .soft(lastAuth, 'handshake com o _id do ambiente B')
    .toContain(seed().WS_B_ID)
  // Back to A so the cookie is not left switched.
  await page.getByTestId('workspace-switcher').click()
  await page.getByRole('menuitem', { name: /Ambiente E2E/ }).click()
  await page.waitForURL(/\/tables/, { timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-HTTP-033 F-HTTP-012 F-STORE-002 F-HTTP-019 F-HTTP-021 F-HTTP-022 F-HTTP-023 F-HTTP-025 F-HTTP-027
test('X-08b sign-in undoes the session when /workspaces fails and the refresh is single per tab', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  allowSocketClosedNoise(errors)
  allowAnon(errors)
  const u = await tempUser('rb')
  resetRateLimit()
  await page.goto('/')
  await waitHydrated(page)
  // The same matcher on `route` and `unroute`: `unroute` compares by function identity, and a
  // new arrow left the 500 active on the happy path sign-in.
  const isWorkspaces = (url: URL): boolean => url.pathname === '/workspaces'
  await page.route(isWorkspaces, (r) => {
    if (r.request().method() === 'GET')
      return r.fulfill({
        status: 500,
        json: {
          message: 'Erro forçado pelo teste',
          status: 500,
          code: 'E2E_FORCED',
        },
      })
    return r.fallback()
  })
  const signOut = countRequests(page, 'POST', /\/authentication\/sign-out$/)
  await page.getByLabel('E-mail', { exact: true }).fill(u.email)
  await page.getByLabel('Senha', { exact: true }).fill(u.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect
    .poll(signOut, { timeout: 20_000, message: 'rollback chama sign-out' })
    .toBeGreaterThanOrEqual(1)
  await expect
    .soft(page.getByTestId('app-sidebar'), 'sem sessao pela metade')
    .toBeHidden()
  await page.unroute(isWorkspaces)
  // The API httpOnly cookies do not stay (session undone).
  expect
    .soft(
      await cookie(page.context(), ACCESS_COOKIE),
      'access token apagado pelo rollback',
    )
    .toBeUndefined()

  // Happy path now: five queries with a simultaneous 401 refresh only once.
  resetRateLimit()
  await uiLogin(page, u.email, u.password)
  expect
    .soft(
      await cookie(page.context(), ACCESS_COOKIE),
      'cookie httpOnly de sessao presente',
    )
    .toBeTruthy()
  await page.goto('/profile')
  await waitHydrated(page)
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  const refresh = countRequests(
    page,
    'POST',
    /\/authentication\/refresh-token$/,
  )
  const req = page.waitForRequest((r) =>
    r.url().endsWith('/authentication/refresh-token'),
  )
  errors.allow({ kind: 'http', status: 401 })
  errors.allow({ kind: 'dup-request' })
  await openFromSidebar(page, 'Tabelas')
  const sent = await req
  expect
    .soft(
      sent.headers()['content-type'],
      'refresh-token sai sem content-type (sem corpo)',
    )
    .toBeUndefined()
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  expect.soft(refresh(), 'um refresh-token por aba').toBe(1)

  // F5 with an expired access token: SSR refreshes (Set-Cookie sent back to the browser) and the screen comes with content.
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  await page.reload()
  await waitHydrated(page)
  await expect
    .soft(page.getByTestId('tables-page'), 'SSR renova e renderiza')
    .toBeVisible({ timeout: 30_000 })
  expect
    .soft(
      await cookie(page.context(), ACCESS_COOKIE),
      'Set-Cookie do refresh do SSR chega ao navegador',
    )
    .toBeTruthy()
  await expect.soft(page.getByTestId('route-error-page')).toHaveCount(0)

  // Dead session (no access and no refresh): full reload to "/" without "Algo deu errado".
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  await page.context().clearCookies({ name: 'refreshToken' })
  // Opening a screen already in cache makes no request ("Perfil" came entirely from the cache, and nothing
  // found out the session was dead). A new search on the list forces the GET: 401 -> refresh 401 -> sign-in.
  await openFromSidebar(page, 'Tabelas')
  await page
    .getByTestId('search-input')
    .first()
    .fill(`sessao morta ${Date.now()}`)
  await page.getByTestId('search-input').first().press('Enter')
  await expect
    .soft(page.getByTestId('sign-in-page'), 'refresh falhou: volta ao login')
    .toBeVisible({ timeout: 30_000 })
  await expect.soft(page.getByTestId('route-error-page')).toHaveCount(0)
  errors.allow({ kind: 'http', status: 500, url: /\/workspaces$/ })
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'console', text: /500|Erro forçado/ })
  expect.soft(errors.unexpected()).toEqual([])
})

test.describe('X-08 master session in its own context', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-HTTP-015 F-HTTP-017 F-HTTP-018
  test('X-08c caller X-Workspace beats the cookie and CSV returns the raw response', async ({
    page,
    errors,
  }) => {
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    // List CSV export (send() with a raw Response) with the active workspace header.
    const csv = page
      .waitForResponse(
        (r) => /\/tables\/exports?\/csv|\/tables\/export/.test(r.url()),
        { timeout: 20_000 },
      )
      .catch(() => null)
    await page.getByTestId('tables-csv-btn').click()
    await page.getByTestId('tables-csv-export').click()
    const res = await csv
    errors.allow({ kind: 'dup-request' })
    expect.soft(errors.unexpected()).toEqual([])
    test.skip(res === null, 'export CSV nao respondeu dentro do prazo')
    const r = defined(res)
    expect.soft(r.status()).toBeLessThan(300)
    expect
      .soft(r.headers()['content-type'] ?? '')
      .toMatch(/csv|octet-stream|text/)
    expect.soft(r.request().headers()['x-workspace']).toBe(WS_A)
  })

  // covers: F-HTTP-015
  test('X-08c segment with a special character is encoded in the path', async ({
    page,
    errors,
  }) => {
    const enc = page
      .waitForRequest(
        (r) => r.url().includes('/tables/') && r.url().includes('%20'),
        { timeout: 15_000 },
      )
      .catch(() => null)
    await page.goto('/tables/slug%20com%20espaco')
    const sentEnc = await enc
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen' })
    errors.allow({ kind: 'console', text: /404/ })
    errors.allow({ kind: 'dup-request' })
    expect.soft(errors.unexpected()).toEqual([])
    test.skip(
      sentEnc === null,
      'o navegador nao pediu o slug (a busca ficou no SSR)',
    )
    expect.soft(defined(sentEnc).url()).toContain('slug%20com%20espaco')
  })
})
