import { statePath } from './support/actors'
import {
  createTempMenu,
  createTempUser,
  destroyMenu,
  destroyUser,
} from './support/admin'
import { master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, choose, toast, waitApi } from './support/base-ui'
import { alnum, uniq } from './support/env'
import { typed } from './support/narrow'
import { allowEditorNoise, drop } from './support/rich-editor'
import { scratch } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * CMP-15..21 — generic form fields (`components/common/dynamic-table/base/**`,
 * `rich/field-editor.tsx`) and domain selectors (`components/common/selectors/**`), in the
 * forms that use them: user, group, menu, table settings, settings and
 * workspace members. Nothing is saved on a seeded entity: the forms are opened, exercised and
 * canceled, or saved over disposable ones. Map: 10.19 and 11 (`base/`).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-DYN-001 F-DYN-002 F-DYN-004 F-DYN-005 F-DYN-011 F-DYN-012 F-CMP-044 F-CMP-043
test('CMP-15 "Criar novo usuário" fields: duplicated FieldText, FieldEmail without asterisk, password with show/hide, GroupCombobox and GroupMultiSelect', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  const api = await master()
  const email = `${uniq('dynf')}@e2e-f.local`.toLowerCase()
  try {
    await page.goto('/users/new')
    await waitHydrated(page)
    const form = page.getByTestId('create-user-form')
    await expect(form).toBeVisible({ timeout: 30_000 })
    // FieldText: test-id on the wrapper and on the input.
    expect
      .soft(
        await form.locator('[data-testid="field-text-input"]').count(),
        'field-text-input duplicado (wrapper + input)',
      )
      .toBeGreaterThanOrEqual(2)
    const nameValue = form
      .locator('input[data-testid="field-text-input"]')
      .first()
    await expect.soft(nameValue).toHaveAttribute('type', 'text')
    await expect.soft(nameValue).toHaveAttribute('aria-required', 'true')
    await expect
      .soft(form.getByText('Nome').locator('..').getByText('*'))
      .toBeVisible()
    // Empty submit: messages on the fields (aria-invalid + aria-describedby).
    await page.getByRole('button', { name: 'Criar' }).click()
    await expect.soft(nameValue).toHaveAttribute('aria-invalid', 'true')
    expect
      .soft((await nameValue.getAttribute('aria-describedby')) ?? '')
      .toMatch(/-error$/)
    // FieldEmail.
    const mail = form.locator('input[data-testid="field-email-input"]')
    await expect.soft(mail).toHaveAttribute('type', 'email')
    await mail.fill('nao-e-email')
    await mail.blur()
    await expect.soft(form.getByText('Digite um email válido')).toBeVisible()
    // FieldPassword + toggle.
    const pass = form.locator('input[data-testid="field-password-input"]')
    await expect.soft(pass).toHaveAttribute('type', 'password')
    const eye = form.getByTestId('field-password-toggle-btn')
    await expect
      .soft(eye)
      .toHaveAttribute('aria-label', 'Mostrar/ocultar senha')
    await pass.fill('fraca')
    await eye.click()
    await expect.soft(pass).toHaveAttribute('type', 'text')
    await eye.click()
    await expect.soft(pass).toHaveAttribute('type', 'password')
    await pass.blur()
    await expect
      .soft(
        form.getByText(/A senha deve (ter no mínimo|conter ao menos)/).first(),
      )
      .toBeVisible()
    // GroupCombobox: placeholder, empty, pick, clear.
    const grp = form.getByTestId('field-group-combobox')
    const gInput = grp.getByRole('combobox').first()
    await expect
      .soft(gInput)
      .toHaveAttribute('placeholder', 'Selecione um grupo…')
    await gInput.click()
    await gInput.fill('zzqq-nada')
    await expect
      .soft(page.getByText('Nenhum grupo encontrado. Tente outro termo.'))
      .toBeVisible()
    await gInput.fill('')
    await page
      .getByRole('option', { name: /Registrado|Registered/ })
      .first()
      .click()
    await expect
      .soft(gInput)
      .toHaveAttribute('placeholder', /Registrado|Registered/)
    // GroupMultiSelect (additional groups).
    const multi = form.getByTestId('field-group-multi-select')
    await multi.getByRole('combobox').first().click()
    await page.getByRole('option').first().click()
    await page.keyboard.press('Escape')
    await expect
      .soft(multi.locator('[data-slot="combobox-chip"]'))
      .toHaveCount(1)
    // Valid: creates and returns to the list.
    await nameValue.fill('E2E F Campos')
    await mail.fill(email)
    await pass.fill('Senha@Forte123')
    const post = waitApi(page, 'POST', /\/users$/)
    await page.getByRole('button', { name: 'Criar' }).click()
    expect.soft((await post).status()).toBeLessThan(300)
    await expect.soft(page).toHaveURL(/\/users(\?|$)/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    const res = await api.get('/users/paginated', {
      params: { search: email, page: 1, perPage: 5 },
    })
    const body = typed<{ data: Array<{ _id: string; email: string }> }>(
      await res.json().catch(() => ({ data: [] })),
    )
    for (const u of body.data.filter((x) => x.email === email))
      await destroyUser(api, u._id)
  }
})

// covers: F-DYN-008
test('CMP-15a status FieldSwitch on user edit: SwitchCard on = active', async ({
  page,
  errors,
}) => {
  const api = await master()
  const u = await createTempUser(api, 'swf')
  try {
    await page.goto(`/users/${u._id}/edit`)
    await waitHydrated(page)
    const sw = page.getByRole('switch', { name: 'Status do usuário' })
    await expect(sw).toBeVisible({ timeout: 30_000 })
    await expect.soft(sw).toHaveAttribute('data-testid', 'field-switch')
    // SwitchCard: without the 'Inativo/Ativo' text beside it; the state is the switch's.
    await expect.soft(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect.soft(sw).toHaveAttribute('aria-checked', 'false')
    const put = waitApi(page, 'PATCH', new RegExp(`/users/${u._id}$`))
    await page.getByRole('button', { name: /Salvar/ }).click()
    expect
      .soft((await put).request().postDataJSON())
      .toMatchObject({ status: 'INACTIVE' })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await destroyUser(api, u._id)
  }
})

// covers: F-DYN-006 F-DYN-012 F-DYN-015 F-CMP-047 F-CMP-043
test('CMP-16 "Criar grupo": FieldTextarea, permissions checklist per area (label/description, Todas, N of M) and GroupMultiSelect with +N', async ({
  page,
  errors,
}) => {
  await page.goto('/groups/new')
  await waitHydrated(page)
  const form = page.locator('form').first()
  await expect(form).toBeVisible({ timeout: 30_000 })
  const ta = form.locator('textarea[data-testid="field-textarea"]')
  await expect.soft(ta).toHaveAttribute('rows', '3')
  await expect.soft(ta).toHaveAttribute('placeholder', 'Descrição do grupo')
  await ta.fill('descricao do grupo e2e')
  const perms = form.getByTestId('field-permission-checklist')
  const boxes = perms.getByRole('checkbox')
  await expect(boxes.first()).toBeVisible()
  expect
    .soft(await boxes.count(), 'lista de permissoes (GET /permissions)')
    .toBeGreaterThanOrEqual(5)
  await expect
    .soft(perms.getByText('Permite visualizar uma tabela existente.'))
    .toBeVisible()
  await perms
    .getByRole('checkbox', { name: 'Visualizar tabela', exact: true })
    .click()
  await perms
    .getByRole('checkbox', { name: 'Criar tabela', exact: true })
    .click()
  await expect
    .soft(perms.getByTestId('permission-checklist-count'))
    .toContainText('2 de')
  await expect
    .soft(perms.getByTestId('permission-area-tabelas-all'))
    .toHaveAttribute('data-indeterminate', '')
  const eng = form.getByTestId('field-group-multi-select')
  const eInput = eng.getByRole('combobox').first()
  await expect
    .soft(eInput)
    .toHaveAttribute('placeholder', 'Selecione grupos que este engloba…')
  await eInput.click()
  await eInput.fill('zzqq')
  await expect
    .soft(page.getByText('Nenhum grupo encontrado. Tente outro termo.'))
    .toBeVisible()
  await page.keyboard.press('Escape')
  // Submit without a name: validation, no request.
  let posts = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && /:3000\/user-group$/.test(r.url())) posts += 1
  })
  await page
    .getByRole('button', { name: /Criar|Salvar/ })
    .last()
    .click()
  await expect
    .soft(form.getByText(/Informe o nome|Informe/).first())
    .toBeVisible()
  expect.soft(posts).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DYN-003 F-DYN-007 F-DYN-019 F-DYN-048 F-DYN-049 F-DYN-053 F-DYN-054 F-CMP-046 F-RTE-011 F-RTE-002
test('CMP-17 "Criar novo menu": FieldUrl, FieldBooleanSwitch, TableComboboxField (and without tables), MenuCombobox without cycle, FieldEditor with counter', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  const api = await master()
  const tag = uniq('')
  const pai = await createTempMenu(api, {
    name: `E2E F ${tag} Pai`,
    type: 'SEPARATOR',
    html: null,
  })
  const filho = await createTempMenu(api, {
    name: `E2E F ${tag} Filho`,
    parent: pai._id,
  })
  try {
    await page.goto('/menus/new')
    await waitHydrated(page)
    const form = page.getByTestId('create-menu-form')
    await expect(form).toBeVisible({ timeout: 30_000 })
    const pickType = async (t: string): Promise<void> => {
      await form
        .getByTestId('field-menu-type-select')
        .locator('button, input')
        .first()
        .click()
      await page.getByRole('option', { name: t, exact: true }).click()
    }
    // Page: lazy FieldEditor with toolbar and counter.
    await pickType('Página')
    const fe = form.getByTestId('field-editor')
    await expect(fe).toBeVisible()
    await expect.soft(fe.getByText('Conteúdo da Página')).toBeVisible()
    const pm = fe.locator('.ProseMirror[contenteditable="true"]')
    await expect(pm).toBeVisible({ timeout: 30_000 })
    await pm.click()
    await page.keyboard.type('doze letras')
    await expect
      .soft(fe.locator('[data-slot="editor-char-count"]'))
      .toHaveText('11 caracteres')
    await expect.soft(fe.getByTestId('rich-editor-toolbar')).toBeVisible()
    // MenuCombobox: placeholder, trail, indent; "Página inicial" = FieldBooleanSwitch (SwitchCard).
    const parentInput = form
      .getByTestId('field-menu-combobox')
      .locator('input')
      .first()
    await parentInput.click()
    await parentInput.fill(tag)
    await expect
      .soft(page.getByRole('option', { name: new RegExp(`${tag} Filho`) }))
      .toContainText(`${pai.name} > ${filho.name}`.replace(/ > .*/, ''))
    await parentInput.fill('zzqq-sem-menu')
    await expect
      .soft(page.getByText('Nenhum menu encontrado. Tente outro termo.'))
      .toBeVisible()
    await page.keyboard.press('Escape')
    const initial = form.getByRole('switch', { name: 'Página inicial' })
    await expect
      .soft(initial)
      .toHaveAttribute('data-testid', 'field-boolean-switch')
    await expect.soft(initial).toHaveAttribute('aria-checked', 'false')
    await initial.click()
    await expect.soft(initial).toHaveAttribute('aria-checked', 'true')
    await initial.click()
    // Table: TableComboboxField (TableCombobox: name + slug, empty, load more).
    await pickType('Tabela')
    const tcf = form.getByTestId('table-combobox-field')
    await expect(tcf).toBeVisible()
    const tInput = tcf.getByRole('combobox').first()
    await expect
      .soft(tInput)
      .toHaveAttribute('placeholder', 'Selecione uma tabela…')
    await tInput.click()
    await expect
      .soft(page.getByRole('option').first())
      .toBeVisible({ timeout: 15_000 })
    // "Carregar mais" is CMP-17a, below.
    await tInput.fill('zzqq-nenhuma')
    await expect
      .soft(page.getByText('Nenhuma tabela encontrada. Tente outro termo.'))
      .toBeVisible()
    await tInput.fill('E2E Alvo')
    await expect
      .soft(page.getByRole('option', { name: /E2E Alvo/ }).first())
      .toContainText('e2e-alvo')
    await page.keyboard.press('Escape')
    // External: FieldUrl.
    await pickType('Link Externo')
    const url = form.locator('input[data-testid="field-url-input"]')
    await expect.soft(url).toHaveAttribute('type', 'url')
    await expect.soft(url).toHaveAttribute('placeholder', 'https://exemplo.com')
    await form.locator('#name').fill(`E2E F ${tag} Ext`)
    await page.getByRole('button', { name: 'Criar' }).click()
    await expect
      .soft(form.getByText('Informe a URL do link externo'))
      .toBeVisible()
    // No tables configured: amber warning in place of the combobox.
    await page.route(/:3000\/tables\/paginated\?.*perPage=1(&|$)/, (r) =>
      r.fulfill({
        json: {
          data: [],
          meta: { total: 0, perPage: 1, page: 1, lastPage: 1, firstPage: 1 },
        },
      }),
    )
    await page.reload()
    await waitHydrated(page)
    await page
      .getByTestId('create-menu-form')
      .getByTestId('field-menu-type-select')
      .locator('button, input')
      .first()
      .click()
    await page.getByRole('option', { name: 'Tabela', exact: true }).click()
    await expect
      .soft(
        page.getByText(
          'Ainda não há tabelas configuradas. Configure uma tabela primeiro.',
        ),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // Editing the parent: MenuCombobox excludes the menu itself and its descendants.
    await page.goto(`/menus/${pai._id}/edit`)
    await waitHydrated(page)
    const eInput = page
      .getByTestId('field-menu-combobox')
      .locator('input')
      .first()
    await expect(eInput).toBeVisible({ timeout: 30_000 })
    await eInput.click()
    await eInput.fill(tag)
    await expect
      .soft(
        page.getByRole('option', { name: new RegExp(`${tag} Filho`) }),
        'descendente fora da lista (evita ciclo)',
      )
      .toHaveCount(0)
    await expect
      .soft(
        page.getByRole('option', { name: new RegExp(`${tag} Pai`) }),
        'o proprio menu fora da lista',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await destroyMenu(api, filho._id)
    await destroyMenu(api, pai._id)
  }
})

// covers: F-DYN-009 F-DYN-010 F-DYN-013 F-DYN-014 F-DYN-016 F-DYN-017 F-DYN-050 F-DYN-051 F-DYN-052 F-CMP-040 F-CMP-048
test('CMP-17a TableComboboxField: "Carregar mais" fetches page 2', async ({
  page,
  errors,
}) => {
  await page.goto('/menus/new')
  await waitHydrated(page)
  const form = page.getByTestId('create-menu-form')
  await expect(form).toBeVisible({ timeout: 30_000 })
  await form
    .getByTestId('field-menu-type-select')
    .locator('button, input')
    .first()
    .click()
  await page.getByRole('option', { name: 'Tabela', exact: true }).click()
  const tInput = form
    .getByTestId('table-combobox-field')
    .getByRole('combobox')
    .first()
  await tInput.click()
  await expect
    .soft(page.getByRole('option').first())
    .toBeVisible({ timeout: 15_000 })
  const more = page.getByRole('button', { name: 'Carregar mais' })
  test.skip(
    !(await more.isVisible().catch(() => false)),
    'todas as tabelas cabem na primeira pagina: nao ha "Carregar mais"',
  )
  const n = await page.getByRole('option').count()
  const next = waitApi(page, 'GET', /\/tables\/paginated$/)
  await more.click()
  expect.soft(new URL((await next).url()).searchParams.get('page')).toBe('2')
  await expect.poll(() => page.getByRole('option').count()).toBeGreaterThan(n)
  expect.soft(errors.unexpected()).toEqual([])
})

test('CMP-18 table settings: logo (FieldFileUpload/preview), permissions (binding), single owner, guests with role, style, layout, sorting', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await scratch(api, 'Config', [
    { name: 'Titulo', type: 'TEXT_SHORT' },
  ])
  try {
    await page.goto(`/tables/${t.slug}/detail`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByTestId('table-edit-btn').click()
    const form = page.getByTestId('table-update-form')
    await expect(form).toBeVisible()
    // Logo: FieldFileUpload (test-id on the Field; the one passed to the upload does not render).
    const logo = form.getByTestId('field-file-upload')
    await expect.soft(logo).toBeVisible()
    await expect.soft(logo.getByText(/Tamanho máximo: \d+MB/)).toBeVisible()
    // Permissions: PermissionBindingSelect with Publico/Ninguem/groups.
    const bind = form.getByTestId('field-permission-binding').first()
    await expect(bind).toBeVisible()
    await bind.getByRole('combobox').first().click()
    await expect
      .soft(page.getByRole('option', { name: /Todos \(Público\)/ }))
      .toContainText(
        'Qualquer pessoa, mesmo sem login, pode realizar esta ação.',
      )
    await expect
      .soft(page.getByRole('option', { name: /^Ninguém/ }))
      .toContainText('Ninguém pode realizar esta ação (bloqueado).')
    await expect
      .soft(
        page
          .getByRole('option')
          .filter({ hasText: 'regra de interseção' })
          .first(),
      )
      .toBeVisible()
    await page.getByRole('option', { name: /^Ninguém/ }).click()
    await expect
      .soft(bind.getByRole('combobox').first())
      .toHaveAttribute('placeholder', /Ninguém/)
    // Owner: UserMultiSelect as a single selection.
    const owner = form.getByTestId('field-owner-select')
    await expect
      .soft(
        owner.getByText(
          'O dono tem acesso total à tabela e não pode ser removido.',
        ),
      )
      .toBeVisible()
    await expect.soft(owner).toContainText('Master E2E')
    // Guests: placeholder, a new one comes in as Visualizador, roles.
    const mem = form.getByTestId('field-table-members')
    await expect
      .soft(
        mem.getByText(
          'Convidados têm acesso à tabela conforme o perfil escolhido.',
        ),
      )
      .toBeVisible()
    const mInput = mem.getByPlaceholder('Adicione convidados…')
    await mInput.click()
    // The guests selector reads /users/lookup (VIEW-FORUM-01a).
    const users = waitApi(page, 'GET', /\/users\/lookup$/)
    await mInput.fill('Registered')
    const q = new URL((await users).url()).searchParams
    expect.soft(q.get('perPage')).toBe('10')
    await page
      .getByRole('option', { name: /Registered E2E/ })
      .first()
      .click()
    await page.keyboard.press('Escape')
    const prof = mem.getByRole('combobox').last()
    await expect.soft(prof).toContainText('Visualizador')
    await prof.click()
    for (const p of ['Administrador', 'Editor', 'Colaborador', 'Visualizador'])
      await expect.soft(page.getByRole('option', { name: p })).toBeVisible()
    await expect.soft(page.getByRole('option', { name: 'Dono' })).toHaveCount(0)
    await page.getByRole('option', { name: 'Editor' }).click()
    // Style: the ones the table fields allow.
    await choose(
      page,
      form
        .getByTestId('table-style-select-field')
        .getByRole('combobox')
        .first(),
      'Galeria',
    )
    await expect
      .soft(
        form.getByTestId('table-layout-field-select').first(),
        'Galeria mostra campos do layout',
      )
      .toBeVisible()
    await form
      .getByTestId('table-layout-field-select')
      .first()
      .getByRole('combobox')
      .first()
      .click()
    await expect
      .soft(page.getByRole('option', { name: /Automático/ }))
      .toBeVisible()
    await page.keyboard.press('Escape')
    const order = form.getByTestId('table-order-select-field')
    await order.getByRole('combobox').first().click()
    await expect.soft(page.getByRole('option').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await form
      .getByTestId('table-style-select-field')
      .getByRole('combobox')
      .first()
      .click()
    // The form passes `allowedStyles` (getAllowedTableStyles, lib/table-style.ts): only with a Title does the
    // table accept List and Gallery; Document needs category + long text, Gantt/Kanban the template.
    for (const s of ['Lista', 'Galeria'])
      await expect
        .soft(page.getByRole('option', { name: s, exact: true }))
        .toBeVisible()
    for (const s of ['Documento', 'Gantt', 'Kanban'])
      await expect
        .soft(page.getByRole('option', { name: s, exact: true }))
        .toHaveCount(0)
    await page.keyboard.press('Escape')
    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('table-update-submit-btn').click()
    const body = typed<{
      members: Array<{ user: string; profile: string }>
      style: string
    }>((await put).request().postDataJSON())
    expect.soft(body.style).toBe('GALLERY')
    expect.soft(body.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          user: seed().users.registered,
          profile: 'EDITOR',
        }),
      ]),
    )
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-DYN-018 F-DYN-056 F-DYN-054 F-CMP-042
test('CMP-19 FieldTableMultiSelect (clone templates) and UserMultiSelect with installationScope in workspace members', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  await page.goto('/settings')
  await waitHydrated(page)
  // /settings opens in read mode (cards with values only); the form comes from the card's "Editar".
  await page.getByTestId('settings-clone-template-edit-btn').click()
  const tms = page.getByTestId('field-table-multi-select')
  await expect(tms.first()).toBeVisible({ timeout: 30_000 })
  const tmInput = tms.first().getByRole('combobox').first()
  // The clone card passes its own placeholder (F-SET-054).
  await expect
    .soft(tmInput)
    .toHaveAttribute('placeholder', /^Selecione as tabelas…$|^$/)
  await tmInput.click().catch(() => null)
  await expect
    .soft(
      page
        .getByRole('option')
        .first()
        .or(page.getByText('Nenhuma tabela encontrada. Tente outro termo.')),
    )
    .toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Escape')
  // Workspace members: search for installation users with an empty X-Workspace.
  await page.goto('/workspaces')
  await waitHydrated(page)
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^Ambiente E2E/ }) })
    .first()
  // Members lives in the row "..." menu.
  await row.getByRole('button', { name: 'Mais ações de Ambiente E2E' }).click()
  await page.getByRole('menuitem', { name: 'Membros' }).click()
  const sh = page.getByRole('dialog', { name: 'Membros de Ambiente E2E' })
  await expect(sh).toBeVisible()
  const input = sh.getByPlaceholder('Selecione usuários da instalação…')
  const req = page.waitForRequest(
    (r) => /\/users\/paginated/.test(r.url()) && r.method() === 'GET',
  )
  await input.click()
  await input.fill('outsider')
  const r = await req
  expect
    .soft(
      r.headers()['x-workspace'] ?? '(ausente)',
      'installationScope manda X-Workspace vazio',
    )
    .toBe('')
  await expect
    .soft(page.getByRole('option', { name: /outsider@e2e\.local/ }))
    .toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-DYN-021 F-DYN-022 F-DYN-023 F-DYN-024 F-DYN-025
test('CMP-20 new record autosave indicator: Novo registro, Salvando…, Rascunho, Salvo agora mesmo, Falha ao salvar', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  // The auto-save of an already created record goes with `?_id=`: the matchers accept the query.
  errors.allow({ kind: 'http', status: 500, url: /\/rows\/auto-save(\?|$)/ })
  errors.allow({ kind: 'toast-error' })
  const api = await master()
  const t = await scratch(api, 'Autosave', [
    { name: 'Obrigatorio', type: 'TEXT_SHORT', required: true },
    { name: 'Livre', type: 'TEXT_SHORT' },
  ])
  try {
    await page.goto(`/tables/${t.slug}/row/new`)
    await waitHydrated(page)
    await expect(page.getByTestId('auto-save-row-form')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByText('Novo registro', { exact: true }).first())
      .toBeVisible()
    const fields = page.getByTestId('create-row-fields')
    await expect(fields).toBeVisible({ timeout: 20_000 })
    // Salvando… (slow PATCH).
    await page.route(
      /:3000\/tables\/[^/]+\/rows\/auto-save(\?|$)/,
      async (r) => {
        await new Promise((res) => setTimeout(res, 1_200))
        await r.fallback()
      },
    )
    // No eager-create: without a rowId the first auto-save only fires when a required
    // field already has a value (canSaveCallback, row-auto-save-form.tsx), so the
    // draft is born from the native required "Nome", with "Obrigatorio" still missing.
    await fields
      .getByRole('textbox', { name: 'Nome (obrigatório)', exact: true })
      .fill(alnum('Auto'))
    await page.keyboard.press('Tab')
    await expect.soft(page.getByText('Salvando…')).toBeVisible()
    await expect
      .soft(page.getByText('Rascunho: campos obrigatórios faltando'))
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await fields
      .getByRole('textbox', { name: 'Obrigatorio (obrigatório)', exact: true })
      .fill('ok')
    await page.keyboard.press('Tab')
    await expect
      .soft(
        page.getByText('Salvo agora mesmo'),
        'com os obrigatorios preenchidos o indicador vira "Salvo"',
      )
      .toBeVisible({ timeout: 20_000 })
    // Save failure.
    await page.route(/:3000\/tables\/[^/]+\/rows\/auto-save(\?|$)/, (r) =>
      r.fulfill({
        status: 500,
        json: {
          message: 'Erro forçado pelo teste',
          status: 500,
          code: 'E2E_FORCED',
        },
      }),
    )
    await fields
      .getByRole('textbox', { name: 'Livre', exact: true })
      .fill('vai falhar')
    await page.keyboard.press('Tab')
    await expect
      .soft(page.getByText('Falha ao salvar'))
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-DYN-057 F-DYN-058 F-DYN-059
test('CMP-21 "Exibição" button: items per allowed style, PUT with the style, error becomes a toast and without UPDATE_TABLE it disappears', async ({
  page,
  browser,
  errors,
}) => {
  test.setTimeout(120_000)
  errors.allow({ kind: 'http', status: 500, url: /\/tables\/[^/]+$/ })
  errors.allow({
    kind: 'toast-error',
    text: /Erro ao atualizar estilo da tabela/,
  })
  const api = await master()
  const t = await scratch(api, 'Estilo', [
    { name: 'Titulo', type: 'TEXT_SHORT' },
  ])
  try {
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    const btn = page
      .getByTestId('table-detail-page')
      .getByRole('button', { name: /Exibição/ })
    await expect(btn).toBeEnabled({ timeout: 30_000 })
    await expect
      .soft(
        page.locator('[data-testid="table-style-view"]'),
        'test-id no DropdownMenu.Root nao renderiza',
      )
      .toHaveCount(0)
    await btn.click()
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Lista' }))
      .toHaveAttribute('aria-checked', 'true')
    await expect
      .soft(page.getByRole('menuitemradio', { name: 'Galeria' }))
      .toBeVisible()
    // Picking the already active one also makes a PUT.
    const put0 = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByRole('menuitemradio', { name: 'Lista' }).click()
    expect
      .soft((await put0).request().postDataJSON())
      .toMatchObject({ style: 'LIST' })
    // Error.
    await page.route(
      (u) => new RegExp(`/tables/${t.slug}$`).test(u.pathname),
      (r) => {
        if (r.request().method() === 'PUT')
          return r.fulfill({
            status: 500,
            json: { message: 'x', status: 500, code: 'E2E_FORCED' },
          })
        return r.fallback()
      },
    )
    await expect(btn).toBeEnabled({ timeout: 20_000 })
    await btn.click()
    await page.getByRole('menuitemradio', { name: 'Galeria' }).click()
    await expect
      .soft(toast(page, 'error', 'Erro ao atualizar estilo da tabela').first())
      .toBeVisible({ timeout: 20_000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    // Without UPDATE_TABLE (registered on e2e-todos-campos): button disappears.
    const ctx = await browser.newContext({
      storageState: statePath('registered'),
    })
    const rp = await ctx.newPage()
    await rp.goto('/tables/e2e-todos-campos')
    await rp.waitForLoadState('load')
    await expect(rp.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        rp
          .getByTestId('table-detail-page')
          .getByRole('button', { name: /Exibição/ }),
      )
      .toHaveCount(0)
    await ctx.close()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await drop(api, t.slug)
  }
})

// covers: F-DYN-055 F-DYN-056
test('CMP-21a TableComboboxPaginated (server search) and TableMultiSelect in the import/export and clone tools', async ({
  page,
  errors,
}) => {
  test.setTimeout(120_000)
  await page.goto('/tools/core/tables-import-export')
  await waitHydrated(page)
  await expect(page.getByRole('heading').first()).toBeVisible({
    timeout: 30_000,
  })
  const combos = page.getByRole('combobox')
  // Export: TableMultiSelect, always mounted in the export section; its placeholder is
  // "Selecione uma ou mais tabelas…" (export-section.tsx:161), not the kit default.
  const multi = page.getByPlaceholder('Selecione uma ou mais tabelas…').first()
  await multi.click()
  await multi.fill('E2E Alvo')
  await expect
    .soft(page.getByRole('option', { name: /E2E Alvo/ }).first())
    .toBeVisible()
  await page
    .getByRole('option', { name: /E2E Alvo/ })
    .first()
    .click()
  await page.keyboard.press('Escape')
  await expect
    .soft(
      page
        .locator('[data-slot="combobox-chip"][aria-label="E2E Alvo"]')
        .first(),
    )
    .toBeVisible()
  // CSV import: TableComboboxPaginated, debounced server search.
  const pag = page.getByPlaceholder('Selecione uma tabela…').last()
  await expect.soft(pag).toBeVisible()
  await pag.click()
  // The list opens with a GET without `search` (and the component already fetches on mount): only the GET carrying the typed text counts.
  const req = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      /\/tables\/paginated$/.test(new URL(r.url()).pathname) &&
      new URL(r.url()).searchParams.has('search'),
    { timeout: 30_000 },
  )
  await pag.fill('E2E Todos')
  const res = await req
  expect
    .soft(
      new URL(res.url()).searchParams.get('search') ?? '',
      'digitacao vai ao servidor (search=)',
    )
    .toContain('E2E')
  await expect
    .soft(page.getByRole('option', { name: /E2E Todos Campos/ }).first())
    .toBeVisible()
  await page.keyboard.press('Escape')
  expect.soft(await combos.count()).toBeGreaterThan(0)
  expect.soft(errors.unexpected()).toEqual([])
})
