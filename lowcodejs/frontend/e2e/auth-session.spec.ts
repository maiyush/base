import { ANON } from './support/actors'
import { uiLogin, waitHydrated } from './support/auth'
import {
  alertDialog,
  countRequests,
  exerciseAlertDialog,
  expectToast,
  openFromSidebar,
  toast,
  waitApi,
} from './support/base-ui'
import { defined } from './support/narrow'
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  allowAnon,
  allowSessionSwitchNoise,
  cookie,
  fillLogin,
  openProfileMenu,
  tempUser,
  trackApi,
} from './support/session'
import { expect, test } from './support/test'

/**
 * AUTH-06 to AUTH-08 (docs/USER-FLOWS.md 2.2): sign out (sidebar and profile menu, components/common/layout/sidebar.tsx and
 * profile.tsx), expired session (integrations/tanstack-query/http.ts) and multiple accounts. ONLY disposable users
 * with a fresh sign-in in an anonymous context: never the `.auth/*` storageStates.
 */
test.use({ storageState: ANON })

// covers: F-RT-070
test('AUTH-06 sign out from the sidebar and from the profile menu', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  allowAnon(errors)
  const u = await tempUser('out')
  await uiLogin(page, u.email, u.password)
  expect(await cookie(page.context(), 'activeWorkspaceSlug')).toBeTruthy()

  // (a) Sidebar: Cancelar closes, Sair signs out.
  const d = await exerciseAlertDialog(
    page,
    () => page.getByTestId('sidebar-logout-btn').click(),
    'Sair da conta?',
    { leaveOpen: true },
  )
  await expect
    .soft(page.getByTestId('sidebar-logout-confirm-dialog'))
    .toBeVisible()
  await expect.soft(d).toContainText('Você será desconectado desta conta.')
  const screens = trackApi(page, /./)
  const out = waitApi(page, 'POST', /\/authentication\/sign-out$/)
  await page.getByTestId('sidebar-logout-confirm').click()
  expect((await out).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Logout realizado com sucesso.')
  await expect
    .soft(toast(page, 'success', 'Volte sempre.').first())
    .toBeVisible()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()
  await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
  expect
    .soft(
      await cookie(page.context(), 'activeWorkspaceSlug'),
      'cookie de ambiente deveria sair no sign-out',
    )
    .toBeUndefined()
  const after401 = screens.filter(
    (s) =>
      s.status === 401 &&
      !/authentication|profile|user-group|setting$/.test(s.path),
  )
  expect
    .soft(
      after401.map((s) => s.path),
      '401 de query viva depois do sign-out',
    )
    .toEqual([])
  await page.goBack()
  await expect
    .soft(page.getByTestId('app-sidebar'), 'voltar mostra a sessao anterior')
    .toBeHidden()
  await page.goto('/tables')
  // A hard load (SSR) does not read the sign-out sessionStorage: sign-in keeps the
  // typed destination (FE-032).
  await expect(page).toHaveURL(/localhost:\d+\/(?:\?redirect=[^&]+)?$/)

  // (b) Profile menu.
  await uiLogin(page, u.email, u.password)
  await openProfileMenu(page)
  await expect
    .soft(page.getByRole('menuitem', { name: 'Meu perfil' }))
    .toBeVisible()
  await page.getByTestId('logout-btn').click()
  const pd = alertDialog(page, 'Sair da conta?')
  await expect(pd).toBeVisible()
  await expect
    .soft(page.getByTestId('profile-logout-confirm-dialog'))
    .toBeVisible()
  await page.getByTestId('profile-logout-cancel').click()
  await expect.soft(pd).toBeHidden()
  await openProfileMenu(page)
  await page.getByTestId('logout-btn').click()
  const out2 = waitApi(page, 'POST', /\/authentication\/sign-out$/)
  await page.getByTestId('profile-logout-confirm').click()
  expect((await out2).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Logout realizado com sucesso.')
  await expect(page.getByTestId('sign-in-page')).toBeVisible()
  await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-06a Esc cancels and outside click does not close the sign-out confirmation (AlertDialog)', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  allowAnon(errors)
  const u = await tempUser('esc')
  await uiLogin(page, u.email, u.password)
  await openProfileMenu(page)
  await exerciseAlertDialog(
    page,
    async () => {
      if (!(await page.getByTestId('logout-btn').isVisible()))
        await openProfileMenu(page)
      await page.getByTestId('logout-btn').click()
    },
    'Sair da conta?',
    { cancel: 'Cancelar' },
  )
  await expect
    .soft(page.getByTestId('app-sidebar'), 'fechar a confirmacao nao pode sair')
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-RT-003
test('AUTH-07 expired session refreshes without the screen noticing', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  errors.allow({ kind: 'http', status: 401, code: 'AUTHENTICATION_REQUIRED' })
  allowAnon(errors)
  const u = await tempUser('exp')
  await uiLogin(page, u.email, u.password)
  await page.goto('/profile')
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  await waitHydrated(page)
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  const seen = trackApi(page, /./)
  const refresh = countRequests(
    page,
    'POST',
    /\/authentication\/refresh-token$/,
  )
  // The replay repeats the GET that got 401: it is the behavior, not a duplicate.
  errors.allow({ kind: 'dup-request' })
  await openFromSidebar(page, 'Tabelas')
  await expect(page).toHaveURL(/\/tables/)
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  // Client navigation does not restart the document `networkidle` (it returns right away):
  // waits for the 2xx replay of the call that got 401.
  await expect
    .poll(
      () => {
        const i = seen.findIndex((s) => s.status === 401)
        return (
          i >= 0 &&
          seen
            .slice(i + 1)
            .some((s) => s.path === defined(seen[i]).path && s.status < 300)
        )
      },
      { timeout: 20_000 },
    )
    .toBe(true)
  const first401 = seen.findIndex((s) => s.status === 401)
  const refreshIdx = seen.findIndex(
    (s) => s.path === '/authentication/refresh-token',
  )
  expect
    .soft(first401, `401 inicial: ${JSON.stringify(seen.slice(0, 8))}`)
    .toBeGreaterThanOrEqual(0)
  expect.soft(refreshIdx, 'refresh depois do 401').toBeGreaterThan(first401)
  // The poll above already ensured a 401 followed by the replay: the index exists.
  const original = defined(seen[first401], 'chamada que tomou 401')
  const replay = seen
    .slice(first401 + 1)
    .find((s) => s.path === original.path && s.status < 300)
  expect
    .soft(replay, `replay da chamada original com 2xx: ${JSON.stringify(seen)}`)
    .toBeTruthy()
  expect.soft(refresh(), 'refresh deveria acontecer uma vez (dedupe)').toBe(1)
  await expect.soft(toast(page, 'error')).toHaveCount(0)
  expect
    .soft(
      await cookie(page.context(), ACCESS_COOKIE),
      'access token novo gravado',
    )
    .toBeTruthy()
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-07a without access and refresh: back to sign-in without "Algo deu errado"', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  errors.allow({ kind: 'http', status: 401 })
  errors.allow({ kind: 'error-screen' }) // measured by the assertion below
  const u = await tempUser('exp2')
  await uiLogin(page, u.email, u.password)
  await page.goto('/profile')
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  await waitHydrated(page)
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  await page.context().clearCookies({ name: REFRESH_COOKIE })
  await openFromSidebar(page, 'Tabelas')
  // Session lost on a private screen: sign-in keeps the destination (FE-032).
  await expect
    .soft(page, 'sem refresh token deveria ir ao login')
    .toHaveURL(/localhost:\d+\/(\?redirect=.*)?$/, { timeout: 20_000 })
  await expect.soft(page.getByTestId('sign-in-page')).toBeVisible()
  await expect
    .soft(
      page.getByText('Algo deu errado'),
      'sessao perdida vira "Algo deu errado — Missing refresh token"',
    )
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-07b F5 with an expired access token: SSR refreshes and the page comes with content', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  errors.allow({ kind: 'http', status: 401, code: 'AUTHENTICATION_REQUIRED' })
  allowAnon(errors)
  const u = await tempUser('exp3')
  await uiLogin(page, u.email, u.password)
  await page.goto('/profile')
  await page.context().clearCookies({ name: ACCESS_COOKIE })
  await page.reload()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  await expect.soft(page.getByText(u.email).first()).toBeVisible()
  expect
    .soft(
      await cookie(page.context(), ACCESS_COOKIE),
      'o SSR deveria regravar o access token',
    )
    .toBeTruthy()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-AUTH-004 F-AUTH-028 F-RT-062
test('AUTH-08 multiple accounts: add, switch, sign out of one and of all', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  allowAnon(errors)
  const a = await tempUser('multa')
  const b = await tempUser('multb')
  await uiLogin(page, a.email, a.password)

  // 1. Add another account: sign-in opens even while signed in.
  await openProfileMenu(page)
  await page.getByRole('menuitem', { name: 'Adicionar outra conta' }).click()
  await expect(page).toHaveURL(/\?addAccount=1/)
  await expect(page.getByTestId('sign-in-page')).toBeVisible()
  await fillLogin(page, b)

  // 2. Account list.
  await openProfileMenu(page)
  const menu = page.getByRole('menu')
  await expect.soft(menu.getByText('Contas', { exact: true })).toBeVisible()
  const itemA = page.getByTestId(`account-switch-${a._id}`)
  const itemB = page.getByTestId(`account-switch-${b._id}`)
  await expect(itemA).toBeVisible()
  await expect.soft(itemA).toContainText(a.email)
  await expect.soft(itemB).toContainText(b.name)
  await expect
    .soft(itemB.locator('svg').last(), 'check na conta ativa')
    .toBeVisible()

  // 3. Switch to A: POST switch-account + full reload.
  const req = page.waitForRequest(
    (r) =>
      r.method() === 'POST' &&
      r.url().endsWith('/authentication/switch-account'),
  )
  await itemA.click()
  expect.soft((await req).postDataJSON()).toEqual({ accountId: a._id })
  await expectToast(page, 'success', 'Conta alternada com sucesso.')
  await page.waitForURL(/\/tables/, { timeout: 30_000 })
  await page.waitForLoadState('load')
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  await page.goto('/profile')
  await expect
    .soft(
      page.getByText(a.email).first(),
      'perfil da conta ativa depois da troca',
    )
    .toBeVisible()
  await expect
    .soft(
      page.getByText(b.email).filter({ visible: true }),
      'dado da conta anterior visivel',
    )
    .toHaveCount(0)

  // 4. Sign out only of the active account (A): the other one stays.
  await openProfileMenu(page)
  await expect
    .soft(page.getByTestId('logout-btn'))
    .toContainText(`Sair da conta ${a.name}`)
  await page.getByTestId('logout-btn').click()
  await expect(alertDialog(page, 'Sair da conta?')).toBeVisible()
  await page.getByTestId('profile-logout-confirm').click()
  await expect
    .soft(
      toast(page, 'success', 'Conta removida com sucesso.').first(),
      'toast "Conta removida" aparece, antes ou depois da recarga dura (FE-094: lib/pending-toast)',
    )
    .toBeVisible({ timeout: 15_000 })
  // `navigateToInitialRoute` reloads the document (location.assign): wait for the new load.
  await page.waitForURL(/\/tables/, { timeout: 30_000 })
  await page.waitForLoadState('load')
  await expect(page.getByTestId('app-sidebar')).toBeVisible()
  await page.goto('/profile')
  await expect
    .soft(page.getByText(b.email).first(), 'a outra conta deveria seguir ativa')
    .toBeVisible()

  // 5. Add again and sign out of all.
  await page.goto('/?addAccount=1')
  await fillLogin(page, a)
  await openProfileMenu(page)
  await page.getByTestId('logout-all-btn').click()
  const all = alertDialog(page, 'Sair de todas as contas?')
  await expect(all).toBeVisible()
  await expect
    .soft(all)
    .toContainText(
      'Você será desconectado de todas as contas conectadas e voltará para a tela de login.',
    )
  await all.getByRole('button', { name: 'Sair de todas' }).click()
  await expect(page.getByTestId('sign-in-page')).toBeVisible({
    timeout: 30_000,
  })
  await page.goto('/tables')
  await expect
    .soft(page, 'nenhuma conta ativa depois de sair de todas')
    .toHaveURL(/localhost:\d+\/(?:\?redirect=[^&]+)?$/)
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-08a sign out from the sidebar with two accounts: does the remaining one become active?', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  allowAnon(errors)
  const a = await tempUser('sida')
  const b = await tempUser('sidb')
  await uiLogin(page, a.email, a.password)
  await page.goto('/?addAccount=1')
  await fillLogin(page, b)
  await page.getByTestId('sidebar-logout-btn').click()
  const out = waitApi(page, 'POST', /\/authentication\/sign-out$/)
  await page.getByTestId('sidebar-logout-confirm').click()
  // Anchor: sign-out answered and the confirmation closed (onSuccess).
  await out
  await expect(page.getByTestId('sidebar-logout-confirm')).toBeHidden()
  await page.waitForLoadState('load')
  const onLogin = await page.getByTestId('sign-in-page').isVisible()
  test.info().annotations.push({
    type: 'AUTH-08a',
    description: `apos sair pela sidebar com 2 contas: ${(onLogin && 'tela de login') || page.url()}`,
  })
  // With one valid remaining account, the screen must not ask for sign-in (sidebar.tsx ignores activeAccountId).
  await expect
    .soft(
      page.getByTestId('app-sidebar'),
      'sair pela sidebar com 2 contas deveria manter a outra ativa',
    )
    .toBeVisible()
  await page.goto('/profile')
  await expect.soft(page.getByText(a.email).first()).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

test('AUTH-08b single-confirmation text talks about "outras contas" with just one account', async ({
  page,
  errors,
}) => {
  allowSessionSwitchNoise(errors)
  allowAnon(errors)
  const u = await tempUser('copy')
  await uiLogin(page, u.email, u.password)
  await page.getByTestId('sidebar-logout-btn').click()
  const d = alertDialog(page, 'Sair da conta?')
  await expect(d).toBeVisible()
  await expect
    .soft(
      d,
      'com uma conta so, "as outras contas continuam ativas" nao se aplica (logout-copy.ts:16-17)',
    )
    .not.toContainText('As outras contas conectadas continuam ativas.')
  await page.getByTestId('sidebar-logout-cancel').click()
  expect.soft(errors.unexpected()).toEqual([])
})
