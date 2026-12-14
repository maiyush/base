import { statePath } from './support/actors'
import {
  api,
  createTempGroup,
  destroyGroup,
  destroyUser,
  gotoGroupsSearch,
  loginAs,
  memberWithGroup,
} from './support/admin'
import { ok, seed, statusAndCode } from './support/api'
import {
  allowShellDups,
  catchDownload,
  comboPick,
  countRequests,
  exerciseAlertDialog,
  expectToast,
  force500,
  rowAction,
  rowWith,
  sidebarItem,
  solveCaptcha,
  toast,
  waitApi,
  waitOk,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import { typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

/**
 * Script section 2.5 (GRP-01, GRP-02) and map 3.5-3.8 (F-GRP-*).
 * Only disposable groups ("E2E GB ..."); E2E Operadores and the system groups are not changed.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

const ALL_PERMS = [
  'Criar tabela',
  'Editar tabela',
  'Remover tabela',
  'Visualizar tabela',
  'Criar campo',
  'Editar campo',
  'Remover campo',
  'Visualizar campo',
  'Criar registro',
  'Editar registro',
  'Remover registro',
  'Visualizar registro',
  'Baixar CSV',
  'Enviar CSV',
  'Gerenciar usuários',
  'Gerenciar menu',
  'Gerenciar grupos de usuários',
  'Gerenciar configurações',
  'Gerenciar ferramentas',
  'Gerenciar plugins',
  'Usar o assistente de IA',
  'Gerenciar workspace',
  'Clonar tabela',
  'Importar e exportar tabela',
  'Gerar dados de teste',
  'Importar de outra instalação',
  'Usar o cofre de senhas',
  'Modelar processos BPM',
]

test.describe('Groups (GRP-*)', () => {
  // covers: F-GRP-001 F-GRP-002 F-GRP-005 F-GRP-007 F-GRP-018 F-GRP-034 F-GRP-035 F-GRP-036 F-GRP-037 F-GRP-038 F-GRP-039 F-GRP-040 F-GRP-041 F-GRP-042
  test('GRP-01 create custom group with permissions and included groups (create-group-form)', async ({
    page,
    browser,
    errors,
    a11y,
    cleanup,
  }) => {
    test.setTimeout(180_000)
    errors.allow({ kind: 'http', status: 500, url: /\/user-group$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar o grupo/ })
    const master = await api('master')
    cleanup(() => master.dispose())
    const name = `E2E GB Leitores ${uniq('')}`
    await page.goto('/tables')
    await sidebarItem(page, 'Grupos').first().click()
    await expect(page).toHaveURL(/\/groups/)
    await expect(page.getByTestId('groups-page')).toBeVisible()
    await expect
      .soft(page.getByRole('heading', { name: 'Grupos' }))
      .toBeVisible()
    await expect
      .soft(page.getByText('Gerencie os grupos de permissão'))
      .toBeVisible()
    await expect.soft(page).toHaveTitle(/Grupos/)
    await a11y('groups-list')

    await page.getByTestId('create-group-btn').click()
    await expect(page).toHaveURL(/\/groups\/new$/)
    await expect(page.getByTestId('create-group-page')).toBeVisible()
    await expect.soft(page.getByText('Criar novo grupo')).toBeVisible()
    const form = page.getByTestId('create-group-form')

    // (a) empty.
    const posts = countRequests(page, 'POST', /^\/user-group$/)
    await page.getByTestId('create-group-submit-btn').click()
    await expect.soft(form.getByText('Informe o nome')).toBeVisible()
    await expect
      .soft(form.getByText('Pelo menos uma permissão é obrigatória'))
      .toBeVisible()
    expect.soft(posts()).toBe(0)

    await form.locator('#name').fill(name)
    await form.locator('#description').fill('x'.repeat(256))
    await form.locator('#name').click()
    await expect
      .soft(form.getByText('Informe no máximo 255 caracteres'))
      .toBeVisible()
    // (b) invalid SUBMITTED: a too-long description stays in the field and makes no POST.
    await page.getByTestId('create-group-submit-btn').click()
    await expect
      .soft(
        form.getByText('Informe no máximo 255 caracteres'),
        'submit invalido sem a mensagem da descricao',
      )
      .toBeVisible()
    // The message is the anchor: validation failed, so no POST left.
    expect.soft(posts(), 'form invalido fez POST').toBe(0)
    await form.locator('#description').fill('Grupo de leitura da suite E2E')

    // (d) the 28 capabilities with the PERMISSION_LABEL_MAPPER labels, in a
    // checklist grouped by area.
    const perm = form.getByTestId('field-permission-checklist')
    for (const label of ALL_PERMS)
      await expect
        .soft(
          perm.getByRole('checkbox', { name: label, exact: true }),
          `permissao "${label}"`,
        )
        .toBeVisible()
    await perm
      .getByRole('checkbox', { name: 'Gerenciar menu', exact: true })
      .click()
    await perm
      .getByRole('checkbox', { name: 'Visualizar tabela', exact: true })
      .click()
    await expect
      .soft(perm.getByRole('checkbox', { name: 'Gerenciar menu', exact: true }))
      .toBeChecked()
    await expect
      .soft(perm.getByTestId('permission-area-tabelas-count'))
      .toHaveText('1 de 4')
    // The area's "Todas" checks and unchecks all four at once.
    const allTables = perm.getByTestId('permission-area-tabelas-all')
    await allTables.click()
    await expect
      .soft(perm.getByTestId('permission-area-tabelas-count'))
      .toHaveText('4 de 4')
    await allTables.click()
    await expect
      .soft(perm.getByTestId('permission-area-tabelas-count'))
      .toHaveText('0 de 4')
    await perm
      .getByRole('checkbox', { name: 'Visualizar tabela', exact: true })
      .click()

    const enc = form
      .getByTestId('field-group-multi-select')
      .getByRole('combobox')
    await comboPick(page, enc, 'Operadores', /E2E Operadores/)
    await page.keyboard.press('Escape')

    // 5xx: toast with "Tentar de novo", the typed input stays.
    await force500(page, /^\/user-group$/, 'POST')
    await page.getByTestId('create-group-submit-btn').click()
    await expectToast(page, 'error', 'Erro ao criar o grupo')
    await expect
      .soft(
        toast(page, 'error', 'Erro ao criar o grupo').getByRole('button', {
          name: 'Tentar de novo',
        }),
      )
      .toBeVisible()
    await expect.soft(form.locator('#name')).toHaveValue(name)
    await page.unrouteAll({ behavior: 'wait' })

    const before = posts()
    const res = waitOk(page, 'POST', /^\/user-group$/)
    await page.getByTestId('create-group-submit-btn').dblclick()
    const r = await res
    expect(r.status()).toBe(201)
    const groupId = typed<{ _id: string }>(await r.json())._id
    cleanup(() => destroyGroup(master, groupId))
    const body = typed<{
      permissions: Array<string>
      encompasses: Array<string>
      description: string
    }>(r.request().postDataJSON())
    expect.soft(body.permissions).toHaveLength(2)
    expect.soft(body.encompasses).toEqual([seed().groups.CUSTOM])
    await expectToast(page, 'success', 'Grupo criado')
    expect.soft(posts() - before, 'duplo clique criou dois grupos').toBe(1)
    await expect(page).toHaveURL(/\/groups(\?|$)/)
    await page.goBack()
    await expect
      .soft(page, 'Back reabriu o form salvo')
      .not.toHaveURL(/\/groups\/new/)

    // Detalhe.
    await gotoGroupsSearch(page, name)
    await rowWith(page, name).click()
    await expect(page.getByTestId('group-detail-page')).toBeVisible()
    const view = page.getByTestId('group-detail-view')
    await expect.soft(page.getByText('Detalhes do grupo')).toBeVisible()
    for (const t of [
      'Slug (identificador)',
      name,
      'Grupo de leitura da suite E2E',
      'Permissões atribuídas',
      'Gerenciar menu',
      'Visualizar tabela',
    ])
      await expect.soft(view.getByText(t).first()).toBeVisible()
    // (c) valid persisted: F5 on the detail brings the saved value.
    await page.reload()
    await expect(view).toBeVisible()
    for (const t of [name, 'Grupo de leitura da suite E2E', 'Gerenciar menu'])
      await expect
        .soft(view.getByText(t).first(), `F5: detalhe sem "${t}"`)
        .toBeVisible()
    // The view does not show the included groups; re-editing must bring the saved value (if it came empty, saving would erase it).
    await page.getByTestId('group-edit-btn').click()
    await expect
      .soft(
        page
          .getByTestId('group-update-form')
          .getByTestId('field-group-multi-select')
          .getByText('E2E Operadores'),
        'englobados nao voltam na edicao',
      )
      .toBeVisible()
    await page.getByTestId('group-update-cancel-btn').click()

    // Capability via custom group: a group member sees "Menus" and opens /menus.
    const member = await memberWithGroup(master, groupId, 'grp01')
    cleanup(() => destroyUser(master, member._id))
    const s = await loginAs(browser, member)
    try {
      await expect.soft(sidebarItem(s.page, 'Menus')).toBeVisible()
      await s.page.goto('/menus')
      await expect.soft(s.page.getByTestId('menus-page')).toBeVisible()
    } finally {
      await s.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('GRP-01b duplicate name returns 409 GROUP_EXISTS on the Nome field', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 409, url: /\/user-group$/ })
    await page.goto('/groups/new')
    const form = page.getByTestId('create-group-form')
    await form.locator('#name').fill('E2E Operadores')
    await form
      .getByTestId('field-permission-checklist')
      .getByRole('checkbox', { name: 'Visualizar tabela', exact: true })
      .click()
    const res = waitApi(page, 'POST', /^\/user-group$/)
    await page.getByTestId('create-group-submit-btn').click()
    const r = await res
    expect(r.status()).toBe(409)
    expect
      .soft(typed<{ code?: string }>(await r.json()).code)
      .toBe('GROUP_EXISTS')
    await expect
      .soft(
        page
          .getByTestId('field-text-input')
          .first()
          .locator('[data-slot="field-error"]'),
        '409 sem mensagem no campo Nome',
      )
      .toBeVisible({ timeout: 5_000 })
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('GRP-01c whoever lacks the capability cannot grant it: readable 403 CANNOT_GRANT_UNHELD_PERMISSION', async ({
    browser,
    errors,
  }) => {
    const master = await api('master')
    const mgr = await createTempGroup(master, `E2E GB Gestores ${uniq('')}`, [
      'MANAGE_USER_GROUPS',
      'VIEW_TABLE',
    ])
    const u = await memberWithGroup(master, mgr._id, 'grp01c')
    const s = await loginAs(browser, u)
    const name = `E2E GB Escalada ${uniq('')}`
    try {
      await s.page.goto('/groups/new')
      const form = s.page.getByTestId('create-group-form')
      await expect(form).toBeVisible()
      await form.locator('#name').fill(name)
      await form
        .getByTestId('field-permission-checklist')
        .getByRole('checkbox', { name: 'Gerenciar configurações', exact: true })
        .click()
      const res = s.page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === '/user-group',
      )
      await s.page.getByTestId('create-group-submit-btn').click()
      const r = await res
      expect
        .soft(
          await statusAndCode(r),
          'concedeu capacidade que o usuario nao tem',
        )
        .toEqual({ status: 403, code: 'CANNOT_GRANT_UNHELD_PERMISSION' })
      await expect
        .soft(
          s.page
            .getByText(/permiss|capacidade|não pode/i)
            .locator('visible=true')
            .first(),
          '403 sem mensagem na tela (B-025)',
        )
        .toBeVisible({ timeout: 5_000 })
      // Without MASTER: the list has no selection nor actions menu (F-GRP-009).
      await s.page.goto('/groups')
      await expect
        .soft(s.page.getByRole('checkbox', { name: 'Selecionar todos' }))
        .toHaveCount(0)
      await expect
        .soft(s.page.getByRole('button', { name: 'Ações' }))
        .toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await s.close()
      const found = await ok<{ data: Array<{ _id: string; name: string }> }>(
        await master.get('/user-group/paginated', {
          params: { search: name, page: 1, perPage: 5 },
        }),
      )
      for (const g of found.data) await destroyGroup(master, g._id)
      await destroyUser(master, u._id)
      await destroyGroup(master, mgr._id)
      await master.dispose()
    }
  })

  // covers: F-GRP-006 F-GRP-008 F-GRP-011 F-GRP-012 F-GRP-014 F-GRP-015 F-GRP-016 F-GRP-021 F-GRP-022 F-GRP-023 F-GRP-024 F-GRP-025 F-GRP-026 F-GRP-027 F-GRP-028 F-GRP-029 F-GRP-043 F-GRP-044 F-GRP-047 F-GRP-048 F-GRP-049 F-GRP-050 F-GRP-051 F-GRP-052 F-GRP-053 F-GRP-054
  test('GRP-02 edit (group-update-form), trash, restore and delete permanently', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const g = await createTempGroup(master, `E2E GB Editar ${uniq('')}`, [
      'VIEW_TABLE',
    ])
    const newName = `${g.name} Novo`
    try {
      await page.goto('/groups')
      await page.getByRole('button', { name: /^Filtros/ }).click()
      await page.getByTestId('filter-input-search').fill(g.name)
      await page.getByTestId('filter-submit-btn').click()
      await expect(page).toHaveURL(/search=/)
      for (const h of ['order-name', 'order-description'])
        await expect
          .soft(page.getByTestId(`column-header-${h}`).first())
          .toBeVisible()
      const row = rowWith(page, g.name)
      await expect.soft(row.getByText('Sem descrição')).toBeVisible()

      await rowAction(page, row, 'Editar')
      await expect(page).toHaveURL(new RegExp(`/groups/${g._id}/edit$`))
      const form = page.getByTestId('group-update-form')
      await expect(form).toBeVisible()
      const slug = page.getByTestId('group-slug-input')
      await expect.soft(slug).toBeDisabled()
      await expect.soft(slug).toHaveValue(g.slug)
      const patches = countRequests(
        page,
        'PATCH',
        new RegExp(`/user-group/${g._id}$`),
      )
      await form.locator('#name').fill('')
      await form.locator('#description').click()
      await expect.soft(form.getByText('Informe o nome')).toBeVisible()
      // (a) empty SUBMITTED.
      await page.getByTestId('group-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Informe o nome'),
          'submit com nome vazio sem a mensagem',
        )
        .toBeVisible()
      await form.locator('#name').fill(newName)
      // (b) invalid SUBMITTED: description over 255.
      await form.locator('#description').fill('x'.repeat(256))
      await page.getByTestId('group-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Informe no máximo 255 caracteres'),
          'submit com descricao longa sem a mensagem',
        )
        .toBeVisible()
      // The message is the anchor: validation failed, so no PATCH left.
      expect.soft(patches(), 'form vazio/invalido fez PATCH').toBe(0)
      await form.locator('#description').fill('Descricao editada')
      await form
        .getByTestId('field-permission-checklist')
        .getByRole('checkbox', { name: 'Criar registro', exact: true })
        .click()
      // The group itself does not show among the included ones (excludeId).
      const enc = form
        .getByTestId('field-group-multi-select')
        .getByRole('combobox')
      await enc.click()
      await enc.fill(newName.slice(0, 18))
      await expect
        .soft(page.getByRole('option', { name: new RegExp(g.name) }))
        .toHaveCount(0)
      await page.keyboard.press('Escape')
      const patch = waitApi(page, 'PATCH', new RegExp(`/user-group/${g._id}$`))
      await page.getByTestId('group-update-submit-btn').click()
      const pr = await patch
      expect(pr.status()).toBeLessThan(300)
      expect
        .soft(
          typed<{ permissions: Array<string> }>(pr.request().postDataJSON())
            .permissions,
        )
        .toHaveLength(2)
      expect
        .soft(pr.request().postDataJSON())
        .toMatchObject({ name: newName, description: 'Descricao editada' })
      await expectToast(page, 'success', 'Grupo atualizado')
      const view = page.getByTestId('group-detail-view')
      await expect.soft(view.getByText(newName)).toBeVisible()
      await expect.soft(view.getByText('Criar registro')).toBeVisible()
      await page.getByTestId('group-edit-btn').click()
      await expect.soft(form.locator('#name')).toHaveValue(newName)
      await form.locator('#name').fill('Nao salvar')
      await page.getByTestId('group-update-cancel-btn').click()
      await expect.soft(view.getByText(newName)).toBeVisible()
      await page.reload()
      await expect
        .soft(
          page.getByTestId('group-detail-view').getByText('Descricao editada'),
          'F5 reabre o formulario: salvar/cancelar nao voltou para a URL do detalhe',
        )
        .toBeVisible()
      await page.getByRole('button', { name: 'Voltar' }).last().click()
      await expect.soft(page).toHaveURL(/\/groups\?/)

      // Trash from the row.
      await gotoGroupsSearch(page, newName)
      await rowAction(page, rowWith(page, newName), 'Visualizar')
      await expect.soft(page).toHaveURL(new RegExp(`/groups/${g._id}$`))
      await gotoGroupsSearch(page, newName)
      const t = await exerciseAlertDialog(
        page,
        () => rowAction(page, rowWith(page, newName), 'Enviar para lixeira'),
        `Enviar o grupo ${newName} para a lixeira?`,
        { leaveOpen: true },
      )
      await expect
        .soft(
          t.getByText(
            'Ao confirmar essa ação, o grupo será enviado para a lixeira.',
          ),
        )
        .toBeVisible()
      const tr = waitApi(
        page,
        'PATCH',
        new RegExp(`/user-group/${g._id}/archive$`),
      )
      await t.getByRole('button', { name: 'Enviar para lixeira' }).click()
      expect.soft((await tr).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Grupo enviado para lixeira.')
      await expect.soft(rowWith(page, newName)).toHaveCount(0)

      await page
        .getByRole('button', { name: /^(Ver|Sair da) lixeira$/ })
        .click()
      await expect(page).toHaveURL(/trashed=true/)
      await expect.soft(page.getByTestId('create-group-btn')).toHaveCount(0)
      const r = await exerciseAlertDialog(
        page,
        () => rowAction(page, rowWith(page, newName), 'Restaurar'),
        `Restaurar o grupo ${newName} da lixeira?`,
        { leaveOpen: true },
      )
      const rs = waitApi(
        page,
        'PATCH',
        new RegExp(`/user-group/${g._id}/unarchive$`),
      )
      await r.getByRole('button', { name: 'Restaurar' }).click()
      expect.soft((await rs).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Grupo restaurado.')

      await ok(await master.patch(`/user-group/${g._id}/archive`))
      await page.reload()
      const d = await exerciseAlertDialog(
        page,
        () =>
          rowAction(page, rowWith(page, newName), 'Excluir permanentemente'),
        /Excluir o grupo .* permanentemente/,
        { leaveOpen: true },
      )
      await expect
        .soft(d.getByTestId('permanent-delete-confirm'))
        .toBeDisabled()
      await solveCaptcha(d)
      const dr = waitApi(page, 'DELETE', new RegExp(`/user-group/${g._id}$`))
      await d.getByTestId('permanent-delete-confirm').click()
      expect.soft((await dr).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Grupo excluído permanentemente.')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyGroup(master, g._id)
      await master.dispose()
    }
  })

  // covers: F-GRP-045 F-GRP-046
  test('GRP-02 detail in the trash (restore/delete)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    const master = await api('master')
    const g1 = await createTempGroup(master, `E2E GB Det ${uniq('')}`)
    try {
      await ok(await master.patch(`/user-group/${g1._id}/archive`))
      await page.goto(`/groups/${g1._id}/edit`)
      await expect.soft(page).toHaveURL(new RegExp(`/groups/${g1._id}$`))
      await expect
        .soft(
          page.getByTestId('group-update-form'),
          '/edit abriu edicao de grupo na lixeira',
        )
        .toHaveCount(0)
      const a = await exerciseAlertDialog(
        page,
        () => page.getByTestId('group-restore-btn').click(),
        `Restaurar o grupo ${g1.name} da lixeira?`,
        { leaveOpen: true },
      )
      await a.getByTestId('restore-group-confirm-btn').click()
      await expectToast(page, 'success', 'Grupo restaurado.')
      await expect.soft(page.getByTestId('group-edit-btn')).toBeVisible()

      await ok(await master.patch(`/user-group/${g1._id}/archive`))
      await page.reload()
      const d = await exerciseAlertDialog(
        page,
        () => page.getByTestId('group-delete-btn').click(),
        /Excluir o grupo .* permanentemente/,
        { leaveOpen: true },
      )
      await expect
        .soft(
          d.locator('#permanent-delete-captcha'),
          'exclusao pelo detalhe sem captcha (B-027)',
        )
        .toBeVisible({ timeout: 2_000 })
      // B-027 fixed: the detail asks for the captcha like the row does; without an answer the button stays disabled.
      await solveCaptcha(d)
      await d.getByTestId('delete-group-confirm-btn').click()
      await expectToast(page, 'success', 'Grupo excluído permanentemente.')
      await expect.soft(page).toHaveURL(/\/groups\?/)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyGroup(master, g1._id)
      await master.dispose()
    }
  })

  // covers: F-GRP-019 F-GRP-020
  test('GRP-02 empty the groups trash', async ({ page, errors, cleanup }) => {
    const master = await api('master')
    cleanup(() => master.dispose())
    const g2 = await createTempGroup(master, `E2E GB Esv ${uniq('')}`)
    cleanup(() => destroyGroup(master, g2._id))
    await ok(await master.patch(`/user-group/${g2._id}/archive`))
    await page.goto('/groups?trashed=true&perPage=50')
    const btn = page.getByTestId('empty-trash-groups-btn')
    await expect(btn).toBeVisible()
    const trashed = await ok<{ data: Array<{ name: string }> }>(
      await master.get('/user-group/paginated', {
        params: { trashed: 'true', page: 1, perPage: 100 },
      }),
    )
    const e = await exerciseAlertDialog(
      page,
      () => btn.click(),
      'Esvaziar lixeira de grupos',
      { leaveOpen: true },
    )
    // Emptying permanently deletes everything in the trash: only with suite groups.
    test.skip(
      !trashed.data.every((x) => x.name.startsWith('E2E GB')),
      'lixeira de grupos com grupo alheio: esvaziar nao confirmado',
    )
    await solveCaptcha(e)
    const er = waitApi(page, 'DELETE', /\/user-group\/purge$/)
    await e.getByTestId('permanent-delete-confirm').click()
    expect.soft((await er).status()).toBeLessThan(300)
    await expectToast(page, 'success', /grupos? excluídos? permanentemente\./)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-GRP-010 F-GRP-030 F-GRP-031 F-GRP-032 F-GRP-033 F-GRP-017 F-GRP-003 F-GRP-004 F-GRP-013
  test('GRP-02 bulk, CSV export and system group protection', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const prefix = `E2E GB Lote ${uniq('')}`
    const gs = [
      await createTempGroup(master, `${prefix} A`),
      await createTempGroup(master, `${prefix} B`),
    ]
    try {
      // No perPage in the URL -> installation perPage (F-GRP-003); "Slug" skeleton (F-GRP-004).
      await page.goto('/tables')
      await page.route(
        (u) => u.pathname === '/user-group/paginated',
        async (r) => {
          await new Promise((done) => setTimeout(done, 1_500))
          await r.fallback()
        },
      )
      await sidebarItem(page, 'Grupos').first().click()
      await expect
        .soft(
          page.getByRole('columnheader', { name: 'Slug' }),
          'skeleton de grupos mostra coluna "Slug" que nao existe (B-036)',
        )
        .toHaveCount(0)
      await page.unrouteAll({ behavior: 'wait' })
      await expect.soft(page).toHaveURL(/perPage=10/)
      // order-created-at accepted without a column (F-GRP-013).
      await page.goto('/groups?perPage=10&order-created-at=desc')
      await expect.soft(page.getByTestId('data-table')).toBeVisible()
      await expect
        .soft(page.getByTestId('column-header-order-created-at'))
        .toHaveCount(0)

      // System groups: no checkbox and no "Enviar para lixeira"; MASTER label.
      await gotoGroupsSearch(page, 'Master')
      const mrow = rowWith(page, 'Master (Super Administrador)')
      await expect(mrow).toBeVisible()
      await expect.soft(mrow.getByRole('checkbox')).toHaveCount(0)
      await mrow.getByRole('button', { name: 'Ações' }).click()
      await expect
        .soft(page.getByRole('menuitem', { name: 'Enviar para lixeira' }))
        .toHaveCount(0)
      // System groups show as editable (B-030): recorded only.
      await expect
        .soft(
          page.getByRole('menuitem', { name: 'Editar' }),
          'grupo de sistema oferece Editar',
        )
        .toHaveCount(0)
      await page.getByRole('menuitem', { name: 'Visualizar' }).click()
      await expect
        .soft(
          page
            .getByTestId('group-detail-view')
            .getByText('Master (Super Administrador)'),
          'rotulo do MASTER diverge (Dono no detalhe)',
        )
        .toBeVisible()
      await expect
        .soft(
          page.getByTestId('group-edit-btn'),
          'grupo de sistema com Editar no detalhe (B-030)',
        )
        .toHaveCount(0)

      // "Selecionar todos" with only system groups on the page selects nothing (does not press trash here).
      await gotoGroupsSearch(page, 'Registrado')
      const all = page.getByRole('checkbox', { name: 'Selecionar todos' })
      await all.click()
      await expect
        .soft(
          page.getByText(/itens? selecionados?/),
          '"Selecionar todos" incluiu grupo de sistema',
        )
        .toHaveCount(0)

      // Bulk with the 2 disposable ones.
      await gotoGroupsSearch(page, prefix)
      await all.click()
      await expect(page.getByText('2 itens selecionados')).toBeVisible()
      const bar = page.locator('[data-slot="bulk-action-bar"]')
      const bt = await exerciseAlertDialog(
        page,
        () => bar.getByRole('button', { name: 'Enviar para lixeira' }).click(),
        'Enviar grupos para a lixeira',
        { leaveOpen: true },
      )
      const btr = waitApi(page, 'PATCH', /\/user-group\/bulk-archive$/)
      await bt.getByRole('button', { name: 'Enviar para lixeira' }).click()
      expect
        .soft((await btr).request().postDataJSON())
        .toEqual({ ids: expect.arrayContaining(gs.map((x) => x._id)) })
      await expectToast(page, 'success', '2 grupos enviados para lixeira.')

      await gotoGroupsSearch(page, prefix, '&trashed=true&perPage=50')
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      const br = await exerciseAlertDialog(
        page,
        () => bar.getByRole('button', { name: 'Restaurar' }).click(),
        'Restaurar grupos da lixeira',
        { leaveOpen: true },
      )
      await br.getByRole('button', { name: 'Restaurar' }).click()
      await expectToast(page, 'success', '2 grupos restaurados.')

      for (const g of gs)
        await ok(await master.patch(`/user-group/${g._id}/archive`))
      await page.reload()
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      const bd = await exerciseAlertDialog(
        page,
        () =>
          bar.getByRole('button', { name: 'Excluir permanentemente' }).click(),
        'Excluir grupos permanentemente',
        { leaveOpen: true },
      )
      await solveCaptcha(bd)
      const bdr = waitApi(page, 'DELETE', /\/user-group\/bulk-delete$/)
      await bd.getByTestId('permanent-delete-confirm').click()
      expect.soft((await bdr).status()).toBeLessThan(300)
      await expectToast(page, 'success', '2 grupos excluídos permanentemente.')

      // CSV export.
      await page.goto('/groups?perPage=10&search=E2E')
      const req = page.waitForRequest((r) =>
        r.url().includes('/user-group/exports/csv'),
      )
      const f = await catchDownload(page, () =>
        page.getByTestId('export-groups-csv-btn').click(),
      )
      expect
        .soft(new URL((await req).url()).searchParams.get('search'))
        .toBe('E2E')
      expect.soft(f.name).toMatch(/\.csv$/)
      expect.soft(f.text).toContain('E2E Operadores')

      // List pagination (F-GRP-015).
      await page.goto('/groups?perPage=10')
      await page.getByTestId('pagination-per-page-select').click()
      await page.getByRole('option', { name: '20' }).click()
      await expect.soft(page).toHaveURL(/perPage=20/)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const g of gs) await destroyGroup(master, g._id)
      await master.dispose()
    }
  })

  test('GRP-02a without MANAGE_USER_GROUPS: menu disappears and /groups redirects', async ({
    browser,
    errors,
  }) => {
    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/tables')
      await expect(reg.page.getByTestId('app-sidebar')).toBeVisible()
      await expect.soft(sidebarItem(reg.page, 'Grupos')).toHaveCount(0)
      for (const path of [
        '/groups',
        '/groups/new',
        `/groups/${seed().groups.CUSTOM}`,
      ]) {
        await reg.page.goto(path)
        await reg.page.waitForURL(/\/tables/)
        expect.soft(new URL(reg.page.url()).pathname, path).toBe('/tables')
      }
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await reg.context.close()
    }
  })
})
