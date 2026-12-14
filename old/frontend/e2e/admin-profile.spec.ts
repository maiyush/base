import type { APIRequestContext } from '@playwright/test'

import { ANON } from './support/actors'
import {
  api,
  createTempUser,
  destroyUser,
  openProfile,
  resubmitOnMismatch,
  signOutUnlessDropped,
} from './support/admin'
import type { TempUser } from './support/admin'
import { uiLogin, waitHydrated } from './support/auth'
import {
  allowShellDups,
  countRequests,
  expectToast,
  force500,
  sidebarItem,
  toast,
  waitApi,
} from './support/base-ui'
import { resetRateLimit } from './support/env'
import { typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

/**
 * Script section 2.7 (PROF-01, PROF-02) and map 4.5 (F-PROF-*).
 * Profile and password only with a DISPOSABLE user signed in through the screen in an anonymous context:
 * never change the profile/password of an actor with storageState on disk.
 */
test.use({ storageState: ANON })

let master: APIRequestContext
let user: TempUser

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
  master = await api('master')
  user = await createTempUser(master, 'prof')
  resetRateLimit()
  await uiLogin(page, user.email, user.password)
})

test.afterEach(async () => {
  await destroyUser(master, user._id)
  await master.dispose()
})

test.describe('Profile (PROF-*)', () => {
  // covers: F-PROF-001 F-PROF-003 F-PROF-004 F-PROF-005 F-PROF-006 F-PROF-008 F-PROF-009 F-PROF-011 F-PROF-012 F-PROF-013 F-PROF-014 F-PROF-019 F-PROF-020 F-PROF-010
  test('PROF-01 edit data and visual notifications (profile-update-form)', async ({
    page,
    errors,
    a11y,
  }) => {
    errors.allow({ kind: 'http', status: 500, url: /\/profile$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao atualizar o perfil/ })
    // Entry through the profile menu and the sidebar.
    await page.getByTestId('profile-btn').click()
    await page.getByTestId('profile-link').click()
    await expect(page).toHaveURL(/\/profile$/)
    await page.goto('/tables')
    await openProfile(page)
    await expect.soft(page).toHaveTitle(/Perfil/)
    await expect.soft(page.getByText('Perfil do usuário')).toBeVisible()
    const view = page.getByTestId('profile-view')
    for (const t of [
      'Dados Pessoais',
      user.name,
      user.email,
      'Grupo',
      'Nome do Grupo',
    ])
      await expect
        .soft(view.getByText(t, { exact: true }).first())
        .toBeVisible()
    await a11y('profile')

    await page.getByTestId('profile-edit-btn').click()
    const form = page.getByTestId('profile-update-form')
    await expect(form).toBeVisible()
    await expect
      .soft(
        page
          .getByTestId('profile-update-form-fields')
          .getByText('Grupo')
          .first(),
      )
      .toBeVisible()

    // Cancel goes back to read mode without a request (F-PROF-020).
    const puts = countRequests(page, 'PUT', /^\/profile$/)
    await form.locator('#name').fill('Nao salvar')
    await page.getByTestId('profile-update-cancel-btn').click()
    await expect.soft(view.getByText(user.name)).toBeVisible()
    expect.soft(puts()).toBe(0)

    await page.getByTestId('profile-edit-btn').click()
    await form.locator('#name').fill('')
    await form.locator('#email').click()
    await expect.soft(form.getByText('Informe o nome')).toBeVisible()
    // (a) empty SUBMITTED: the message stays on the field and nothing goes to the server.
    await page.getByTestId('profile-update-submit-btn').click()
    await expect
      .soft(
        form.getByText('Informe o nome'),
        'submit com nome vazio sem a mensagem',
      )
      .toBeVisible()
    // The message is the anchor: validation failed, so no PUT left.
    expect.soft(puts(), 'nome vazio fez PUT').toBe(0)
    const newName = `${user.name} Perfil`
    await form.locator('#name').fill(newName)
    const sw = page.getByTestId('profile-notifications-enabled-switch')
    await expect.soft(sw).toBeChecked()
    await sw.click()
    await expect.soft(sw).not.toBeChecked()

    // 5xx: "Tentar de novo" toast and the form stays.
    await force500(page, /^\/profile$/, 'PUT')
    await page.getByTestId('profile-update-submit-btn').click()
    await expectToast(page, 'error', 'Erro ao atualizar o perfil')
    await expect
      .soft(
        toast(page, 'error', 'Erro ao atualizar o perfil').getByRole('button', {
          name: 'Tentar de novo',
        }),
      )
      .toBeVisible()
    await expect.soft(form.locator('#name')).toHaveValue(newName)
    await page.unrouteAll({ behavior: 'wait' })

    const put = waitApi(page, 'PUT', /^\/profile$/)
    await page.getByTestId('profile-update-submit-btn').click()
    const r = await put
    expect(r.status()).toBeLessThan(300)
    expect.soft(r.request().postDataJSON()).toMatchObject({
      name: newName,
      email: user.email,
      notificationsEnabled: false,
      allowPasswordChange: false,
    })
    await expectToast(page, 'success', 'Perfil atualizado')
    await expect.soft(view.getByText(newName)).toBeVisible()
    // New name in the profile menu without F5.
    await page.getByTestId('profile-btn').click()
    await expect
      .soft(
        page.getByRole('menu').getByText(newName).first(),
        'menu de contas mostra o nome antigo: salvar o perfil so invalida profile, nao accounts (profile/-components/detail.tsx:110)',
      )
      .toBeVisible()
    await page.keyboard.press('Escape')

    // Re-editing shows the saved value; F5 too.
    await page.getByTestId('profile-edit-btn').click()
    await expect.soft(form.locator('#name')).toHaveValue(newName)
    await expect
      .soft(page.getByTestId('profile-notifications-enabled-switch'))
      .not.toBeChecked()
    await page.getByTestId('profile-update-cancel-btn').click()
    await page.reload()
    await expect
      .soft(page.getByTestId('profile-view').getByText(newName))
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('PROF-01a changing the e-mail requires the current password', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 422, url: /\/profile$/ })
    errors.allow({ kind: 'http', status: 401, url: /\/profile$/ })
    errors.allow({ kind: 'http', status: 400, url: /\/profile$/ })
    await page.goto('/profile')
    await page.getByTestId('profile-edit-btn').click()
    const form = page.getByTestId('profile-update-form')
    await expect(form.getByPlaceholder('Digite sua senha atual')).toHaveCount(0)
    const newEmail = user.email.replace('@', '.novo@')
    await form.locator('#email').fill('email-invalido')
    await form.locator('#name').click()
    await expect.soft(form.getByText('Digite um email válido')).toBeVisible()
    // (b) invalid SUBMITTED: invalid e-mail stays on the field and makes no PUT.
    const puts = countRequests(page, 'PUT', /^\/profile$/)
    await page.getByTestId('profile-update-submit-btn').click()
    await expect
      .soft(
        form.getByText('Digite um email válido'),
        'submit com e-mail invalido sem a mensagem',
      )
      .toBeVisible()
    expect.soft(puts(), 'e-mail invalido fez PUT').toBe(0)
    await form.locator('#email').fill(newEmail)
    const current = form.getByPlaceholder('Digite sua senha atual')
    await expect(
      current,
      '"Senha atual" nao aparece ao mudar o e-mail',
    ).toBeVisible()
    await page.getByTestId('profile-update-submit-btn').click()
    // Without the current password: message (on the field or the form) and nothing saved.
    await expect
      .soft(
        page
          .getByText(/senha atual/i)
          .and(page.locator('[data-slot="field-error"], [role="alert"]'))
          .first(),
        'sem mensagem pedindo a senha atual',
      )
      .toBeVisible({ timeout: 5_000 })
    await current.fill(user.password)
    const put = waitApi(page, 'PUT', /^\/profile$/)
    await page.getByTestId('profile-update-submit-btn').click()
    const r = await put
    expect.soft(r.status()).toBeLessThan(300)
    expect
      .soft(r.request().postDataJSON())
      .toMatchObject({ email: newEmail, currentPassword: user.password })
    // A new e-mail only takes effect after the link sent to it (commit e48c025a3, backend.md §5.7
    // item 7): the toast says where to look and the account keeps the current e-mail.
    await expectToast(page, 'success', 'Perfil atualizado')
    await expectToast(
      page,
      'success',
      `Enviamos um link de confirmação para ${newEmail}`,
    )
    await expect
      .soft(page.getByTestId('profile-view').getByText(user.email))
      .toBeVisible()
    await expect(
      page.getByTestId('profile-view').getByText(newEmail),
    ).toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-PROF-007
  test('PROF-01b "Voltar" leaves the profile to the root', async ({
    page,
    errors,
  }) => {
    await page.goto('/tables')
    await openProfile(page)
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect.soft(page).not.toHaveURL(/\/profile/)
    await page.goBack()
    await expect
      .soft(page, 'Voltar usa replace: Back nao volta ao perfil')
      .not.toHaveURL(/\/profile$/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-PROF-002
  test('PROF-01c user without group: the screen does not break', async ({
    page,
    errors,
  }) => {
    // There is no way to create an account without a group through the API; the /profile response is patched in the browser.
    await page.route(
      (u) => u.pathname === '/profile',
      async (r) => {
        if (r.request().method() !== 'GET') return r.fallback()
        const res = await r.fetch()
        await r.fulfill({
          response: res,
          json: {
            ...typed<Record<string, unknown>>(await res.json()),
            group: null,
          },
        })
      },
    )
    await page.goto('/tables')
    await sidebarItem(page, 'Perfil').first().click()
    await expect.soft(page.getByTestId('profile-page')).toBeVisible()
    await expect
      .soft(
        page.getByTestId('route-error-page'),
        'perfil sem grupo derruba a tela (profile-view.tsx:59)',
      )
      .toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-PROF-015 F-PROF-016 F-PROF-017 F-PROF-018 F-PROF-021
  test('PROF-02 change password, sign out and sign in with the new one', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(120_000)
    errors.allow({ kind: 'http', status: 401, url: /sign-in/ })
    // FE-090: changing the password ends the sessions and opens the sign-in; there the guard asks for the
    // (revoked) session and the transport tries to refresh: the 401s of a signed-out user.
    errors.allow({
      kind: 'http',
      status: 401,
      url: /\/authentication\/(accounts|refresh-token)$/,
    })
    const newPass = 'Nova@Senha789'
    await page.goto('/profile')
    await page.getByTestId('profile-edit-btn').click()
    const form = page.getByTestId('profile-update-form')
    await page.getByTestId('profile-change-password-switch').click()
    const cur = form.getByPlaceholder('Digite sua senha atual')
    const neu = form.getByPlaceholder('Digite sua nova senha')
    const conf = form.getByPlaceholder('Confirme sua nova senha')
    await expect(cur).toBeVisible()
    await neu.fill('abc')
    await conf.click()
    await expect
      .soft(form.getByText('A nova senha deve ter no mínimo 8 caracteres'))
      .toBeVisible()
    await neu.fill('abcdefgh')
    await conf.click()
    await expect
      .soft(
        form.getByText(
          'A nova senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
        ),
      )
      .toBeVisible()
    // (b) different confirmation.
    await neu.fill(newPass)
    await conf.fill('Outra@Senha000')
    await page.getByTestId('profile-update-submit-btn').click()
    await expect
      .soft(form.getByText(/As senhas não (conferem|são iguais)/).first())
      .toBeVisible()
    // New filled and current empty.
    await conf.fill(newPass)
    await page.getByTestId('profile-update-submit-btn').click()
    await expect.soft(form.getByText('Informe a senha atual')).toBeVisible()
    await form.getByTestId('field-password-toggle-btn').first().click()

    // (c) password with a trailing space: the front trims it (detail.tsx:162-169).
    await cur.fill(user.password)
    await neu.fill(`${newPass} `)
    await conf.fill(`${newPass} `)
    // Finding: `newPassword` is trimmed before `.confirmed()`, which compares with the raw `confirmPassword`
    // (lib/validator.ts:1185-1189): both equal with a trailing space give "As senhas nao conferem".
    const put = waitApi(page, 'PUT', /^\/profile$/)
    await page.getByTestId('profile-update-submit-btn').click()
    const mismatch = form
      .getByText(/As senhas não (conferem|são iguais)/)
      .first()
    await expect
      .soft(
        mismatch,
        'senhas iguais com espaco no fim recusadas como diferentes',
      )
      .toBeHidden({ timeout: 3_000 })
    await resubmitOnMismatch(mismatch, async () => {
      await neu.fill(newPass)
      await conf.fill(newPass)
      await page.getByTestId('profile-update-submit-btn').click()
    })
    const r = await put
    expect(r.status()).toBeLessThan(300)
    const body = typed<Record<string, unknown>>(r.request().postDataJSON())
    expect.soft(body).toMatchObject({
      allowPasswordChange: true,
      currentPassword: user.password,
    })
    expect
      .soft(body.confirmPassword, 'confirmPassword nao vai no payload')
      .toBeUndefined()
    test.info().annotations.push({
      type: 'info',
      description: `nova senha enviada com espaco no fim aparada: ${body.newPassword === newPass}`,
    })
    await expect
      .soft(
        toast(page, 'success', 'Perfil atualizado').first(),
        'trocar a senha cai no login sem o toast "Perfil atualizado"',
      )
      .toBeVisible({ timeout: 15_000 })
    await expect
      .soft(page.getByTestId('profile-change-password-switch'))
      .toHaveCount(0)

    // Sign out (disposable user's session) and sign in with the new one. The password change may already have
    // dropped the session: in that case the screen lands on sign-in without the toast (measured above).
    const signIn = page.getByTestId('sign-in-page')
    await page
      .getByTestId('sidebar-logout-btn')
      .or(signIn)
      .first()
      .waitFor({ timeout: 20_000 })
    await signOutUnlessDropped(page, signIn)
    await expect(signIn).toBeVisible({ timeout: 20_000 })
    resetRateLimit()
    const withSpace = await actorContext(browser, 'anon')
    try {
      await withSpace.page.goto('/')
      // Filling before hydration lost the e-mail (the controlled input goes back to the default).
      await waitHydrated(withSpace.page)
      await withSpace.page
        .getByLabel('E-mail', { exact: true })
        .fill(user.email)
      await withSpace.page
        .getByLabel('Senha', { exact: true })
        .fill(`${newPass} `)
      await withSpace.page.getByRole('button', { name: 'Entrar' }).click()
      // FE-089: the backend trims the password when saving and when checking, so the password typed with the
      // space gets in. Waits for the private screen instead of a fixed 3 s (sign-in + redirect + hydration
      // take longer on the dev server).
      await expect
        .soft(
          withSpace.page.getByTestId('app-sidebar'),
          'login com a senha digitada (com espaco) falhou',
        )
        .toBeVisible({ timeout: 20_000 })
    } finally {
      await withSpace.context.close()
    }
    resetRateLimit()
    await uiLogin(page, user.email, newPass)
    await expect(page.getByTestId('app-sidebar')).toBeVisible()
    user.password = newPass
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('PROF-02a wrong current password: message on the "Senha atual" field', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', url: /\/profile$/ })
    await page.goto('/profile')
    await page.getByTestId('profile-edit-btn').click()
    const form = page.getByTestId('profile-update-form')
    await page.getByTestId('profile-change-password-switch').click()
    await form.getByPlaceholder('Digite sua senha atual').fill('Errada@123')
    await form.getByPlaceholder('Digite sua nova senha').fill('Nova@Senha789')
    await form.getByPlaceholder('Confirme sua nova senha').fill('Nova@Senha789')
    const put = waitApi(page, 'PUT', /^\/profile$/)
    await page.getByTestId('profile-update-submit-btn').click()
    const r = await put
    expect.soft(r.status()).toBeGreaterThanOrEqual(400)
    const field = form
      .getByPlaceholder('Digite sua senha atual')
      .locator('xpath=ancestor::*[@data-slot="field-password"][1]')
    await expect
      .soft(
        field.locator('[data-slot="field-error"]'),
        'senha atual errada sem mensagem no campo',
      )
      .toBeVisible({ timeout: 5_000 })
    await expect.soft(form).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })
})
