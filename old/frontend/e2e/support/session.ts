import type {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
} from '@playwright/test'

import { stateOf } from './actors'
import type { ActorKey } from './actors'
import type { TempUser } from './admin'
import { apiAsActor, ok, seed, signIn } from './api'
import { waitHydrated } from './auth'
import { expectToast, openFromSidebar, waitApi } from './base-ui'
import {
  APP_URL,
  MASTER_EMAIL,
  MASTER_PASSWORD,
  PASSWORD,
  SYSTEM_NAME,
  lastRecoveryCode,
  uniq,
} from './env'
import { defined } from './narrow'
import { expect } from './test'
import type { ErrorAllow } from './test'

/** Creates a disposable REGISTERED user in the default workspace (or in the given `ws`, with the given group). */
export async function tempUser(
  prefix = 'auth',
  opts: { api?: APIRequestContext; group?: string } = {},
): Promise<TempUser> {
  const api = opts.api ?? (await apiAsActor('master'))
  const id = uniq(prefix)
  const user = {
    name: `E2E ${id}`,
    email: `${id}@e2e.local`.toLowerCase(),
    password: PASSWORD,
  }
  const created = await ok<{ _id: string }>(
    await api.post('/users', {
      data: { ...user, group: opts.group ?? seed().groups.REGISTERED },
    }),
  )
  if (!opts.api) await api.dispose()
  return { _id: created._id, ...user }
}

/** Disposable workspace (only the user created in it is a member), to change the home menu without affecting anyone. */
export async function tempWorkspace(): Promise<{
  _id: string
  slug: string
  api: APIRequestContext
  registered: string
  dispose: () => Promise<void>
}> {
  const bare = await signIn(MASTER_EMAIL, MASTER_PASSWORD)
  const slug = uniq('e2e-ws-').toLowerCase()
  const ws = await ok<{ _id: string; slug: string }>(
    await bare.post('/workspaces', { data: { name: `E2E ${slug}`, slug } }),
  )
  const api = await signIn(MASTER_EMAIL, MASTER_PASSWORD, ws.slug)
  const groups = await ok<
    | Array<{ _id: string; slug: string }>
    | { data: Array<{ _id: string; slug: string }> }
  >(await api.get('/user-group'))
  let list
  if (Array.isArray(groups)) list = groups
  else list = groups.data
  const registered = list.find((g) => g.slug === 'REGISTERED')?._id ?? ''
  return {
    _id: ws._id,
    slug: ws.slug,
    api,
    registered,
    dispose: async (): Promise<void> => {
      // Archive (DELETE is reversible through restore): the workspace disappears from the lists.
      await bare.patch(`/workspaces/${ws._id}/archive`).catch(() => null)
      await bare.dispose()
      await api.dispose()
    },
  }
}

/** Name of the session cookies written by the API. */
export const ACCESS_COOKIE = 'accessToken'
export const REFRESH_COOKIE = 'refreshToken'

export async function cookie(
  ctx: BrowserContext,
  name: string,
): Promise<string | undefined> {
  return (await ctx.cookies()).find((c) => c.name === name)?.value
}

/** Paths of the API responses seen by the page, in order (to check the sequence). */
export function trackApi(
  page: Page,
  filter: RegExp = /./,
): Array<{ method: string; path: string; status: number }> {
  const seen: Array<{ method: string; path: string; status: number }> = []
  page.on('response', (r) => {
    const req = r.request()
    if (!['fetch', 'xhr'].includes(req.resourceType())) return
    const path = new URL(r.url()).pathname
    if (filter.test(path))
      seen.push({ method: req.method(), path, status: r.status() })
  })
  return seen
}

/** Simulates a not completed `/setup/status` for client navigations (SSR does not go through here). */
export async function mockSetupIncomplete(
  page: Page,
  currentStep: string,
): Promise<void> {
  await page.route(
    (u) => u.pathname === '/setup/status',
    (route) =>
      route.fulfill({
        status: 200,
        json: {
          completed: false,
          currentStep,
          hasAdmin: true,
          steps: [
            'admin',
            'name',
            'database',
            'storage',
            'logos',
            'upload',
            'paging',
            'email',
          ],
          availableDataDrivers: ['mongo'],
          dataDriver: null,
        },
      }),
  )
}

/**
 * Password recovery session (PASSWORD_RECOVERY scope): `/profile` and
 * `/authentication/accounts` answer 403 SESSION_SCOPE_FORBIDDEN by design, and
 * it is by that 403 that the new password screen guard recognizes the session (FE-004).
 */
export function allowRecoveryScope(errors: ErrorAllow): void {
  errors.allow({
    kind: 'http',
    status: 403,
    url: /\/(profile|authentication\/accounts)$/,
  })
  errors.allow({ kind: 'console', text: /status of 403 \(Forbidden\)/ })
}

/** Expected 401s from an anonymous user: the guard asks for the session and the transport tries to refresh. */
export function allowAnon(errors: ErrorAllow): void {
  allowKnownDups(errors)
  allowKnownConsole(errors)
  errors.allow({
    kind: 'http',
    status: 401,
    url: /\/authentication\/(accounts|refresh-token)$/,
  })
  errors.allow({ kind: 'http', status: 401, url: /\/profile$/ })
  errors.allow({ kind: 'http', status: 401, url: /\/user-group$/ })
  errors.allow({ kind: 'http', status: 401, url: /\/setting$/ })
}

/**
 * Base UI warning on the anonymous header "Entrar" button (`login-button.tsx`: `Button` with
 * `render={<Link>}` without `nativeButton={false}`): reported in AUTH-09, allowed in the others.
 */
export function allowKnownConsole(errors: ErrorAllow): void {
  errors.allow({
    kind: 'console',
    text: /Base UI: A component that acts as a button expected a native <button>/,
  })
}

/**
 * Duplicate requests already reported by an own test (AUTH-01: repeated GETs after sign-in;
 * AUTH-04: `_authentication` guard repeated on preload + navigation). The other tests do not
 * repeat them, so the report has one finding per defect.
 */
export function allowKnownDups(errors: ErrorAllow): void {
  errors.allow({ kind: 'dup-request' })
}

/** `Uncaught (in promise)` from `mutateAsync` on submit (F-AUTH-078): reported in AUTH-03 and AUTH-04d. */
export function allowKnownUncaught(errors: ErrorAllow): void {
  errors.allow({ kind: 'pageerror' })
}

/** Isolated context of an actor (or anonymous), with the optional workspace cookie swapped. */
export async function actorContext(
  browser: Browser,
  key: ActorKey | 'anon',
  workspace?: string | null,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    storageState: stateOf(key),
  })
  if (workspace !== undefined) await setWorkspaceCookie(context, workspace)
  const page = await context.newPage()
  return { context, page }
}

/** Writes (or clears, with `null`) the activeWorkspaceSlug cookie ONLY in the test context. */
export async function setWorkspaceCookie(
  context: BrowserContext,
  slug: string | null,
): Promise<void> {
  const url = new URL(APP_URL)
  if (slug === null) {
    await context.clearCookies({ name: 'activeWorkspaceSlug' })
    return
  }
  await context.addCookies([
    {
      name: 'activeWorkspaceSlug',
      value: encodeURIComponent(slug),
      domain: url.hostname,
      path: '/',
    },
  ])
}

/**
 * Noise already reported by an own test of this batch: repeated GETs (AUTH-01/AUTH-04), the
 * Base UI warning on "Entrar" (AUTH-09), the uncontrolled Select warning (profile/table screen, another batch)
 * and the socket dropped on a session switch.
 */
export function allowSessionNoise(errors: ErrorAllow): void {
  allowKnownDups(errors)
  allowKnownConsole(errors)
  allowSessionSwitchNoise(errors)
}

/**
 * Only the session switch noise: the dropped socket and the uncontrolled Select warning of the profile
 * screen (without allowing the repeated GET nor the "Entrar" warning).
 */
export function allowSessionSwitchNoise(errors: ErrorAllow): void {
  errors.allow({
    kind: 'console',
    text: /changing the default value state of an uncontrolled Select/,
  })
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
}

/** Session switch where the already closed socket still tries to send (isolation between users). */
export function allowSocketClosedNoise(errors: ErrorAllow): void {
  allowSessionSwitchNoise(errors)
  errors.allow({ kind: 'console', text: /WebSocket is closed/ })
}

// The Button's `data-testid="login-btn"` is overridden by the Link's `login-link` from `render` (login-button.tsx).
export const loginLink = (p: Page): Locator =>
  p.getByRole('link', { name: 'Entrar' })

export const on = (path: string): RegExp =>
  new RegExp(`localhost:\\d+${path.replace(/\//g, '\\/')}(\\?.*)?$`)

/** Where the anonymous user went on the private table, for the AUTH-10a annotation. */
export async function privateOutcome(page: Page): Promise<string> {
  if (await page.getByTestId('sign-in-page').isVisible()) return 'login'
  const text = await page.locator('main, body').first().innerText()
  return `acesso negado: ${text.slice(0, 200)}`
}

/** The state of the "Registro" button on the survey table, for the annotation and the comparison. */
export async function registerButtonState(btn: Locator): Promise<string> {
  if ((await btn.count()) === 0) return 'ausente'
  if (await btn.isDisabled()) return 'desabilitado'
  return 'habilitado'
}

/**
 * The caller already measured in an `expect.soft` whether the link went straight to sign-in; otherwise, enters
 * through the "Entrar" button of the access denied screen.
 */
export async function goToSignIn(page: Page): Promise<void> {
  if (await page.getByTestId('sign-in-page').isVisible()) return
  await loginLink(page).first().click()
}

/** The anonymous user rejected on the private and survey tables (401/403 and the access denied screen). */
export function allowPrivateDenial(errors: ErrorAllow): void {
  allowAnon(errors)
  errors.allow({
    kind: 'http',
    status: 401,
    url: /\/tables\/e2e-(privada|pesquisa)/,
  })
  errors.allow({
    kind: 'http',
    status: 403,
    url: /\/tables\/e2e-(privada|pesquisa)/,
  })
  errors.allow({ kind: 'error-screen', text: /Acesso negado/ })
}

export async function requestCode(page: Page, email: string): Promise<void> {
  await page.goto('/')
  await waitHydrated(page)
  await page.getByRole('link', { name: 'Esqueceu a senha?' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await expect(page.getByTestId('forgot-password-page')).toBeVisible()
  await waitHydrated(page)
  await page.getByTestId('forgot-password-email-input').fill(email)
  const res = waitApi(page, 'POST', /\/authentication\/recovery\/request-code$/)
  await page.getByTestId('forgot-password-send-btn').click()
  expect((await res).status()).toBeLessThan(300)
  // F10-08: the e-mail goes in the history state, not in the URL.
  await expect(page).toHaveURL(/\/forgot-password\/validate-code$/)
  await expect(page.getByTestId('forgot-password-code-page')).toBeVisible()
  await waitHydrated(page)
}

export async function typeCode(page: Page, code: string): Promise<void> {
  const otp = page.getByTestId('forgot-password-otp-input')
  await otp.click()
  await otp.fill(code)
}

export async function validate(page: Page, user: TempUser): Promise<void> {
  const code = lastRecoveryCode(user.email)
  expect(code, 'codigo de recuperacao no Mongo').toBeTruthy()
  await typeCode(page, defined(code))
  const res = waitApi(
    page,
    'POST',
    /\/authentication\/recovery\/validate-code$/,
  )
  await page.getByTestId('forgot-password-verify-btn').click()
  expect((await res).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Código validado.')
  await expect(page).toHaveURL(/\/forgot-password\/reset-password$/)
}

export const title = (t: string): string => `${t} - ${SYSTEM_NAME}`

export async function sidebarGo(
  page: Page,
  name: string,
  url: RegExp,
): Promise<void> {
  await openFromSidebar(page, new RegExp(`^${name}$`))
  await expect(page).toHaveURL(url)
  await page.waitForLoadState('load')
}

export const searchInput = (page: Page): Locator =>
  page.getByTestId('search-input')

/** The "Histórico" submenu may close on navigation: reopens it when the link is not in view. */
export async function expandHistory(page: Page, link: Locator): Promise<void> {
  if (await link.isVisible()) return
  await openFromSidebar(page, /^Histórico$/)
}

export async function fillLogin(page: Page, u: TempUser): Promise<void> {
  await waitHydrated(page)
  await page.getByLabel('E-mail', { exact: true }).fill(u.email)
  await page.getByLabel('Senha', { exact: true }).fill(u.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('app-sidebar')).toBeVisible({ timeout: 30_000 })
}

export async function openProfileMenu(page: Page): Promise<void> {
  await page.getByTestId('profile-btn').click()
  await expect(page.getByRole('menu')).toBeVisible()
}

export const email = (p: Page): Locator =>
  p.getByLabel('E-mail', { exact: true })

export const password = (p: Page): Locator =>
  p.getByLabel('Senha', { exact: true })

export const submit = (p: Page): Locator =>
  p.getByRole('button', { name: 'Entrar' })

export type SignUpForm = Record<
  'name' | 'email' | 'password' | 'confirm' | 'submit',
  Locator
>

export const f = (p: Page): SignUpForm => ({
  name: p.getByTestId('sign-up-name-input'),
  email: p.getByTestId('sign-up-email-input'),
  password: p.getByTestId('sign-up-password-input'),
  confirm: p.getByTestId('sign-up-confirm-password-input'),
  submit: p.getByTestId('sign-up-submit-btn'),
})

export async function openFromLogin(page: Page): Promise<void> {
  await page.goto('/')
  await waitHydrated(page)
  await page.getByRole('link', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/\/sign-up$/)
  await expect(page.getByTestId('sign-up-page')).toBeVisible()
  await waitHydrated(page)
}
