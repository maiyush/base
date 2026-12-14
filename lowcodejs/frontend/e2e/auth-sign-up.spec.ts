import { ANON, actor } from './support/actors'
import { uiLogin } from './support/auth'
import {
  countRequests,
  expectToast,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { PASSWORD, SYSTEM_NAME, resetRateLimit, uniq } from './support/env'
import { typed } from './support/narrow'
import {
  allowAnon,
  allowKnownUncaught,
  f,
  openFromLogin,
} from './support/session'
import { expect, test } from './support/test'

/**
 * AUTH-04 (docs/USER-FLOWS.md 2.2): `/sign-up` (routes/_authentication/-components/sign-up.tsx) and
 * `/sign-up/success` (sign-up-success.tsx). New accounts with a unique e-mail.
 */
test.use({ storageState: ANON })

test.beforeEach(() => resetRateLimit())

test.afterAll(() => resetRateLimit())

// covers: F-AUTH-029 F-AUTH-030 F-AUTH-031 F-AUTH-032 F-AUTH-033 F-AUTH-034 F-AUTH-035 F-AUTH-036 F-AUTH-037
// covers: F-AUTH-039 F-AUTH-042 F-AUTH-043 F-AUTH-077 F-RT-006 F-RT-007
test('AUTH-04 sign-up and success page', async ({ page, errors, axe }) => {
  allowAnon(errors)
  await openFromLogin(page)
  await expect.soft(page).toHaveTitle(`Cadastro - ${SYSTEM_NAME}`)
  await expect(page.getByText('Cadastro', { exact: true })).toBeVisible()
  await expect
    .soft(page.getByText('Crie sua conta para acessar a plataforma'))
    .toBeVisible()
  const x = f(page)
  await expect
    .soft(page.getByLabel('Nome'))
    .toHaveAttribute('placeholder', 'Seu nome completo')
  await expect
    .soft(page.getByLabel('E-mail'))
    .toHaveAttribute('placeholder', 'exemplo@mail.com')

  // Eye toggles of both passwords.
  await x.password.fill('a')
  await x.confirm.fill('a')
  await page.getByTestId('sign-up-password-toggle-btn').click()
  await expect.soft(x.password).toHaveAttribute('type', 'text')
  await expect.soft(x.confirm).toHaveAttribute('type', 'password')
  await page.getByTestId('sign-up-confirm-password-toggle-btn').click()
  await expect.soft(x.confirm).toHaveAttribute('type', 'text')
  await axe('cadastro')

  const id = uniq('signup')
  const mail = `${id}@e2e.local`
  await x.name.fill(`Cadastro ${id}`)
  await x.email.fill(mail)
  await x.password.fill(PASSWORD)
  await x.confirm.fill(PASSWORD)
  const req = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/authentication/sign-up'),
  )
  const res = waitApi(page, 'POST', /\/authentication\/sign-up$/)
  await x.submit.click()
  const body = typed<Record<string, unknown>>((await req).postDataJSON())
  expect
    .soft(body)
    .toEqual({ name: `Cadastro ${id}`, email: mail, password: PASSWORD })
  expect((await res).status()).toBeLessThan(300)

  await expect(page).toHaveURL(/\/sign-up\/success$/)
  await expect(page.getByTestId('sign-up-success-page')).toBeVisible()
  await expect
    .soft(page.getByRole('heading', { name: 'Cadastro recebido' }))
    .toBeVisible()
  await expect.soft(page).toHaveTitle(`Cadastro recebido - ${SYSTEM_NAME}`)
  await expect
    .soft(toast(page, 'success'), 'cadastro nao mostra toast')
    .toHaveCount(0)
  await page.getByTestId('sign-up-success-start-btn').click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()

  // The new account signs in (record where it lands: it may have no workspace).
  await uiLogin(page, mail, PASSWORD)
  test.info().annotations.push({
    type: 'AUTH-04',
    description: `conta nova apos login cai em ${page.url()}`,
  })
  await expect
    .soft(
      page.getByTestId('app-sidebar'),
      'conta recem-cadastrada deveria entrar',
    )
    .toBeVisible()
  // The `_authentication` guard runs on every switch between public screens: /setup/status (now
  // fresh forever once completed) and /authentication/accounts (the anonymous 401 is valid
  // for 10 s) must not go out twice, nor the sign-in /workspaces (seeded by sign-in).
  const dups = errors
    .all()
    .filter((e) => e.kind === 'dup-request')
    .map((e) => String(e.detail.url))
  expect
    .soft(
      [...new Set(dups)],
      'requisicoes duplicadas na navegacao entre telas publicas',
    )
    .toEqual([])
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-031 F-AUTH-032 F-AUTH-033 F-AUTH-034
test('AUTH-04a empty fields show the messages and nothing is sent', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await openFromLogin(page)
  const posts = countRequests(page, 'POST', /\/authentication\/sign-up$/)
  await f(page).submit.click()
  await expect.soft(page.getByText('Informe o nome')).toBeVisible()
  await expect.soft(page.getByText('Informe o email')).toBeVisible()
  await expect.soft(page.getByText('Informe a senha')).toBeVisible()
  await expect
    .soft(page.getByText('Informe a confirmação da senha'))
    .toBeVisible()
  // Anchor: the invalid submit ran (react-hook-form focuses the first field with error).
  await expect(f(page).name).toBeFocused()
  expect(posts()).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-033
test('AUTH-04b weak and short password', async ({ page, errors }) => {
  allowAnon(errors)
  await openFromLogin(page)
  const x = f(page)
  await x.password.fill('abc')
  await x.password.blur()
  await expect
    .soft(page.getByText('A senha deve ter no mínimo 8 caracteres'))
    .toBeVisible()
  await x.password.fill('abcdefgh')
  await expect
    .soft(
      page.getByText(
        'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
      ),
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-034
test('AUTH-04c different confirmation shows "As senhas não conferem"', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await openFromLogin(page)
  const x = f(page)
  const posts = countRequests(page, 'POST', /\/authentication\/sign-up$/)
  await x.name.fill('Fulano')
  await x.email.fill(`${uniq('conf')}@e2e.local`)
  await x.password.fill(PASSWORD)
  await x.confirm.fill('Outra@Senha1')
  await x.submit.click()
  await expect.soft(page.getByText('As senhas não conferem')).toBeVisible()
  // Anchor: the invalid submit ran (react-hook-form focuses the first field with error).
  await expect(x.confirm).toBeFocused()
  expect(posts()).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-040 F-AUTH-078
test('AUTH-04d e-mail already used: answers like a new sign-up, without revealing the account', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  await openFromLogin(page)
  const x = f(page)
  await x.name.fill('Duplicado')
  await x.email.fill(actor('registered').email)
  await x.password.fill(PASSWORD)
  await x.confirm.fill(PASSWORD)
  const res = waitApi(page, 'POST', /\/authentication\/sign-up$/)
  await x.submit.click()
  const r = await res
  // DECISIONS #14: nothing in the response says the e-mail already has an account.
  expect(r.status()).toBe(204)
  await expect(page).toHaveURL(/\/sign-up\/success$/)
  await expect.soft(toast(page, 'error')).toHaveCount(0)
  const uncaught = errors.all().filter((e) => e.kind === 'pageerror')
  expect
    .soft(
      uncaught.map((e) => e.detail.message),
      'rejeicao nao tratada do mutateAsync (F-AUTH-078)',
    )
    .toEqual([])
  allowKnownUncaught(errors) // already reported on the line above
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-037
test('AUTH-04e double click on "Criar conta" makes one POST', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  allowKnownUncaught(errors)
  await openFromLogin(page)
  const x = f(page)
  await x.name.fill('Duplo')
  await x.email.fill(`${uniq('dbl')}@e2e.local`)
  await x.password.fill(PASSWORD)
  await x.confirm.fill(PASSWORD)
  const posts = countRequests(page, 'POST', /\/authentication\/sign-up$/)
  await x.submit.dblclick()
  await expect(page).toHaveURL(/\/sign-up\/success$/)
  expect.soft(posts(), 'submit duplo').toBe(1)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-038 F-AUTH-041
test('AUTH-04f "Faça login" goes back to sign-in; 5xx becomes a toast with "Tentar de novo"', async ({
  page,
  errors,
}) => {
  allowAnon(errors)
  errors.allow({ kind: 'http', status: 500, url: /sign-up/ })
  errors.allow({ kind: 'toast-error', text: /Erro ao criar a conta/ })
  allowKnownUncaught(errors)
  await openFromLogin(page)
  await expect.soft(page.getByText('Já possui uma conta?')).toBeVisible()
  const x = f(page)
  await x.name.fill('Cinco')
  const mail = `${uniq('five')}@e2e.local`
  await x.email.fill(mail)
  await x.password.fill(PASSWORD)
  await x.confirm.fill(PASSWORD)
  await force500(page, /\/authentication\/sign-up$/, 'POST')
  await x.submit.click()
  await expectToast(page, 'error', 'Erro ao criar a conta')
  await expect
    .soft(page.getByRole('button', { name: 'Tentar de novo' }))
    .toBeVisible()
  await expect.soft(x.email).toHaveValue(mail)
  await expect.soft(x.name).toHaveValue('Cinco')

  await page.getByTestId('sign-in-link').click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})
