import type { Locator, Page, Route } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  clientNav,
  markWindow,
  nextFrame,
  openFromSidebar,
  stillSameWindow,
  toast,
} from './support/base-ui'
import { MASTER_EMAIL, resetRateLimit } from './support/env'
import { allowAnon, allowSessionSwitchNoise } from './support/session'
import { annotateWhen, expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * Route status screens and HTTP transport (docs/USER-FLOWS.md 2.19 ERR-*, MAP 13.1, 13.4, 13.5,
 * 13.6): 404, error screen with "Tentar Novamente", load failure, loading, access denied,
 * and the `request()` error envelope (network, timeout, non-JSON body) as seen by the user.
 */

const FORCED = {
  message: 'Erro forçado pelo teste',
  status: 500,
  code: 'E2E_FORCED',
}
const GENERIC =
  'Esta tela não conseguiu carregar. Tentar de novo costuma bastar.'

test.describe('ERR signed in', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-ERR-004 F-ERR-011 F-HTTP-043
  test('ERR-01 404: unknown route and unknown details land on "Página não encontrada"', async ({
    page,
    errors,
  }) => {
    const docStatus: Array<[string, number]> = []
    const routeNotFound = (): Locator =>
      page.getByTestId('route-not-found-page')
    // Unknown table/record: the table screen handles the 404 inside it or it becomes a route 404.
    // `.first()` on the `or`: the route 404 screen matches both ends (the container and the title).
    const handledInScreen = (): Locator =>
      routeNotFound()
        .or(page.getByText(/não encontrad[oa]|não existe/i))
        .first()
    const cases: Array<[string, () => Locator, string]> = [
      ['/nao-existe', routeNotFound, 'tela 404'],
      ['/tables/slug-inexistente-e2e', handledInScreen, '404 tratado'],
      ['/users/000000000000000000000000', routeNotFound, 'tela 404'],
      [
        '/tables/e2e-todos-campos/row/000000000000000000000000',
        handledInScreen,
        '404 tratado',
      ],
    ]
    for (const [path, screen, label] of cases) {
      const res = await page.goto(path)
      docStatus.push([path, res?.status() ?? 0])
      await waitHydrated(page)
      await expect
        .soft(screen(), `${path}: ${label}`)
        .toBeVisible({ timeout: 30_000 })
      await expect
        .soft(
          page.getByTestId('route-error-page'),
          `${path}: nunca "Algo deu errado" para 404`,
        )
        .toHaveCount(0)
    }
    // Texts and button of the 404 screen.
    await page.goto('/nao-existe')
    await waitHydrated(page)
    const nf = page.getByTestId('route-not-found-page')
    await expect(
      nf.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeVisible()
    await expect
      .soft(
        nf.getByText('O recurso que você procura não existe ou foi removido.'),
      )
      .toBeVisible()
    await nf.getByRole('link', { name: 'Voltar ao início' }).click()
    await expect.soft(page).not.toHaveURL(/nao-existe/)
    // Document HTTP status on a 404 (200 = SEO finding, low).
    const bad = docStatus.filter(([, s]) => s === 200)
    annotateWhen(bad.length > 0, {
      type: 'achado-baixa',
      description: `ERR-01: documento responde 200 na tela 404: ${bad.map(([p]) => p).join(', ')}`,
    })
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    errors.allow({ kind: 'console', text: /404|Not Found/i })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-ERR-001 F-ERR-002 F-ERR-003 F-ERR-008 F-ERR-013 F-HTTP-001 F-HTTP-003 F-HTTP-004 F-HTTP-039 F-HTTP-041
  test('ERR-02 error screen: 500 with 3 retries, "Tentar Novamente" without F5, 4xx with the message, network down', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    let hits = 0
    // The same matcher on `route` and `unroute`: `unroute` compares by function identity,
    // and a new arrow did not remove the route ("Tentar Novamente" kept getting the forced 500).
    const tablesPaginated = (u: URL): boolean =>
      u.pathname === '/tables/paginated'
    const handler = async (r: Route): Promise<void> => {
      hits += 1
      await r.fulfill({ status: 500, json: FORCED })
    }
    await page.goto('/profile')
    await waitHydrated(page)
    await markWindow(page)
    await page.route(tablesPaginated, handler)
    // The SSR loader fetches straight from the API: the error is measured on client navigation.
    await openFromSidebar(page, 'Tabelas')
    const screen = page.getByTestId('route-error-page')
    await expect(screen).toBeVisible({ timeout: 40_000 })
    await expect
      .soft(screen.getByRole('heading', { name: 'Algo deu errado' }))
      .toBeVisible()
    await expect.soft(screen.getByText(GENERIC)).toBeVisible()
    // 1 + 3 retries in the browser for 5xx (backoff 1 s, 2 s, 4 s).
    expect
      .soft(hits, 'GET /tables/paginated: 1 tentativa + 3 retentativas')
      .toBeGreaterThanOrEqual(4)
    expect.soft(hits).toBeLessThanOrEqual(5)
    await page.unroute(tablesPaginated, handler)
    await screen.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    expect
      .soft(await stillSameWindow(page), '"Tentar Novamente" recarrega sem F5')
      .toBe(true)

    // 4xx: no retry and with the server message.
    let hits4 = 0
    await page.goto('/profile')
    await waitHydrated(page)
    await page.route(tablesPaginated, async (r) => {
      hits4 += 1
      // 409, not 403: 403 becomes the "Acesso negado" screen (route-error.tsx), which hides the
      // backend technical message on purpose; the step measures the generic 4xx.
      await r.fulfill({
        status: 409,
        json: {
          message: 'Mensagem do servidor E2E',
          status: 409,
          code: 'E2E_CONFLICT',
        },
      })
    })
    await openFromSidebar(page, 'Tabelas')
    await expect(page.getByTestId('route-error-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page
          .getByTestId('route-error-page')
          .getByText('Mensagem do servidor E2E'),
      )
      .toBeVisible()
    expect.soft(hits4, '4xx nao tem retentativa').toBe(1)
    await page.unroute(tablesPaginated)

    // Network down (abort): status 0 NETWORK_ERROR; error screen with the generic text.
    await page.goto('/profile')
    await waitHydrated(page)
    await page.route(tablesPaginated, (r) => r.abort('failed'))
    await openFromSidebar(page, 'Tabelas')
    await expect(page.getByTestId('route-error-page')).toBeVisible({
      timeout: 40_000,
    })
    const net = page.getByText(
      'Não foi possível conectar ao servidor. Tente novamente.',
    )
    annotateWhen(
      !(await net
        .first()
        .isVisible()
        .catch(() => false)),
      {
        type: 'achado-baixa',
        description:
          'ERR-02: com a rede caida a tela mostra so o texto generico; "Não foi possível conectar ao servidor. Tente novamente." nao aparece em lugar visivel (F-ERR-013).',
      },
    )
    await expect
      .soft(page.getByTestId('route-error-page').getByText(GENERIC))
      .toBeVisible()
    await page.unroute(tablesPaginated)

    errors.allow({ kind: 'http', url: /\/tables\/paginated/ })
    errors.allow({ kind: 'requestfailed', url: /\/tables\/paginated/ })
    errors.allow({ kind: 'error-screen', text: /Algo deu errado/ })
    // The route boundary logs the errors the test triggers (500, 409, aborted network).
    errors.allow({
      kind: 'console',
      text: /500|409|Erro forçado|Mensagem do servidor|Failed to fetch|ERR_FAILED|Error in route match|NETWORK|Não foi possível conectar ao servidor/i,
    })
    errors.allow({ kind: 'dup-request', url: /\/tables\/paginated/ })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-ERR-006 F-ERR-007 F-ERR-009 F-TOAST-001 F-TOAST-003 F-HTTP-006
  test('ERR-02b records load failure ("Houve um problema" + "Tentar novamente") and route loading', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    await page.goto('/profile')
    await waitHydrated(page)
    // Loading: a slow response shows the pending state ("Carregando…" spinner or skeleton).
    // Same matcher in `route` and `unroute`: `unroute` compares functions by identity, so a
    // fresh arrow left the route active.
    const usersPaginated = (u: URL): boolean =>
      u.pathname === '/users/paginated'
    await page.route(usersPaginated, async (r) => {
      await new Promise((res) => setTimeout(res, 2500))
      await r.fallback()
    })
    await openFromSidebar(page, 'Usuários')
    const pending = page
      .locator('[data-slot="route-pending"]')
      .or(page.locator('[data-slot="skeleton"]').first())
    await expect
      .soft(pending.first(), 'pending imediato (defaultPendingMs 0)')
      .toBeVisible({ timeout: 2000 })
    await expect(
      page
        .getByTestId('users-page')
        .or(page.getByRole('heading', { name: 'Usuários' }))
        .first(),
    ).toBeVisible({ timeout: 30_000 })
    await page.unroute(usersPaginated)

    // Cancellation by the caller (screen unmounted mid-request): REQUEST_ABORTED does not become a visible error.
    const groupsPaginated = (u: URL): boolean =>
      u.pathname === '/user-group/paginated'
    await page.route(groupsPaginated, async (r) => {
      await new Promise((res) => setTimeout(res, 3000))
      await r.fallback().catch(() => null)
    })
    // Anchor: the delayed groups request leaving, then its outcome (aborted or answered).
    const groupsReq = page.waitForRequest((r) =>
      groupsPaginated(new URL(r.url())),
    )
    let groupsOutcome = ''
    page.on('requestfailed', (r) => {
      if (groupsPaginated(new URL(r.url()))) groupsOutcome = 'aborted'
    })
    page.on('requestfinished', (r) => {
      if (groupsPaginated(new URL(r.url()))) groupsOutcome = 'answered'
    })
    await openFromSidebar(page, 'Grupos')
    await groupsReq
    await openFromSidebar(page, 'Perfil')
    await expect.poll(() => groupsOutcome, { timeout: 10_000 }).not.toBe('')
    // The abort's error path (toast or message) would render on the next frame.
    await nextFrame(page)
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]'),
        'abort do chamador nao mostra toast',
      )
      .toHaveCount(0)
    await expect
      .soft(
        page.getByText('A requisição foi cancelada.'),
        'abort do chamador nao aparece',
      )
      .toHaveCount(0)
    await expect.soft(page.getByTestId('route-error-page')).toHaveCount(0)
    await page.unroute(groupsPaginated)

    // Table records load failure: LoadError with refetch.
    let fail = true
    await page.route(
      (u) => /\/tables\/e2e-alvo\/rows\/paginated$/.test(u.pathname),
      async (r) => {
        if (fail) return r.fulfill({ status: 500, json: FORCED })
        return r.fallback()
      },
    )
    await clientNav(page, '/tables/e2e-alvo')
    const le = page.getByTestId('load-error-page')
    await expect(le).toBeVisible({ timeout: 45_000 })
    await expect
      .soft(le.getByText('Houve um problema', { exact: true }))
      .toBeVisible()
    // The description is the screen message ("Houve um erro ao buscar dados de registros da tabela") or the
    // LoadError default; /Erro/ without `i` did not match "erro".
    await expect
      .soft(le.getByText(/Houve um problema ao carregar dados|erro/i).first())
      .toBeVisible()
    fail = false
    await le.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByTestId('table-list-view'))
      .toContainText('Alvo 1')

    errors.allow({ kind: 'http', url: /\/rows\/paginated/ })
    errors.allow({ kind: 'error-screen', text: /Houve um problema/ })
    errors.allow({ kind: 'console', text: /500|Erro forçado/ })
    errors.allow({ kind: 'toast-error' })
    errors.allow({ kind: 'dup-request', url: /\/rows\/paginated/ })
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('ERR anonymous: transport seen on sign-in', () => {
  test.use({ storageState: ANON })

  async function openLogin(page: Page): Promise<void> {
    resetRateLimit()
    await page.goto('/')
    await waitHydrated(page)
  }
  async function submit(
    page: Page,
    email = MASTER_EMAIL,
    password = 'Senha@Errada123',
  ): Promise<void> {
    await page.getByLabel('E-mail', { exact: true }).fill(email)
    await page.getByLabel('Senha', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Entrar' }).click()
  }

  // covers: F-HTTP-009 F-HTTP-011 F-ERR-010 F-TOAST-004 F-HTTP-002 F-VAL-006 F-HTTP-020 F-HTTP-013
  test('ERR-02c error envelope on the form: 502 HTML, 200 non-JSON, 422 per field, 401 without refresh', async ({
    page,
    errors,
  }) => {
    await openLogin(page)
    const signIn = (u: URL): boolean => u.pathname === '/authentication/sign-in'

    // 502 with proxy HTML: real status, "Erro inesperado. Tente novamente." in a toast with "Tentar de novo".
    let calls = 0
    await page.route(signIn, async (r) => {
      calls += 1
      await r.fulfill({
        status: 502,
        contentType: 'text/html',
        body: '<html><body>Bad Gateway</body></html>',
      })
    })
    await submit(page)
    const t = toast(page, 'error', /Erro ao fazer login/).first()
    await expect(t).toBeVisible({ timeout: 15_000 })
    await expect.soft(t).toContainText('Erro inesperado. Tente novamente.')
    const retry = t.getByRole('button', { name: 'Tentar de novo' })
    await expect.soft(retry).toBeVisible()
    await retry.click()
    await expect
      .poll(() => calls, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(2)
    // Fixed id per context: repeating the error does not stack toasts.
    await submit(page)
    // The third answer reached the page: its toast is the one that could stack.
    await expect
      .poll(() => calls, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(3)
    await expect(
      toast(page, 'error', /Erro ao fazer login/).first(),
    ).toBeVisible()
    expect
      .soft(
        await toast(page, 'error', /Erro ao fazer login/).count(),
        'toast de erro nao empilha',
      )
      .toBeLessThanOrEqual(1)
    await page.unroute(signIn)

    // 200 with a non-JSON body (maintenance page).
    await page.route(signIn, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html>manutencao</html>',
      }),
    )
    await submit(page)
    await expect
      .soft(
        page.getByText('O servidor respondeu num formato inesperado.').first(),
      )
      .toBeVisible({ timeout: 15_000 })
    await page.unroute(signIn)

    // 422 with `errors` becomes a field error (type server), no toast.
    await page.route(signIn, (r) =>
      r.fulfill({
        status: 422,
        json: {
          message: 'Dados invalidos',
          status: 422,
          code: 'INVALID_PAYLOAD_FORMAT',
          errors: { email: 'Email recusado pelo servidor E2E' },
        },
      }),
    )
    await submit(page)
    await expect
      .soft(page.getByText('Email recusado pelo servidor E2E'))
      .toBeVisible({ timeout: 15_000 })
    await page.unroute(signIn)

    // Real 401 INVALID_CREDENTIALS: does not trigger a refresh; error at the form root. POST with a JSON body.
    let refresh = 0
    page.on('request', (r) => {
      if (r.url().includes('/authentication/refresh-token')) refresh += 1
    })
    const req = page.waitForRequest(
      (r) => signIn(new URL(r.url())) && r.method() === 'POST',
    )
    await submit(page)
    const sent = await req
    expect
      .soft(
        sent.headers()['content-type'] ?? '',
        'POST com corpo leva application/json',
      )
      .toContain('application/json')
    await expect
      .soft(page.locator('[data-slot="field-error"], [role="alert"]').first())
      .toBeVisible({ timeout: 15_000 })
    // The field error is drawn from the 401 answer: a refresh would have started before it.
    expect.soft(refresh, '401 de senha errada nao chama refresh-token').toBe(0)

    allowAnon(errors)
    errors.allow({ kind: 'http', url: /\/authentication\/sign-in$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao fazer login/ })
    errors.allow({ kind: 'console', text: /502|422|401|Bad Gateway/ })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-HTTP-004 F-HTTP-005 F-HTTP-007 F-HTTP-008 F-ERR-013
  test('ERR-02d network down and the 15 s timeout show to the user with the transport text', async ({
    page,
    errors,
  }) => {
    test.setTimeout(120_000)
    await openLogin(page)
    const signIn = (u: URL): boolean => u.pathname === '/authentication/sign-in'
    await page.route(signIn, (r) => r.abort('failed'))
    await submit(page)
    await expect
      .soft(
        page
          .getByText('Não foi possível conectar ao servidor. Tente novamente.')
          .first(),
      )
      .toBeVisible({ timeout: 15_000 })
    await page.unroute(signIn)

    // Default 15 s timeout per request (no caller signal).
    const started = Date.now()
    await page.route(signIn, async (r) => {
      await new Promise((res) => setTimeout(res, 18_000))
      await r.fulfill({ status: 204 }).catch(() => null)
    })
    await submit(page)
    await expect
      .soft(
        page
          .getByText(
            'O servidor demorou demais para responder. Tente novamente.',
          )
          .first(),
      )
      .toBeVisible({ timeout: 25_000 })
    const elapsed = Date.now() - started
    expect.soft(elapsed, 'timeout perto de 15 s').toBeGreaterThan(13_000)
    test.info().annotations.push({
      type: 'medida',
      description: `prazo ate a mensagem: ${elapsed} ms`,
    })
    // The long timeout (5 min, F-HTTP-008) only applies to import/clone/transcribe: sign-in stays on the 15 s default.
    expect.soft(elapsed, 'login nao usa o prazo longo').toBeLessThan(60_000)
    await page.unroute(signIn)

    allowAnon(errors)
    errors.allow({ kind: 'requestfailed', url: /\/authentication\/sign-in$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao fazer login/ })
    errors.allow({
      kind: 'console',
      text: /Failed to fetch|ERR_FAILED|timeout|abort/i,
    })
    expect.soft(errors.unexpected()).toEqual([])
  })
})
