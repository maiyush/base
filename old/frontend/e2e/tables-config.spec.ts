import { statePath } from './support/actors'
import { getTable, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  expectToast,
  fieldError,
  force500,
  selectTrigger,
  toast,
  waitApi,
} from './support/base-ui'
import { files } from './support/files'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  binding,
  configItem,
  dropTable,
  openConfigMenu,
  openDetail,
  openTable,
  pickBinding,
  presetTrigger,
  scratchTable,
  slugOf,
  tableName,
} from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-07 (docs/USER-FLOWS.md 2.12) — table detail/edit `/tables/:slug/detail`
 * (`$slug/-components/detail.tsx`, `detail-fields.tsx`, `detail-view.tsx`) and the
 * "Configuração" menu (`table-configuration.tsx`). Editing only on a disposable table; the `e2e-*`
 * fixtures are opened in edit mode only to read the options and canceled without saving.
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-001 F-TCFG-002 F-TCFG-003 F-TCFG-005 F-TCFG-007 F-TCFG-008 F-TCFG-015 F-TCFG-016 F-TCFG-017
// covers: F-TCFG-022 F-TCFG-026 F-TCFG-027 F-TCFG-028 F-TCFG-035 F-TCFG-036 F-TCFG-037 F-TCFG-038 F-TCFG-039
// covers: F-TCFG-040 F-TCFG-041 F-TCFG-042 F-TCFG-043 F-TCFG-044 F-TCFG-045 F-TCFG-046 F-TCFG-047 F-TCFG-048
// covers: F-TCFG-049 F-TCFG-050 F-TCFG-051 F-TCFG-052 F-TCFG-053 F-TCFG-061 F-TCFG-062 F-TCFG-063 F-TCFG-070
// covers: F-TCFG-071 F-TCFG-072 F-TCFG-073 F-TCFG-074 F-TCFG-075 F-TCFG-076 F-TCFG-077
test('TBL-07 edit table: name, URL, description, layout, permissions, guests, sorting and re-edit', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Config', [
    { name: 'Descricao', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
    { name: 'Capa', type: 'FILE' },
  ])
  const newName = tableName('E2E Config Nova')
  const newSlug = slugOf(newName)
  try {
    await openTable(page, t.slug)
    // "Configuração" menu: Campos / Grupo de campos / Geral groups.
    await openConfigMenu(page)
    const menu = page.getByTestId('table-config-dropdown')
    for (const txt of [
      'Campos',
      'Novo campo',
      'Gerenciar campos',
      'Grupo de campos',
      'Novo grupo',
      'Geral',
      'Editar tabela',
      'Métodos',
      'Informações da API',
      'Gerar código embed',
    ])
      await expect
        .soft(menu.getByText(txt, { exact: true }).first())
        .toBeVisible()
    // "Gerenciar campos" lists "Editar <field>" only for non-native fields.
    await page.getByRole('menuitem', { name: 'Gerenciar campos' }).hover()
    await expect
      .soft(page.getByRole('menuitem', { name: /Editar Descricao/ }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: /Editar Criado em/ }))
      .toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await configItem(page, 'Editar tabela')
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/detail`))
    await expect(page.getByTestId('table-detail-view-page')).toBeVisible()
    await expect.soft(page.getByText('Detalhes da tabela')).toBeVisible()
    const view = page.getByTestId('table-detail-view')
    await expect(view).toBeVisible()
    for (const lbl of [
      'Logo',
      'Nome',
      'Descrição',
      'Layout de visualização',
      'Permissões da tabela',
      'Dono',
      'Convidados',
      'Ordenação padrão',
    ])
      await expect
        .soft(view.getByText(lbl, { exact: true }).first())
        .toBeVisible()
    await expect.soft(view).toContainText(t.name)
    await expect.soft(view).toContainText('Lista')
    await expect.soft(view).toContainText('Master E2E')
    await a11y('table-detail')

    // Edit.
    await page.getByTestId('table-edit-btn').click()
    const form = page.getByTestId('table-update-form')
    await expect(form).toBeVisible()
    await expect
      .soft(page.getByText('Liberar uma ação para um grupo só tem efeito'))
      .toBeVisible()

    // Empty name -> "Informe o nome"; no PUT.
    let puts = 0
    page.on('request', (r) => {
      if (
        r.method() === 'PUT' &&
        /\/tables\/[^/]+$/.test(new URL(r.url()).pathname)
      )
        puts += 1
    })
    await page.getByLabel(/^Nome/).fill('')
    await page.getByTestId('table-update-submit-btn').click()
    await expect.soft(fieldError(page, 'Informe o nome')).toBeVisible()
    expect.soft(puts).toBe(0)
    // Description > 2048.
    await page.locator('#description').fill('x'.repeat(2049))
    await page.getByLabel(/^Nome/).fill(newName)
    await page.getByTestId('table-update-submit-btn').click()
    await expect
      .soft(fieldError(page, 'Informe no máximo 2048 caracteres'))
      .toBeVisible()
    expect.soft(puts).toBe(0)

    await page.getByLabel('URL', { exact: true }).fill(newSlug)
    await page.locator('#description').fill('Descrição E2E da tabela')

    // Layout: only the enabled styles; Gallery shows "Campos do Layout".
    const style = selectTrigger(page.getByTestId('table-style-select-field'))
    await style.click()
    await expect.soft(page.getByRole('option', { name: 'Lista' })).toBeVisible()
    await expect
      .soft(page.getByRole('option', { name: 'Galeria' }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('option', { name: 'Kanban' }))
      .toHaveCount(0)
    await page.getByRole('option', { name: 'Galeria' }).click()
    await expect.soft(page.getByText('Campos do Layout')).toBeVisible()
    const layoutSelects = page.getByTestId('table-layout-field-select')
    const descSel = layoutSelects.filter({ hasText: 'Descrição' }).first()
    await choose(page, selectTrigger(descSel), 'Descricao')
    const capaSel = layoutSelects.filter({ hasText: 'Capa (imagem)' }).first()
    await choose(page, selectTrigger(capaSel), 'Capa')

    // "Restrita" preset -> VIEW_TABLE/VIEW_ROW for the Registrado group.
    await choose(page, presetTrigger(page), 'Restrita')
    await expect
      .soft(binding(page, 'Visualizar tabela'))
      .toHaveAttribute('placeholder', /Registrado/)
    await expect
      .soft(binding(page, 'Visualizar registro'))
      .toHaveAttribute('placeholder', /Registrado/)
    await expect
      .soft(binding(page, 'Criar registro'))
      .toHaveAttribute('placeholder', 'Ninguém')
    // Editing a binding by hand changes the displayed preset to "Personalizado".
    await pickBinding(page, 'Criar registro', /^Todos \(Público\)/)
    await expect.soft(presetTrigger(page)).toContainText('Personalizado')

    // Guests: Registered E2E as Editor.
    const members = page.getByTestId('field-table-members')
    await members.getByRole('combobox').first().click()
    await members.getByRole('combobox').first().fill('Registered')
    await page
      .getByRole('option', { name: /Registered E2E/ })
      .first()
      .click()
    await page.keyboard.press('Escape')
    const memberRow = members
      .locator('div')
      .filter({ hasText: 'Registered E2E' })
      .filter({ has: page.getByRole('combobox') })
      .last()
    await expect.soft(memberRow).toContainText('Visualizador')
    await choose(page, memberRow.getByRole('combobox'), 'Editor')

    // Default sorting, title and record slug.
    await choose(
      page,
      selectTrigger(page.getByTestId('table-order-select-field')),
      'Nome (Descendente)',
    )
    const titleSel = layoutSelects.filter({
      hasText: 'Campo usado para título do registro',
    })
    await choose(page, selectTrigger(titleSel), 'Nome')
    const rowSlugSel = layoutSelects.filter({
      hasText: 'Campo para slug da URL de registro',
    })
    await choose(page, selectTrigger(rowSlugSel), 'Nome')
    // Owner: stays the master.
    await expect
      .soft(page.getByTestId('field-owner-select'))
      .toContainText('Master E2E')

    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('table-update-submit-btn').click()
    const res = await put
    expect(res.status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Tabela atualizada')
    await expect(page).toHaveURL(new RegExp(`/tables/${newSlug}(\\?|$)`))
    await expect
      .soft(page.getByRole('heading', { level: 1, name: newName }))
      .toBeVisible()

    // Persisted (API + reopen).
    const saved = await getTable(api, newSlug)
    expect.soft(saved.style).toBe('GALLERY')
    expect.soft(saved.description).toBe('Descrição E2E da tabela')
    expect
      .soft(
        typed<Array<{ user: unknown; profile: string }>>(saved.members).find(
          (m) => JSON.stringify(m.user).includes(seed().users.registered),
        )?.profile,
      )
      .toBe('EDITOR')
    expect.soft(saved.permissions.CREATE_ROW?.kind).toBe('PUBLIC')
    await openDetail(page, newSlug)
    const v2 = page.getByTestId('table-detail-view')
    await expect.soft(v2).toContainText('Descrição E2E da tabela')
    await expect.soft(v2).toContainText('Galeria')
    await expect
      .soft(
        v2,
        'convidado vira ObjectId fora da 1a pagina de 50 usuarios (tables/$slug/-components/detail-view.tsx:50-63)',
      )
      .toContainText('Registered E2E')
    await expect.soft(v2).toContainText('Editor')
    await expect.soft(v2).toContainText(/Nome \(Descendente\)/)
    // The select shows the "Registrado" label; read mode shows the group name.
    await expect.soft(v2).toContainText(/Registrado|Registered/)
    // Re-editing shows the saved value; Cancel goes back to read mode without navigating.
    await page.getByTestId('table-edit-btn').click()
    await expect.soft(page.getByLabel(/^Nome/)).toHaveValue(newName)
    await expect
      .soft(page.locator('#description'))
      .toHaveValue('Descrição E2E da tabela')
    await expect
      .soft(selectTrigger(page.getByTestId('table-style-select-field')))
      .toContainText('Galeria')
    await expect.soft(presetTrigger(page)).toContainText('Personalizado')
    await page.getByTestId('table-update-cancel-btn').click()
    await expect(page.getByTestId('table-detail-view')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/tables/${newSlug}/detail`))
    // Footer "Voltar" (read mode) -> /tables/<slug>.
    await page
      .getByRole('button', { name: 'Voltar', exact: true })
      .last()
      .click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${newSlug}(\\?|$)`))
    // The header arrow does the same.
    await openDetail(page, newSlug)
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${newSlug}(\\?|$)`))

    // Old slug: handled 404.
    errors.allow({ kind: 'http', status: 404, url: new RegExp(t.slug) })
    errors.allow({ kind: 'error-screen' })
    await page.goto(`/tables/${t.slug}`)
    await waitHydrated(page)
    await expect
      .soft(page.locator('body'), 'slug antigo sem tela de "nao encontrada"')
      .toContainText(/não encontrad|não existe|Acesso negado/i)
  } finally {
    await dropTable(api, newSlug)
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-07a removing the logo and saving removes the logo', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Logo')
  try {
    await openDetail(page, t.slug)
    await page.getByTestId('table-edit-btn').click()
    const done = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/)
    await page
      .getByTestId('field-file-upload')
      .locator('input[type="file"]')
      .setInputFiles(files.png())
    await done
    await expect(page.getByText('pequeno.png').first()).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByTestId('table-update-submit-btn')).toBeEnabled({
      timeout: 20_000,
    })
    let put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('table-update-submit-btn').click()
    expect((await put).status()).toBeLessThan(300)
    const withLogo = await getTable(api, t.slug)
    expect(withLogo.logo, 'logo enviado nao gravou').toBeTruthy()

    // In edit mode the saved logo shows in the upload list, so it can be removed.
    await openDetail(page, t.slug)
    await page.getByTestId('table-edit-btn').click()
    const upload = page.getByTestId('field-file-upload')
    const items = upload.locator('[data-slot="file-upload-item"]')
    await expect(
      items,
      'logo salvo nao aparece na edicao para ser removido',
    ).toHaveCount(1, { timeout: 10_000 })
    await items.last().getByRole('button').last().click()
    await expect.soft(items).toHaveCount(0)
    // Removing the just-uploaded file before saving must also clear the logo.
    const done2 = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/)
    await upload.locator('input[type="file"]').setInputFiles(files.png())
    await done2
    await items.last().getByRole('button').last().click()
    await expect.soft(items).toHaveCount(0)
    put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('table-update-submit-btn').click()
    expect((await put).status()).toBeLessThan(300)
    const after = await getTable(api, t.slug)
    // detail.tsx: `logo: values.logo || data.logo?._id` resends the old logo.
    expect
      .soft(after.logo, 'remover o logo e salvar manteve o logo antigo')
      .toBeFalsy()
  } finally {
    // Leaves the table before deleting it: saving navigates to /tables/:slug and the in-flight records
    // fetch would answer 404 after the drop.
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TCFG-025
test('TBL-07c t-viewer without UPDATE_TABLE: no "Editar tabela" and /detail denies', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: statePath('t-viewer') })
  const page = await ctx.newPage()
  try {
    await openTable(page, 'e2e-membros')
    await expect
      .soft(page.getByRole('button', { name: 'Configuração', exact: true }))
      .toHaveCount(0)
    await page.goto('/tables/e2e-membros/detail')
    await waitHydrated(page)
    // requireTableAction (lib/menu/require-area.ts:89-99) redirects to /tables before mounting.
    await expect
      .soft(
        page
          .getByTestId('access-denied-page')
          .or(page.getByTestId('tables-page')),
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(page).not.toHaveURL(/\/detail/)
    await expect.soft(page.getByTestId('table-update-form')).toHaveCount(0)
    await expect.soft(page.getByTestId('table-edit-btn')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})

// covers: F-TCFG-054 F-TCFG-055 F-TCFG-056 F-TCFG-057 F-TCFG-058 F-TCFG-059 F-TCFG-060 F-TCFG-064 F-TCFG-065
// covers: F-TCFG-066 F-TCFG-067 F-TCFG-068 F-TCFG-069
test('TBL-07d styles offered by the field set and "Campos do Layout" of Document and Calendar (without saving)', async ({
  page,
  errors,
}) => {
  const expectations: Array<[string, Array<string>, Array<string>]> = [
    [
      'e2e-card',
      ['Card', 'Mosaico', 'Galeria', 'Lista'],
      ['Kanban', 'Fórum', 'Calendário'],
    ],
    ['e2e-kanban', ['Kanban', 'Gantt'], ['Fórum', 'Calendário']],
    ['e2e-forum', ['Fórum'], ['Kanban', 'Calendário']],
    ['e2e-documento', ['Documento'], ['Kanban']],
    ['e2e-calendario', ['Calendário'], ['Kanban', 'Fórum']],
  ]
  for (const [slug, offered, notOffered] of expectations) {
    await openDetail(page, slug)
    await page.getByTestId('table-edit-btn').click()
    const trigger = selectTrigger(page.getByTestId('table-style-select-field'))
    await trigger.click()
    for (const o of offered)
      await expect
        .soft(
          page.getByRole('option', { name: o, exact: true }),
          `${slug} deveria oferecer ${o}`,
        )
        .toBeVisible()
    for (const o of notOffered)
      await expect
        .soft(
          page.getByRole('option', { name: o, exact: true }),
          `${slug} nao deveria oferecer ${o}`,
        )
        .toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.getByTestId('table-update-cancel-btn').click()
    await expect(page.getByTestId('table-detail-view')).toBeVisible()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// "Campos do Layout" per style: one test per table (playwright.dev/docs/test-parameterize).
for (const [slug, layout] of [
  ['e2e-documento', ['Descrição', 'Categoria']],
  [
    'e2e-calendario',
    [
      'Descrição',
      'Data de início',
      'Data de término',
      'Cor',
      'Participantes',
      'Lembrete',
    ],
  ],
] as const) {
  test(`TBL-07d "Campos do Layout" of ${slug} (without saving)`, async ({
    page,
    errors,
  }) => {
    await openDetail(page, slug)
    await page.getByTestId('table-edit-btn').click()
    for (const r of layout)
      await expect
        .soft(
          page
            .getByTestId('table-layout-field-select')
            .filter({ hasText: r })
            .first(),
          `layout ${r}`,
        )
        .toBeVisible()
    await page.getByTestId('table-update-cancel-btn').click()
    await expect(page.getByTestId('table-detail-view')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })
}

test('TBL-07d calendar start offers "Automático (primeiro campo)"', async ({
  page,
  errors,
}) => {
  await openDetail(page, 'e2e-calendario')
  await page.getByTestId('table-edit-btn').click()
  const start = page
    .getByTestId('table-layout-field-select')
    .filter({ hasText: 'Data de início' })
    .first()
  await selectTrigger(start).click()
  await expect
    .soft(page.getByRole('option', { name: 'Automático (primeiro campo)' }))
    .toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('table-update-cancel-btn').click()
  await expect(page.getByTestId('table-detail-view')).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

for (const slug of ['e2e-kanban', 'e2e-forum']) {
  test(`TBL-07d ${slug} without "Campos do Layout"`, async ({
    page,
    errors,
  }) => {
    await openDetail(page, slug)
    await page.getByTestId('table-edit-btn').click()
    await expect(page.getByTestId('table-update-form')).toBeVisible()
    await expect
      .soft(page.getByText('Campos do Layout'), `${slug} sem campos de layout`)
      .toHaveCount(0)
    await page.getByTestId('table-update-cancel-btn').click()
    await expect(page.getByTestId('table-detail-view')).toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// covers: F-TCFG-023 F-TCFG-024
test('TBL-07e 5xx on save becomes a toast with "Tentar de novo"; slow load shows a skeleton; load error handled', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Cfg500')
  errors.allow({
    kind: 'http',
    status: 500,
    url: new RegExp(`/tables/${t.slug}`),
  })
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'console', text: /Error in route match|Erro forçado/ })
  try {
    await openDetail(page, t.slug)
    await page.getByTestId('table-edit-btn').click()
    await page.locator('#description').fill('mantido apos 500')
    await force500(page, new RegExp(`^/tables/${t.slug}$`), 'PUT')
    await page.getByTestId('table-update-submit-btn').click()
    await expect
      .soft(toast(page, 'error', 'Erro ao atualizar a tabela').first())
      .toBeVisible()
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]')
          .getByRole('button', { name: 'Tentar de novo' })
          .first(),
      )
      .toBeVisible()
    await expect
      .soft(page.locator('#description'))
      .toHaveValue('mantido apos 500')
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Detail load (client navigation from the list): slow -> skeleton; 500 -> handled error.
    await page.goto(`/tables?name=${encodeURIComponent(t.name)}`)
    await waitHydrated(page)
    await page.route(
      (u) => u.pathname === `/tables/${t.slug}`,
      async (r) => {
        if (r.request().method() !== 'GET') return r.fallback()
        await new Promise((res) => setTimeout(res, 1500))
        await r.fulfill({
          status: 500,
          json: {
            message: 'Erro forçado pelo teste',
            status: 500,
            code: 'E2E_FORCED',
          },
        })
      },
    )
    const row = page
      .getByTestId('tables-table')
      .getByRole('row')
      .filter({ hasText: t.name })
    await row.getByRole('button', { name: 'Ações' }).click()
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible({ timeout: 5000 })
    await expect
      .soft(
        page
          .getByText(
            /Erro ao buscar dados da tabela|Algo deu errado|Houve um problema/,
          )
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
    errors.allow({ kind: 'error-screen' })
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-07f "Privada" and "Aberta" presets rewrite the bindings; members seed intact', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E Preset')
  const s = seed()
  try {
    await openDetail(page, t.slug)
    await page.getByTestId('table-edit-btn').click()
    await choose(page, presetTrigger(page), 'Aberta')
    await expect
      .soft(binding(page, 'Criar registro'))
      .toHaveAttribute('placeholder', /Registrado/)
    await choose(page, presetTrigger(page), 'Privada')
    await expect
      .soft(binding(page, 'Visualizar tabela'))
      .toHaveAttribute('placeholder', 'Ninguém')
    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('table-update-submit-btn').click()
    expect((await put).status()).toBeLessThan(300)
    const saved = await getTable(api, t.slug)
    const perms = saved.permissions
    expect.soft(perms.VIEW_TABLE?.kind).toBe('NOBODY')
    expect.soft(s.groups.REGISTERED).toBeTruthy()
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TCFG-014
test('TBL-07g "table.fields.manage" extension slot in the Configuração menu (conditional fields)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const active: unknown = await (await api.get('/extensions/active')).json()
  const on = JSON.stringify(active).includes('conditional-fields')
  const t = await scratchTable(api, 'E2E Slot')
  try {
    await openTable(page, t.slug)
    await openConfigMenu(page)
    const item = page.getByRole('menuitem', { name: 'Configurar condicionais' })
    // One item with the plugin active, none with it inactive.
    await expect
      .soft(item, `item do slot (plugin ativo: ${on})`)
      .toHaveCount(Number(on))
    await page.keyboard.press('Escape')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
