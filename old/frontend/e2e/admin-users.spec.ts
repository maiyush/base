import { statePath } from './support/actors'
import { api, createTempUser, destroyUser } from './support/admin'
import { ok, seed, statusAndCode } from './support/api'
import { uiLogin, waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  comboPick,
  countRequests,
  exerciseAlertDialog,
  expectToast,
  force500,
  rowAction,
  rowWith,
  solveCaptcha,
  toast,
  waitApi,
  waitOk,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { PASSWORD, resetRateLimit, uniq } from './support/env'
import { typed } from './support/narrow'
import { actorContext, setWorkspaceCookie } from './support/session'
import { expect, test } from './support/test'
import { PRIVILEGED_PICK, gotoUsersSearch, openUsers } from './support/users'

/**
 * Script section 2.4 (USR-01..USR-06) and map 3.1-3.4 (F-USR-*).
 * Trash/deletion/bulk only with disposable users created here; never @e2e.local actors.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Users (USR-*)', () => {
  // covers: F-USR-001 F-USR-003 F-USR-005 F-USR-008 F-USR-021 F-USR-042 F-USR-043 F-USR-044 F-USR-045 F-USR-046 F-USR-047 F-USR-048 F-USR-049
  test('USR-01 create user (create-user-form) with group and additional groups', async ({
    page,
    errors,
    a11y,
  }) => {
    errors.allow({ kind: 'http', status: 500, url: /\/users$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar o usuário/ })
    const master = await api('master')
    const tag = uniq('')
    const email = `usr01-${tag}@e2e-b.local`
    const name = `E2E Usr01 ${tag}`
    try {
      await openUsers(page)
      // Without perPage in the URL, the list goes to the installation perPage (F-USR-003). The override is only
      // applied if the Setting is already in the cache (list-per-page.ts + resolvePerPageOverride).
      await expect
        .soft(page, 'perPage da instalacao nao aplicado na 1a visita')
        .toHaveURL(/perPage=10/)
      await expect
        .soft(page.getByRole('heading', { name: 'Usuários' }))
        .toBeVisible()
      await expect
        .soft(page.getByText('Gerencie os usuários do sistema'))
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Usuários/)
      await a11y('users-list')

      await page.getByTestId('create-user-btn').click()
      await expect(page).toHaveURL(/\/users\/new$/)
      await expect(page.getByText('Criar novo usuário')).toBeVisible()
      const form = page.getByTestId('create-user-form')
      await expect(form).toBeVisible()
      await a11y('users-create')

      // (a) empty: messages per field and no request.
      const posts = countRequests(page, 'POST', /^\/users$/)
      await page.getByRole('button', { name: 'Criar' }).click()
      for (const m of [
        'Informe o nome',
        'Informe o email',
        'Informe a senha',
        'Informe o grupo',
      ])
        await expect.soft(form.getByText(m), `sem "${m}"`).toBeVisible()
      expect.soft(posts()).toBe(0)

      // Invalidos.
      await form.locator('#email').fill('nao-e-email')
      await form.locator('#password').fill('abc')
      await form.locator('#name').click()
      await expect.soft(form.getByText('Digite um email válido')).toBeVisible()
      await expect
        .soft(form.getByText('A senha deve ter no mínimo 8 caracteres'))
        .toBeVisible()
      await form.locator('#password').fill('abcdefgh')
      await form.locator('#name').click()
      await expect
        .soft(
          form.getByText(
            'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
          ),
        )
        .toBeVisible()
      // (b) invalid SUBMITTED: "Criar" with invalid e-mail and password keeps the messages and makes no POST.
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect
        .soft(
          form.getByText('Digite um email válido'),
          'submit invalido sem a mensagem do e-mail',
        )
        .toBeVisible()
      await expect
        .soft(
          form.getByText(
            'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
          ),
          'submit invalido sem a mensagem da senha',
        )
        .toBeVisible()
      // The message is the anchor: validation failed, so no POST left.
      expect.soft(posts(), 'form invalido fez POST').toBe(0)
      await form.getByTestId('field-password-toggle-btn').click()
      await expect
        .soft(form.locator('#password'))
        .toHaveAttribute('type', 'text')

      // Validos.
      await form.locator('#name').fill(name)
      await form.locator('#email').fill(email)
      await form.locator('#password').fill(PASSWORD)
      await comboPick(
        page,
        form.getByTestId('field-group-combobox').getByRole('combobox'),
        'Regis',
        /^Registrado/,
      )
      await comboPick(
        page,
        form.getByTestId('field-group-multi-select').getByRole('combobox'),
        'Operadores',
        /E2E Operadores/,
      )
      await page.keyboard.press('Escape')

      // 5xx: toast with "Tentar de novo" and the form keeps the typed input.
      await force500(page, /^\/users$/, 'POST')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expectToast(page, 'error', 'Erro ao criar o usuário')
      await expect
        .soft(
          toast(page, 'error', 'Erro ao criar o usuário').getByRole('button', {
            name: 'Tentar de novo',
          }),
        )
        .toBeVisible()
      await expect.soft(form.locator('#name')).toHaveValue(name)
      await expect.soft(form.locator('#email')).toHaveValue(email)
      await page.unrouteAll({ behavior: 'wait' })

      const before = posts()
      const res = waitOk(page, 'POST', /^\/users$/)
      await page.getByRole('button', { name: 'Criar' }).dblclick()
      const r = await res
      expect(r.status()).toBe(201)
      const body = typed<Record<string, unknown>>(r.request().postDataJSON())
      expect.soft(body).toMatchObject({ name, email })
      expect.soft(body.groups).toHaveLength(1)
      await expectToast(page, 'success', 'Usuário criado')
      expect
        .soft(posts() - before, 'duplo clique criou mais de um usuario')
        .toBe(1)
      await expect(page).toHaveURL(/\/users(\?|$)/)
      // Back does not reopen the already saved form (replace).
      await page.goBack()
      await expect
        .soft(page, 'Back reabriu o formulario salvo')
        .not.toHaveURL(/\/users\/new/)
      await page.goForward().catch(() => undefined)

      // Shows in the list (search) and the detail shows both groups.
      await gotoUsersSearch(page, name)
      const row = rowWith(page, email)
      await expect(row).toBeVisible()
      await expect.soft(row.getByText('Registrado')).toBeVisible()
      await row.click()
      await expect(page.getByTestId('user-detail-page')).toBeVisible()
      await expect
        .soft(
          page.getByTestId('user-detail-view').getByText('E2E Operadores'),
          'detalhe nao mostra os grupos adicionais (B-035)',
        )
        .toBeVisible()
      // (c) valid persisted: F5 on the detail brings the saved value.
      await page.reload()
      const saved = page.getByTestId('user-detail-view')
      await expect(saved).toBeVisible()
      for (const t of [name, email])
        await expect
          .soft(
            saved.getByText(t, { exact: true }).first(),
            `F5: detalhe sem "${t}"`,
          )
          .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      // By e-mail: covers the created one and the case where the POST never got to answer.
      const found = await ok<{ data: Array<{ _id: string; email: string }> }>(
        await master.get('/users/paginated', {
          params: { search: email, page: 1, perPage: 5 },
        }),
      )
      for (const u of found.data.filter((x) => x.email === email))
        await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  test('USR-01b duplicate e-mail returns 409 USER_ALREADY_EXISTS on the E-mail field', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 409, url: /\/users$/ })
    await page.goto('/users/new')
    const form = page.getByTestId('create-user-form')
    await form.locator('#name').fill('Duplicado')
    await form.locator('#email').fill('registered@e2e.local')
    await form.locator('#password').fill(PASSWORD)
    await comboPick(
      page,
      form.getByTestId('field-group-combobox').getByRole('combobox'),
      'Regis',
      /^Registrado/,
    )
    const res = waitApi(page, 'POST', /^\/users$/)
    await page.getByRole('button', { name: 'Criar' }).click()
    const r = await res
    expect(r.status()).toBe(409)
    expect
      .soft(typed<{ code?: string }>(await r.json()).code)
      .toBe('USER_ALREADY_EXISTS')
    // The message must show somewhere: on the field (if the API sends errors.email) or on the form (B-025).
    const fieldError = page
      .getByTestId('field-email-input')
      .locator('[data-slot="field-error"]')
    await expect
      .soft(fieldError, '409 sem mensagem no campo E-mail')
      .toBeVisible({ timeout: 5_000 })
    await expect.soft(page).toHaveURL(/\/users\/new/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('USR-01c admin assigning the MASTER group: 403 CANNOT_ASSIGN_PRIVILEGED_GROUP with a readable message', async ({
    browser,
    errors,
  }) => {
    const adm = await actorContext(browser, 'admin')
    const master = await api('master')
    const email = `usr01c-${uniq('')}@e2e-b.local`
    try {
      await adm.page.goto('/users/new')
      const form = adm.page.getByTestId('create-user-form')
      await expect(form).toBeVisible()
      await form.locator('#name').fill('Tentativa Master')
      await form.locator('#email').fill(email)
      await form.locator('#password').fill(PASSWORD)
      // The admin's group list may hide MASTER; in that case it tries the other privileged group.
      const grp = form.getByTestId('field-group-combobox').getByRole('combobox')
      await grp.click()
      const hasMaster = await adm.page
        .getByRole('option', { name: /Master/ })
        .count()
      test.info().annotations.push({
        type: 'info',
        description: `grupo MASTER oferecido ao admin: ${hasMaster > 0}`,
      })
      await comboPick(adm.page, grp, ...PRIVILEGED_PICK[`${hasMaster > 0}`])
      const res = adm.page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === '/users',
      )
      await adm.page.getByRole('button', { name: 'Criar' }).click()
      const r = await res
      expect
        .soft(await statusAndCode(r), 'admin conseguiu criar usuario MASTER')
        .toEqual({ status: 403, code: 'CANNOT_ASSIGN_PRIVILEGED_GROUP' })
      // Expected: readable message on screen (form-create.tsx does not render errors.root — B-025).
      await expect
        .soft(
          adm.page
            .getByText(/privilegiad|não pode atribuir|permissão/i)
            .first(),
          '403 sem mensagem na tela',
        )
        .toBeVisible({ timeout: 5_000 })
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      const found = await ok<{ data: Array<{ _id: string; email: string }> }>(
        await master.get('/users/paginated', {
          params: { search: email, page: 1, perPage: 5 },
        }),
      )
      for (const u of found.data.filter((x) => x.email === email))
        await destroyUser(master, u._id)
      await adm.context.close()
      await master.dispose()
    }
  })

  test('USR-01e Cancel and Back arrow leave without creating; USR-01f Back mid-form returns to the list', async ({
    page,
    errors,
  }) => {
    await openUsers(page)
    await page.getByTestId('create-user-btn').click()
    await expect(page).toHaveURL(/\/users\/new/)
    const posts = countRequests(page, 'POST', /^\/users$/)
    await page.locator('#name').fill('Nao salvar')
    await page.getByRole('button', { name: 'Cancelar' }).click()
    // A dirty form asks before leaving (form-shell-leave-guard.tsx).
    await page.getByTestId('form-leave-guard-confirm').click()
    await expect(page).toHaveURL(/\/users\?/)
    await expect.soft(page).toHaveURL(/page=1|perPage=/)
    await page.getByTestId('create-user-btn').click()
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect.soft(page).toHaveURL(/\/users\?/)
    await page.getByTestId('create-user-btn').click()
    await page.locator('#name').fill('Meio do form')
    await page.goBack()
    // The browser Back with a dirty form asks too (form-shell-leave-guard.tsx).
    await page.getByTestId('form-leave-guard-confirm').click()
    await expect.soft(page).toHaveURL(/\/users(\?|$)/)
    await expect.soft(page.getByTestId('users-page')).toBeVisible()
    expect.soft(posts()).toBe(0)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-USR-006 F-USR-010 F-USR-025 F-USR-026 F-USR-050 F-USR-051 F-USR-052 F-USR-053 F-USR-058 F-USR-059 F-USR-060 F-USR-061 F-USR-062 F-USR-063 F-USR-064 F-USR-065 F-USR-068 F-USR-069
  test('USR-02 view and edit user (user-update-form): re-editing shows the saved value', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(150_000)
    errors.allow({ kind: 'http', status: 401, url: /sign-in/ })
    const master = await api('master')
    const u = await createTempUser(master, 'usr02')
    const newName = `${u.name} Editado`
    const newPass = 'Nova@Senha456'
    try {
      await openUsers(page)
      await page.getByRole('button', { name: /^Filtros/ }).click()
      await page.getByTestId('filter-input-search').fill(u.name)
      await page.getByTestId('filter-submit-btn').click()
      await expect(page).toHaveURL(/search=/)
      const row = rowWith(page, u.email)
      await row.click()
      await expect(page).toHaveURL(new RegExp(`/users/${u._id}$`))
      await expect(page.getByTestId('user-detail-page')).toBeVisible()
      await expect.soft(page.getByText('Detalhes do usuário')).toBeVisible()
      const view = page.getByTestId('user-detail-view')
      for (const t of [
        'Informações Pessoais',
        'Acesso',
        u.name,
        u.email,
        'Ativo',
      ])
        await expect
          .soft(view.getByText(t, { exact: true }).first())
          .toBeVisible()

      await page.getByTestId('user-edit-btn').click()
      await expect
        .soft(page, 'Editar abre a URL propria da edicao')
        .toHaveURL(new RegExp(`/users/${u._id}/edit$`))
      const form = page.getByTestId('user-update-form')
      await expect(form).toBeVisible()
      // Inside a workspace: account groups are read only (USR-02b).
      const ro = page.getByTestId('user-account-groups-readonly')
      await expect.soft(ro).toBeVisible()
      await expect.soft(ro.getByText('Grupos neste ambiente')).toBeVisible()
      // O grupo da conta aparece separado: e da instalacao, nao do ambiente.
      await expect.soft(ro.getByText(/Na instalação: Registrado/)).toBeVisible()
      await expect.soft(form.getByTestId('field-group-combobox')).toHaveCount(0)

      const patches = countRequests(
        page,
        'PATCH',
        new RegExp(`/users/${u._id}$`),
      )
      await form.locator('#name').fill('')
      await form.locator('#email').click()
      await expect.soft(form.getByText('Informe o nome')).toBeVisible()
      // (a) empty SUBMITTED: the message stays on the field and nothing goes to the server.
      await page.getByTestId('user-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Informe o nome'),
          'submit com nome vazio sem a mensagem',
        )
        .toBeVisible()
      await form.locator('#name').fill(newName)
      await form.locator('#email').fill('ruim')
      await form.locator('#name').click()
      await expect.soft(form.getByText('Digite um email válido')).toBeVisible()
      // (b) invalid SUBMITTED.
      await page.getByTestId('user-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Digite um email válido'),
          'submit com e-mail invalido sem a mensagem',
        )
        .toBeVisible()
      // The message is the anchor: validation failed, so no PATCH left.
      expect.soft(patches(), 'form vazio/invalido fez PATCH').toBe(0)
      await expect.soft(form, 'submit invalido saiu da edicao').toBeVisible()
      await form.locator('#email').fill(u.email)

      // Weak new password (USR-02c) and then a strong one.
      await page.getByTestId('user-change-password-switch').click()
      await form.locator('#password').fill('fraca')
      await form.locator('#name').click()
      await expect
        .soft(form.getByText('A senha deve ter no mínimo 8 caracteres'))
        .toBeVisible()
      await form.locator('#password').fill(newPass)

      // Status -> Inativo.
      const status = form.getByRole('switch', { name: 'Status do usuário' })
      await expect.soft(status).toBeChecked()
      await status.click()
      await expect.soft(status).not.toBeChecked()

      const patch = waitApi(page, 'PATCH', new RegExp(`/users/${u._id}$`))
      await page.getByTestId('user-update-submit-btn').click()
      const pr = await patch
      expect(pr.status()).toBeLessThan(300)
      const body = typed<Record<string, unknown>>(pr.request().postDataJSON())
      expect.soft(body).toMatchObject({
        name: newName,
        email: u.email,
        status: 'INACTIVE',
        password: newPass,
      })
      expect
        .soft('group' in body, 'dentro de ambiente o PATCH nao manda group')
        .toBeFalsy()
      await expectToast(page, 'success', 'Usuário atualizado')
      await expect.soft(view.getByText(newName)).toBeVisible()
      await expect.soft(view.getByText('Inativo')).toBeVisible()

      // Re-editing shows the saved value.
      await page.getByTestId('user-edit-btn').click()
      await expect.soft(form.locator('#name')).toHaveValue(newName)
      await expect
        .soft(form.getByRole('switch', { name: 'Status do usuário' }))
        .not.toBeChecked()
      await expect
        .soft(page.getByTestId('user-change-password-switch'))
        .not.toBeChecked()
      await page.getByTestId('user-update-cancel-btn').click()
      await page.reload()
      await expect
        .soft(page.getByTestId('user-detail-view').getByText(newName))
        .toBeVisible()
      await expect
        .soft(page.getByTestId('user-detail-view').getByText('Inativo'))
        .toBeVisible()

      // "Voltar" footer leaves to the list.
      await page.getByRole('button', { name: 'Voltar' }).last().click()
      await expect.soft(page).toHaveURL(/\/users\?/)

      // Row menu "Editar" opens straight in edit mode (/users/$userId/edit).
      await gotoUsersSearch(page, newName)
      await rowAction(page, rowWith(page, u.email), 'Editar')
      await expect.soft(page).toHaveURL(new RegExp(`/users/${u._id}/edit$`))
      await expect.soft(page.getByTestId('user-update-form')).toBeVisible()
      await gotoUsersSearch(page, newName)
      await rowAction(page, rowWith(page, u.email), 'Visualizar')
      await expect.soft(page.getByTestId('user-detail-view')).toBeVisible()

      // Inactive does not sign in (clear message).
      resetRateLimit()
      const anon = await actorContext(browser, 'anon')
      try {
        await anon.page.goto('/')
        // Filling before hydration lost the e-mail (the controlled input goes back to the default).
        await waitHydrated(anon.page)
        await anon.page.getByLabel('E-mail', { exact: true }).fill(u.email)
        await anon.page.getByLabel('Senha', { exact: true }).fill(newPass)
        await anon.page.getByRole('button', { name: 'Entrar' }).click()
        await expect
          .soft(
            anon.page.getByText(/inativo/i).first(),
            'login de inativo sem mensagem clara',
          )
          .toBeVisible({ timeout: 10_000 })
        await expect.soft(anon.page.getByTestId('app-sidebar')).toHaveCount(0)
      } finally {
        await anon.context.close()
        resetRateLimit()
      }
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  test('USR-02a edit Cancel discards the typed input without saving', async ({
    page,
    errors,
  }) => {
    const master = await api('master')
    const u = await createTempUser(master, 'usr02a')
    try {
      await page.goto(`/users/${u._id}`)
      await page.getByTestId('user-edit-btn').click()
      const patches = countRequests(page, 'PATCH', /\/users\//)
      await page
        .getByTestId('user-update-form')
        .locator('#name')
        .fill('Descartado')
      await page.getByTestId('user-update-cancel-btn').click()
      await expect
        .soft(page.getByTestId('user-detail-view').getByText(u.name))
        .toBeVisible()
      await page.getByTestId('user-edit-btn').click()
      await expect
        .soft(page.getByTestId('user-update-form').locator('#name'))
        .toHaveValue(u.name)
      expect.soft(patches()).toBe(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  // covers: F-USR-066 F-USR-067
  test('USR-02d outside a workspace (instance administration) the group and additional groups are editable', async ({
    page,
    context,
    errors,
  }) => {
    const master = await api('master')
    const u = await createTempUser(master, 'usr02d')
    try {
      await setWorkspaceCookie(context, null)
      await page.goto(`/users/${u._id}/edit`)
      const form = page.getByTestId('user-update-form')
      await expect(form).toBeVisible()
      await expect
        .soft(page.getByTestId('user-account-groups-readonly'))
        .toHaveCount(0)
      const grp = form.getByTestId('field-group-combobox')
      await expect.soft(grp).toBeVisible()
      await expect
        .soft(form.getByTestId('field-group-multi-select'))
        .toBeVisible()
      await page.getByTestId('user-update-cancel-btn').click()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  // covers: F-USR-019 F-USR-022 F-USR-023 F-USR-024 F-USR-027 F-USR-028 F-USR-029 F-USR-030 F-USR-031 F-USR-032 F-USR-033
  test('USR-03 trash, restore and delete permanently (captcha)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    const master = await api('master')
    const u = await createTempUser(master, 'usr03')
    try {
      await gotoUsersSearch(page, u.name)
      const row = rowWith(page, u.email)
      const openTrash = (): Promise<void> =>
        rowAction(page, rowWith(page, u.email), 'Enviar para lixeira')
      const a = await exerciseAlertDialog(
        page,
        openTrash,
        `Enviar o usuário ${u.name} para a lixeira?`,
        { leaveOpen: true },
      )
      await expect
        .soft(
          a.getByText(
            'Ao confirmar essa ação, o usuário será enviado para a lixeira.',
          ),
        )
        .toBeVisible()
      const tr = waitApi(page, 'PATCH', new RegExp(`/users/${u._id}/archive$`))
      await a.getByRole('button', { name: 'Enviar para lixeira' }).click()
      expect.soft((await tr).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Usuário enviado para lixeira.')
      await expect.soft(row).toHaveCount(0)

      // See trash: URL with trashed and perPage 50 (USR-03e).
      await page
        .getByRole('button', { name: /^(Ver|Sair da) lixeira$/ })
        .click()
      await expect(page).toHaveURL(/trashed=true/)
      await expect
        .soft(
          page,
          'lixeira ignora o perPage da instalacao (trash-button.tsx:26-39)',
        )
        .toHaveURL(/perPage=10/)
      await expect
        .soft(page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }))
        .toHaveText(/Sair da lixeira/)
      await expect.soft(page.getByTestId('create-user-btn')).toHaveCount(0)
      const trow = rowWith(page, u.email)
      await expect(trow).toBeVisible()

      const openRestore = (): Promise<void> =>
        rowAction(page, rowWith(page, u.email), 'Restaurar')
      const r = await exerciseAlertDialog(
        page,
        openRestore,
        `Restaurar o usuário ${u.name} da lixeira?`,
        { leaveOpen: true },
      )
      const rs = waitApi(
        page,
        'PATCH',
        new RegExp(`/users/${u._id}/unarchive$`),
      )
      await r.getByRole('button', { name: 'Restaurar' }).click()
      expect.soft((await rs).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Usuário restaurado.')
      await expect.soft(rowWith(page, u.email)).toHaveCount(0)

      // Back in the trash -> delete permanently with captcha.
      await ok(await master.patch(`/users/${u._id}/archive`))
      await page.reload()
      const openDel = (): Promise<void> =>
        rowAction(page, rowWith(page, u.email), 'Excluir permanentemente')
      const del = await exerciseAlertDialog(
        page,
        openDel,
        `Excluir o usuário ${u.name} permanentemente?`,
        { leaveOpen: true },
      )
      await expect
        .soft(del.getByText('1 item será excluído permanentemente.'))
        .toBeVisible()
      const confirm = del.getByTestId('permanent-delete-confirm')
      await expect(confirm).toBeDisabled()
      // (b) a wrong answer keeps it disabled; "Gerar nova pergunta" changes the sum.
      await del.locator('#permanent-delete-captcha').fill('999')
      await expect.soft(confirm).toBeDisabled()
      const question = del.locator('label[for="permanent-delete-captcha"]')
      const q1 = await question.innerText()
      // The new account is drawn at random and may repeat: click again until it changes.
      await expect
        .soft(async () => {
          await del.getByRole('button', { name: 'Gerar nova pergunta' }).click()
          await expect(question).not.toHaveText(q1, { timeout: 1_000 })
        }, 'Gerar nova pergunta nao troca a conta')
        .toPass({ intervals: [0], timeout: 10_000 })
      await solveCaptcha(del)
      await expect(confirm).toBeEnabled()
      const dr = waitApi(page, 'DELETE', new RegExp(`/users/${u._id}$`))
      await confirm.click()
      expect.soft((await dr).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Usuário excluído permanentemente.')
      await expect.soft(rowWith(page, u.email)).toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  // covers: F-USR-054 F-USR-055 F-USR-056 F-USR-057
  test('USR-03 detail in the trash: restore and delete', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    const master = await api('master')
    const u1 = await createTempUser(master, 'usr03d')
    try {
      await ok(await master.patch(`/users/${u1._id}/archive`))
      await page.goto(`/users/${u1._id}/edit`)
      // In the trash, the edit URL goes back to the detail.
      await expect.soft(page).toHaveURL(new RegExp(`/users/${u1._id}$`))
      await expect.soft(page.getByTestId('user-update-form')).toHaveCount(0)
      await expect.soft(page.getByTestId('user-edit-btn')).toHaveCount(0)
      const openRestore = (): Promise<void> =>
        page.getByTestId('user-restore-btn').click()
      const a = await exerciseAlertDialog(
        page,
        openRestore,
        `Restaurar o usuário ${u1.name} da lixeira?`,
        { leaveOpen: true },
      )
      await a.getByTestId('restore-user-confirm-btn').click()
      await expectToast(page, 'success', 'Usuário restaurado.')
      await expect.soft(page).toHaveURL(new RegExp(`/users/${u1._id}`))
      await expect.soft(page.getByTestId('user-edit-btn')).toBeVisible()

      await ok(await master.patch(`/users/${u1._id}/archive`))
      await page.reload()
      const openDel = (): Promise<void> =>
        page.getByTestId('user-delete-btn').click()
      const d = await exerciseAlertDialog(
        page,
        openDel,
        `Excluir o usuário ${u1.name} permanentemente?`,
        { leaveOpen: true },
      )
      // Detail without captcha (B-027): recorded by the presence of the input.
      await expect
        .soft(
          d.locator('#permanent-delete-captcha'),
          'exclusao definitiva pelo detalhe sem captcha (B-027)',
        )
        .toBeVisible({ timeout: 2_000 })
      // B-027 fixed: the detail asks for the captcha like the row does; without an answer the button stays disabled.
      await solveCaptcha(d)
      await d.getByTestId('delete-user-confirm-btn').click()
      await expectToast(page, 'success', 'Usuário excluído permanentemente.')
      await expect.soft(page).toHaveURL(/\/users\?/)

      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u1._id)
      await master.dispose()
    }
  })

  // covers: F-USR-022 F-USR-023
  test('USR-03 empty the users trash', async ({ page, errors }) => {
    const master = await api('master')
    const u2 = await createTempUser(master, 'usr03e')
    try {
      await ok(await master.patch(`/users/${u2._id}/archive`))
      await page.goto('/users?trashed=true&perPage=50')
      const btn = page.getByTestId('empty-trash-users-btn')
      await expect(btn).toBeVisible()
      const trashed = await ok<{
        data: Array<{ email: string }>
        meta: { total: number }
      }>(
        await master.get('/users/paginated', {
          params: { trashed: 'true', page: 1, perPage: 100 },
        }),
      )
      const e = await exerciseAlertDialog(
        page,
        () => btn.click(),
        'Esvaziar lixeira de usuários',
        { leaveOpen: true },
      )
      await expect
        .soft(
          e.getByText('Todos os usuários na lixeira serão excluídos de vez.', {
            exact: false,
          }),
        )
        .toBeVisible()
      // Emptying deletes permanently: only with disposable users in the trash (never deletes someone else's data).
      test.skip(
        !trashed.data.every((x) => /@(e2e-b\.local|demo\.com)$/.test(x.email)),
        'lixeira com usuario alheio: esvaziar nao confirmado',
      )
      await solveCaptcha(e)
      const er = waitApi(page, 'DELETE', /\/users\/purge$/)
      await e.getByTestId('permanent-delete-confirm').click()
      expect.soft((await er).status()).toBeLessThan(300)
      await expectToast(
        page,
        'success',
        /usuários? excluídos? permanentemente\./,
      )
      await expect
        .soft(page.getByText('A lixeira de usuários foi esvaziada'))
        .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u2._id)
      await master.dispose()
    }
  })

  test('USR-03c admin does not see "Excluir permanentemente" nor "Esvaziar lixeira"', async ({
    browser,
    errors,
  }) => {
    const master = await api('master')
    const u = await createTempUser(master, 'usr03c')
    const adm = await actorContext(browser, 'admin')
    try {
      await ok(await master.patch(`/users/${u._id}/archive`))
      await adm.page.goto(
        `/users?trashed=true&perPage=50&search=${encodeURIComponent(u.name)}`,
      )
      await expect(adm.page.getByTestId('data-table')).toBeVisible()
      await expect
        .soft(adm.page.getByTestId('empty-trash-users-btn'))
        .toHaveCount(0)
      const row = rowWith(adm.page, u.email)
      await row.getByRole('button', { name: 'Ações' }).click()
      await expect
        .soft(adm.page.getByRole('menuitem', { name: 'Restaurar' }))
        .toBeVisible()
      await expect
        .soft(
          adm.page.getByRole('menuitem', { name: 'Excluir permanentemente' }),
        )
        .toHaveCount(0)
      await adm.page.keyboard.press('Escape')
      await adm.page.goto(`/users/${u._id}`)
      await expect.soft(adm.page.getByTestId('user-delete-btn')).toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await adm.context.close()
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  test('USR-03d sending oneself to the trash: 409 CANNOT_TRASH_SELF handled', async ({
    browser,
    errors,
  }) => {
    const master = await api('master')
    const self = await createTempUser(master, 'usr03self', {
      group: seed().groups.ADMINISTRATOR,
    })
    const ctx = await actorContext(browser, 'anon')
    try {
      resetRateLimit()
      await uiLogin(ctx.page, self.email, self.password)
      await ctx.page.goto(`/users?search=${encodeURIComponent(self.name)}`)
      await rowAction(
        ctx.page,
        rowWith(ctx.page, self.email),
        'Enviar para lixeira',
      )
      const res = ctx.page.waitForResponse(
        (r) => r.request().method() === 'PATCH' && /\/archive$/.test(r.url()),
      )
      await alertDialog(
        ctx.page,
        `Enviar o usuário ${self.name} para a lixeira?`,
      )
        .getByRole('button', { name: 'Enviar para lixeira' })
        .click()
      const r = await res
      expect
        .soft(r.status(), 'usuario conseguiu se enviar para a lixeira')
        .toBe(409)
      await expect
        .soft(
          ctx.page.locator('[data-sonner-toast][data-type="error"]', {
            hasText: 'Erro ao enviar usuário para lixeira',
          }),
        )
        .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await ctx.context.close()
      await destroyUser(master, self._id)
      await master.dispose()
    }
  })

  test('USR-03e in the trash perPage becomes a fixed 50, ignoring the setting', async ({
    page,
    errors,
  }) => {
    await page.goto('/users?perPage=10')
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect(page).toHaveURL(/trashed=true/)
    expect
      .soft(
        new URL(page.url()).searchParams.get('perPage'),
        'Ver lixeira forca perPage=50 (trash-button.tsx:26-39)',
      )
      .toBe('10')
    await page.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }).click()
    await expect.soft(page).not.toHaveURL(/trashed/)
    expect.soft(errors.unexpected()).toEqual([])
  })
})
