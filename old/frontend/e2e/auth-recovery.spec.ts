import { ANON, statePath } from './support/actors'
import { API_URL } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clientNav,
  countRequests,
  expectToast,
  force500,
  pickOption,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { SYSTEM_NAME, lastRecoveryCode, resetRateLimit } from './support/env'
import { defined, typed } from './support/narrow'
import {
  allowAnon,
  allowKnownUncaught,
  allowRecoveryScope,
  requestCode,
  tempUser,
  typeCode,
  validate,
} from './support/session'
import { expect, test } from './support/test'

/**
 * AUTH-05 (docs/USER-FLOWS.md 2.2): `/forgot-password` (forgot-password.tsx) → `/forgot-password/validate-code`
 * (validate-code.tsx) → `/forgot-password/reset-password` (reset-password.tsx). Usuario descartavel.
 */
test.use({ storageState: ANON })

test.beforeEach(async ({ page }) => {
  resetRateLimit()
  await trackCoverageGaps(page)
})

test.afterAll(() => resetRateLimit())

const NEW_PASSWORD = 'Nova@Senha456'

// covers: F-AUTH-003 F-AUTH-007 F-AUTH-044 F-AUTH-045 F-AUTH-046 F-AUTH-047 F-AUTH-049 F-AUTH-052 F-AUTH-053 F-AUTH-054
// covers: F-AUTH-055 F-AUTH-056 F-AUTH-057 F-AUTH-058 F-AUTH-066 F-AUTH-067 F-AUTH-068 F-AUTH-069 F-AUTH-070
// covers: F-AUTH-071 F-AUTH-072 F-AUTH-073 F-AUTH-075 F-AUTH-077 F-RT-008 F-RT-009 F-RT-010
test('AUTH-05 recover password: request code, validate and reset', async ({
  page,
  request,
  errors,
  axe,
}) => {
  allowAnon(errors)
  allowRecoveryScope(errors)
  errors.allow({ kind: 'http', status: 401, url: /sign-in/ })
  errors.allow({ kind: 'http', status: 403, url: /\/profile$/ }) // measured by the reset-password guard
  const u = await tempUser('rec')
  await page.goto('/forgot-password')
  await expect
    .soft(page.getByText('Recuperar senha', { exact: true }))
    .toBeVisible()
  await expect
    .soft(
      page.getByText('Digite seu e-mail para receber o código de verificação'),
    )
    .toBeVisible()
  await expect
    .soft(page.getByLabel('E-mail'))
    .toHaveAttribute('placeholder', 'exemplo@mail.com')
  await axe('recuperar-senha')

  await requestCode(page, u.email)
  await expectToast(page, 'success', 'Código enviado.')
  await expect
    .soft(
      toast(
        page,
        'success',
        'Verifique seu e-mail para obter o código.',
      ).first(),
    )
    .toBeVisible()
  // F10-08: the e-mail stays neither in the browser history nor in the `Referer`.
  expect.soft(page.url()).not.toContain('email=')
  await expect.soft(page).toHaveTitle(`Validar Código - ${SYSTEM_NAME}`)
  await expect(
    page.getByRole('heading', { name: 'Verificar código' }),
  ).toBeVisible()
  const local = defined(u.email.split('@')[0])
  await expect
    .soft(page.getByText(`${local.slice(0, 2)}****@e2e.local`))
    .toBeVisible()
  await expect.soft(page.getByText('Código de verificação')).toBeVisible()
  const verify = page.getByTestId('forgot-password-verify-btn')
  await expect.soft(verify, 'desabilitado sem 8 digitos').toBeDisabled()
  await typeCode(page, '1234567')
  await expect.soft(verify, '7 digitos ainda desabilitado').toBeDisabled()
  await page.getByTestId('forgot-password-otp-input').fill('')
  await validate(page, u)

  // Reset.
  await expect(page.getByTestId('forgot-password-reset-page')).toBeVisible()
  await waitHydrated(page)
  await expect
    .soft(page.getByRole('heading', { name: 'Redefinir senha' }))
    .toBeVisible()
  await expect
    .soft(page.getByText('Crie uma nova senha para sua conta'))
    .toBeVisible()
  await expect.soft(page).toHaveTitle(`Redefinir Senha - ${SYSTEM_NAME}`)
  const pass = page.getByTestId('forgot-password-password-input')
  const conf = page.getByTestId('forgot-password-confirm-password-input')
  await page.getByTestId('forgot-password-submit-btn').click()
  await expect.soft(page.getByText('Informe a senha')).toBeVisible()
  await expect
    .soft(page.getByText('Informe a confirmação da senha'))
    .toBeVisible()
  await pass.fill('fraca')
  await expect
    .soft(page.getByText('A senha deve ter no mínimo 8 caracteres'))
    .toBeVisible()
  await pass.fill('fracaaaa')
  await expect
    .soft(
      page.getByText(
        'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
      ),
    )
    .toBeVisible()
  await pass.fill(NEW_PASSWORD)
  await conf.fill('Diferente@1')
  await page.getByTestId('forgot-password-submit-btn').click()
  await expect.soft(page.getByText('As senhas não conferem')).toBeVisible()
  await conf.fill(NEW_PASSWORD)
  await page.getByTestId('forgot-password-password-toggle-btn').click()
  await expect.soft(pass).toHaveAttribute('type', 'text')
  await page.getByTestId('forgot-password-confirm-password-toggle-btn').click()
  await expect.soft(conf).toHaveAttribute('type', 'text')
  await expect
    .soft(page.getByTestId('forgot-password-confirm-password-toggle-btn'))
    .toHaveAttribute('aria-label', 'Ocultar confirmação de senha')

  const req = page.waitForRequest(
    (r) =>
      r.method() === 'PUT' &&
      r.url().endsWith('/authentication/recovery/update-password'),
  )
  await page.getByTestId('forgot-password-submit-btn').click()
  expect.soft((await req).postDataJSON()).toEqual({ password: NEW_PASSWORD })
  await expectToast(page, 'success', 'Senha redefinida.')
  await expect
    .soft(toast(page, 'success', 'Faça login com sua nova senha.').first())
    .toBeVisible()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()

  // The old password does not sign in; the new one does (through the API, so as not to depend on the screen limiter).
  // The `request` fixture has no cookie jar: `page.request` would carry the session cookie without
  // `Origin` and the CSRF hook answers 403 (backend/app/hooks/csrf-origin/csrf-origin.service.ts).
  const oldTry = await request.post(`${API_URL}/authentication/sign-in`, {
    data: { email: u.email, password: u.password },
  })
  expect.soft(oldTry.status(), 'senha antiga ainda entra').toBe(401)
  await page.getByLabel('E-mail', { exact: true }).fill(u.email)
  await page.getByLabel('Senha', { exact: true }).fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-053
test('AUTH-05a text says 6 digits but the field has 8', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  // F10-08: without the e-mail in the history state the route goes back to the request; the
  // path is the user's, through the form (unknown e-mail answers 2xx).
  await requestCode(page, 'alguem@e2e.local')
  await expect(page.getByTestId('forgot-password-code-page')).toBeVisible()
  await expect(page.getByTestId('forgot-password-otp-input')).toHaveAttribute(
    'maxlength',
    '8',
  )
  await expect
    .soft(
      page.getByText(/Digite o código de 8 dígitos/),
      'texto fala em 6 digitos (validate-code.tsx:125) e o codigo tem 8',
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-059 F-AUTH-060 F-AUTH-061
test('AUTH-05b wrong code shows "Código inválido"; expired and other errors', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 404, url: /validate-code/ })
  errors.allow({ kind: 'http', status: 410, url: /validate-code/ })
  errors.allow({ kind: 'http', status: 409, url: /validate-code/ })
  errors.allow({ kind: 'toast-error' })
  const u = await tempUser('bad')
  await requestCode(page, u.email)
  await typeCode(page, '00000000')
  const res = waitApi(
    page,
    'POST',
    /\/authentication\/recovery\/validate-code$/,
  )
  await page.getByTestId('forgot-password-verify-btn').click()
  expect((await res).status()).toBe(404)
  await expect.soft(page.getByText('Código inválido')).toBeVisible()
  await typeCode(page, '00000001')
  await expect
    .soft(page.getByText('Código inválido'), 'digitar limpa o erro')
    .toBeHidden()

  // 410 and 409 simulated (the expired one takes 10+ min).
  await page.route(
    (url) => url.pathname.endsWith('/validate-code'),
    (r) =>
      r.fulfill({
        status: 410,
        json: {
          message: 'Token expirado',
          status: 410,
          code: 'VALIDATION_TOKEN_EXPIRED',
        },
      }),
  )
  await page.getByTestId('forgot-password-verify-btn').click()
  await expect
    .soft(page.getByText('Código expirado. Solicite um novo código.'))
    .toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route(
    (url) => url.pathname.endsWith('/validate-code'),
    (r) =>
      r.fulfill({
        status: 409,
        json: {
          message: 'Token de validação já utilizado',
          status: 409,
          code: 'VALIDATION_TOKEN_ALREADY_USED',
        },
      }),
  )
  await typeCode(page, '00000002')
  await page.getByTestId('forgot-password-verify-btn').click()
  await expectToast(page, 'error', 'Erro ao validar código')
  await expect
    .soft(toast(page, 'error', 'Token de validação já utilizado').first())
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-062 F-AUTH-063 F-AUTH-064
test('AUTH-05c resend code: pending disabled, toast and the old code', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  // The old code, checked on purpose after the resend, answers 410.
  errors.allow({
    kind: 'http',
    status: 410,
    url: /\/authentication\/recovery\/validate-code$/,
  })
  errors.allow({ kind: 'console', text: /status of 410/ })
  errors.allow({ kind: 'http', status: 404, url: /validate-code/ })
  errors.allow({ kind: 'http', status: 500, url: /request-code/ })
  const u = await tempUser('resend')
  await requestCode(page, u.email)
  const first = lastRecoveryCode(u.email)
  await expect.soft(page.getByText('Não recebeu o código?')).toBeVisible()
  await typeCode(page, '12345678')
  await page.route(
    (url) => url.pathname.endsWith('/request-code'),
    async (r) => {
      await new Promise((res) => setTimeout(res, 700))
      await r.fallback()
    },
  )
  const resend = page.getByRole('button', { name: /^Reenviar$/ })
  await resend.click()
  // Pending: spinner (role=status "Carregando") + "Reenviar", disabled; the "Reenviando..." text is gone.
  await expect
    .soft(page.getByRole('button', { name: /Reenviar$/ }))
    .toBeDisabled()
  await expectToast(page, 'success', 'Código reenviado.')
  await expect
    .soft(toast(page, 'success', 'Verifique seu e-mail.').first())
    .toBeVisible()
  await expect
    .soft(
      page.getByTestId('forgot-password-otp-input'),
      'reenvio limpa o campo',
    )
    .toHaveValue('')
  const second = lastRecoveryCode(u.email)
  test.info().annotations.push({
    type: 'AUTH-05c',
    description: `codigo mudou no reenvio: ${first !== second}`,
  })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-05c the old code stops working after the resend', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  // The old code, checked on purpose after the resend, answers 410.
  errors.allow({
    kind: 'http',
    status: 410,
    url: /\/authentication\/recovery\/validate-code$/,
  })
  errors.allow({ kind: 'console', text: /status of 410/ })
  const u = await tempUser('resend-old')
  await requestCode(page, u.email)
  const first = lastRecoveryCode(u.email)
  await page.getByRole('button', { name: /^Reenviar$/ }).click()
  await expectToast(page, 'success', 'Código reenviado.')
  const second = lastRecoveryCode(u.email)
  test.skip(
    !first || first === second,
    'o reenvio repetiu o codigo (ou o log nao trouxe o primeiro): nada a conferir',
  )
  await typeCode(page, defined(first, 'codigo do primeiro pedido'))
  const res = waitApi(
    page,
    'POST',
    /\/authentication\/recovery\/validate-code$/,
  )
  await page.getByTestId('forgot-password-verify-btn').click()
  const status = (await res).status()
  test.info().annotations.push({
    type: 'AUTH-05c',
    description: `codigo antigo apos reenvio -> ${status}`,
  })
  // The resend retires the previous code: 410 VALIDATION_TOKEN_EXPIRED (FE-033).
  expect
    .soft(status, 'codigo antigo deveria deixar de valer apos o reenvio')
    .toBe(410)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-05c resend error shows the error toast', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 500, url: /request-code/ })
  errors.allow({ kind: 'toast-error', text: /Erro ao reenviar/ })
  const u = await tempUser('resend-err')
  await requestCode(page, u.email)
  await force500(page, /\/request-code$/, 'POST')
  await page.getByRole('button', { name: /^Reenviar$/ }).click()
  await expectToast(page, 'error', 'Erro ao reenviar código')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-052 F-AUTH-065
test('AUTH-05d validate-code without the e-mail state goes back to /forgot-password; "Voltar" too', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await page.goto('/forgot-password/validate-code')
  await expect(page).toHaveURL(/\/forgot-password$/)
  // The e-mail travels in the history state, not in `?email=` (validate-code/index.tsx), so the
  // screen is reached through the real request (an unknown e-mail answers success).
  await page.goto('/forgot-password')
  await waitHydrated(page)
  await page
    .getByTestId('forgot-password-email-input')
    .fill(`voltar-${Date.now()}@e2e.local`)
  await page.getByTestId('forgot-password-send-btn').click()
  await expect(page).toHaveURL(/validate-code$/)
  await page.getByRole('link', { name: 'Voltar', exact: true }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await page.getByRole('link', { name: 'Voltar para o login' }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-048 F-AUTH-066 F-AUTH-074 F-AUTH-076
test('AUTH-05e reset-password directly, without validating, goes back to /forgot-password; 5xx on reset', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  allowRecoveryScope(errors)
  errors.allow({ kind: 'http', status: 500, url: /update-password/ })
  allowKnownUncaught(errors)
  await page.goto('/forgot-password/reset-password')
  await expect(page).toHaveURL(/\/forgot-password$/)
  await expect(page.getByTestId('forgot-password-page')).toBeVisible()

  // With the code validated: 5xx on the PUT becomes a toast with "Tentar de novo" and the form keeps the typed input.
  const u = await tempUser('r500')
  await requestCode(page, u.email)
  await validate(page, u)
  await waitHydrated(page)
  await page.getByTestId('forgot-password-password-input').fill(NEW_PASSWORD)
  await page
    .getByTestId('forgot-password-confirm-password-input')
    .fill(NEW_PASSWORD)
  await force500(page, /\/update-password$/, 'PUT')
  await page.getByTestId('forgot-password-submit-btn').click()
  await expectToast(page, 'error', 'Erro ao redefinir a senha')
  await expect
    .soft(page.getByRole('button', { name: 'Tentar de novo' }))
    .toBeVisible()
  await expect
    .soft(page.getByTestId('forgot-password-password-input'))
    .toHaveValue(NEW_PASSWORD)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.getByRole('link', { name: 'Voltar para o login' }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  errors.allow({ kind: 'toast-error', text: /Erro ao redefinir/ })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-049 F-AUTH-050 F-AUTH-051
test('AUTH-05f unknown e-mail gets the same answer (no enumeration); 5xx on the request', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 500, url: /request-code/ })
  allowKnownUncaught(errors)
  await page.goto('/forgot-password')
  await waitHydrated(page)
  await page
    .getByTestId('forgot-password-email-input')
    .fill(`ninguem-${Date.now()}@e2e.local`)
  const res = waitApi(page, 'POST', /\/authentication\/recovery\/request-code$/)
  await page.getByTestId('forgot-password-send-btn').click()
  expect
    .soft((await res).status(), 'inexistente deveria responder como sucesso')
    .toBeLessThan(300)
  await expect.soft(page.getByText('E-mail não encontrado')).toBeHidden()
  await expect.soft(page).toHaveURL(/validate-code$/)

  await page.goto('/forgot-password')
  await waitHydrated(page)
  await page.getByTestId('forgot-password-send-btn').click()
  await expect.soft(page.getByText('Informe o email')).toBeVisible()
  // Invalid SUBMITTED: message on the field and no POST.
  const posts = countRequests(
    page,
    'POST',
    /\/authentication\/recovery\/request-code$/,
  )
  await page.getByTestId('forgot-password-email-input').fill('nao-e-email')
  await page.getByTestId('forgot-password-send-btn').click()
  await expect
    .soft(
      page.getByText('Digite um email válido'),
      'submit com e-mail invalido sem a mensagem',
    )
    .toBeVisible()
  // Anchor: the invalid submit ran (react-hook-form focuses the first field with error).
  await expect(page.getByTestId('forgot-password-email-input')).toBeFocused()
  expect.soft(posts(), 'e-mail invalido fez POST').toBe(0)
  await expect.soft(page).toHaveURL(/\/forgot-password$/)
  await page.getByTestId('forgot-password-email-input').fill('a@e2e.local')
  await force500(page, /\/request-code$/, 'POST')
  await page.getByTestId('forgot-password-send-btn').click()
  await expectToast(page, 'error', 'Erro ao enviar código')
  errors.allow({ kind: 'toast-error', text: /Erro ao enviar/ })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-044 F-AUTH-077
test('AUTH-05g /forgot-password tab title', async ({ page, errors }) => {
  allowAnon(errors)
  await page.goto('/forgot-password')
  await expect
    .soft(
      page,
      'titulo "RecuperarSenha" sem espaco (forgot-password/index.tsx:6)',
    )
    .toHaveTitle(`Recuperar Senha - ${SYSTEM_NAME}`)
  expect.soft(errors.unexpected()).toEqual([])
})

// FE-001: the /forgot-password/reset-password guard calls GET /profile, which answers 403 with the
// recovery cookie, and sends back to /forgot-password. Here GET /profile is simulated (only so the
// guard lets the screen open) and the rest is real: fill, submit and the PUT with the recovery cookie.
// covers: F-AUTH-066 F-AUTH-067 F-AUTH-069 F-AUTH-070 F-AUTH-071
test('AUTH-05h reset password with the guard bypassed (GET /profile simulated): fill and submit', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  allowRecoveryScope(errors)
  errors.allow({ kind: 'http', status: 401, url: /sign-in/ })
  const u = await tempUser('rph')
  await page.route(
    (url) => url.pathname === '/profile',
    (r) =>
      // The guard (reset-password/index.tsx) lets the screen open only on 403 SESSION_SCOPE_FORBIDDEN, the
      // answer to the recovery-scope session; a 200 means a regular session and sends to /profile.
      r.fulfill({
        status: 403,
        json: {
          message: 'Sessão de recuperação',
          status: 403,
          code: 'SESSION_SCOPE_FORBIDDEN',
        },
      }),
  )
  await requestCode(page, u.email)
  await validate(page, u)
  const form = page.getByTestId('forgot-password-new-password-form')
  await expect(form).toBeVisible()
  await waitHydrated(page)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await form.getByLabel('Nova senha', { exact: true }).fill(NEW_PASSWORD)
  await form.getByLabel('Confirmar nova senha').fill(NEW_PASSWORD)
  const put = waitApi(
    page,
    'PUT',
    /\/authentication\/recovery\/update-password$/,
  )
  await page.getByTestId('forgot-password-submit-btn').click()
  expect
    .soft(
      (await put).status(),
      'PUT update-password com o cookie de recuperacao',
    )
    .toBeLessThan(300)
  await expectToast(page, 'success', 'Senha redefinida.')
  expect.soft(errors.unexpected()).toEqual([])
})

// The Identity step only opens with the setup pending; the test database is already installed and cannot be
// wiped. GET /setup/status and the step PUT are simulated; the screen and the language choice are real.
// covers: F-SETUP-036 F-SETUP-037
test('SETUP-03c Identity step: pick the Language and submit (setup status simulated)', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  const status = {
    completed: false,
    currentStep: 'name',
    hasAdmin: true,
    steps: [
      'admin',
      'name',
      'database',
      'storage',
      'upload',
      'paging',
      'email',
      'logos',
    ],
  }
  await page.addInitScript(() =>
    window.sessionStorage.setItem('lcjs:setup-secret', 'e2e-simulado'),
  )
  await page.route(
    (url) => url.pathname === '/setup/status',
    (r) => r.fulfill({ status: 200, json: status }),
  )
  let body: Record<string, unknown> | null = null
  await page.route(
    (url) => url.pathname === '/setup/step/name',
    (r) => {
      body = typed<Record<string, unknown>>(r.request().postDataJSON())
      return r.fulfill({
        status: 200,
        json: { ...status, currentStep: 'database' },
      })
    },
  )
  await page.goto('/')
  await waitHydrated(page)
  await clientNav(page, '/setup/name')
  await expect(page.getByText('Identidade do Sistema')).toBeVisible()
  await waitHydrated(page)
  await page.getByLabel('Nome do Sistema').fill('LowCode Simulado')
  const locale = page.locator('#LOCALE')
  await expect.soft(locale).toHaveText(/Português \(Brasil\)/)
  await pickOption(page, locale, 'English (United States)')
  await expect.soft(locale).toHaveText(/English \(United States\)/)
  await page.getByRole('button', { name: 'Salvar e continuar' }).click()
  await expect
    .poll(() => body)
    .toMatchObject({ LOCALE: 'en-us', SYSTEM_NAME: 'LowCode Simulado' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  expect.soft(errors.unexpected()).toEqual([])
})

test.describe('AUTH-05f reset-password com sessão comum', () => {
  test.use({ storageState: statePath('master') })

  // Auditoria 2026-10-26: a tela abria para quem estava logado, e o
  // `update-password` so recusava (403) depois de a pessoa preencher tudo.
  test('quem está logado vai para o Perfil, onde troca a senha', async ({
    page,
  }) => {
    await page.goto('/forgot-password/reset-password')
    await expect(page).toHaveURL(/\/profile$/)
  })
})
