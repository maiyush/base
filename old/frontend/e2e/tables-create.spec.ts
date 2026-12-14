import { statePath } from './support/actors'
import { apiAsActor, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  countRequests,
  expectToast,
  fieldError,
  force500,
  openFromSidebar,
  selectTrigger,
  toast,
  waitApi,
} from './support/base-ui'
import { files } from './support/files'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  dropTable,
  openCreate,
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
 * TBL-01 (docs/USER-FLOWS.md 2.12) — create a blank table: `/tables` → "Nova Tabela" →
 * `/tables/new` → "Criar nova Tabela" → `/tables/new/blank` (`R/-components/form-create.tsx`,
 * `table-fields-create.tsx`). Each test creates its own table and deletes it in the `finally`.
 */
test.use({ storageState: statePath('master') })

// covers: F-TBL-004 F-TBL-005 F-TBL-008 F-TBL-047 F-TBL-048 F-TBL-049 F-TBL-050 F-TBL-051 F-TBL-052 F-TBL-055
// covers: F-TBL-056 F-TBL-057 F-TBL-058 F-TBL-059 F-TBL-061 F-TBL-019
test('TBL-01 create a blank table from the menu, with logo and layout', async ({
  page,
  errors,
  axe,
}) => {
  const api = await master()
  const name = tableName('E2E Nova')
  const slug = slugOf(name)
  try {
    // Route opened from the side menu.
    await page.goto('/profile')
    await waitHydrated(page)
    await openFromSidebar(page, 'Tabelas')
    await expect(page).toHaveURL(/\/tables/)
    await expect(
      page.getByRole('heading', { name: 'Tabelas', level: 1 }),
    ).toBeVisible()

    await page.getByTestId('create-table-btn').click()
    await expect(page).toHaveURL(/\/tables\/new$/)
    const choice = page.getByTestId('new-table-page')
    await expect(choice).toBeVisible()
    // The 4 choice cards (F-TBL-047..051).
    for (const [id, title] of [
      ['new-table-use-model-card', 'Usar um Modelo'],
      ['new-table-create-card', 'Criar nova Tabela'],
      ['new-table-schema-import-card', 'Importar Schema'],
      ['new-table-from-file-card', 'Criar a partir de um arquivo'],
    ] as const)
      await expect.soft(page.getByTestId(id)).toContainText(title)
    await axe('tables-new')

    // "Nova Tabela" is a push: Back returns to the list.
    await page.goBack()
    await expect.soft(page).toHaveURL(/\/tables(\?|$)/)
    await page.goForward()
    await expect(page).toHaveURL(/\/tables\/new$/)

    await page.getByTestId('new-table-create-card').click()
    await expect(page).toHaveURL(/\/tables\/new\/blank$/)
    await expect(page.getByTestId('create-table-page')).toBeVisible()
    await expect(page.getByText('Nova tabela').first()).toBeVisible()
    await axe('tables-create')

    // Logo (optional, up to 4 MB): real upload; while it uploads, "Criar" stays disabled.
    const logoInput = page
      .getByTestId('field-file-upload')
      .locator('input[type="file"]')
    await logoInput.setInputFiles(files.png())
    await expect
      .soft(page.getByText('pequeno.png').first())
      .toBeVisible({ timeout: 20_000 })

    await page.getByLabel(/^Nome/).fill(name)
    await page.getByLabel('URL').fill(slug)
    await expect
      .soft(
        page.getByText(
          'Gerada a partir do nome; pode ser alterada. Use letras minúsculas e hífens.',
        ),
      )
      .toBeVisible()
    const style = selectTrigger(page.getByTestId('table-style-select-field'))
    await choose(page, style, 'Galeria')
    await expect.soft(style).toContainText('Galeria')
    await choose(page, style, 'Lista')

    const created = waitApi(page, 'POST', /\/tables$/)
    await expect(page.getByTestId('create-table-submit-btn')).toBeEnabled({
      timeout: 20_000,
    })
    await page.getByTestId('create-table-submit-btn').click()
    const res = await created
    expect(res.status()).toBeLessThan(300)
    const body = typed<{ slug: string; logo?: unknown }>(await res.json())
    expect.soft(body.slug).toBe(slug)
    expect
      .soft(body.logo, 'logo enviado nao ficou gravado na tabela')
      .toBeTruthy()

    await expectToast(page, 'success', 'Tabela criada')
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}(\\?|$)`))
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    // Every table is born with the `nome` field: "Registro" shows (non-native field).
    await expect
      .soft(page.getByRole('link', { name: 'Registro', exact: true }))
      .toBeVisible()

    // The list updates without F5 (back through the screen button, client navigation).
    await page.getByRole('link', { name: 'Voltar para tabelas' }).click()
    await expect(page.getByTestId('tables-page')).toBeVisible()
    await expect
      .soft(page.getByRole('row', { name: new RegExp(name) }))
      .toBeVisible()
    // Clicking the row opens the table (F-TBL-019).
    await page
      .getByRole('row', { name: new RegExp(name) })
      .getByText(name)
      .click()
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}`))
    // Persistiu: F5.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({
      timeout: 30_000,
    })
  } finally {
    await dropTable(api, slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-057 F-TBL-058 F-TBL-060
test('TBL-01a empty name shows "Informe o nome" and no POST goes out', async ({
  page,
  errors,
}) => {
  await openCreate(page)
  const posts = countRequests(page, 'POST', /\/tables$/)
  await page.getByTestId('create-table-submit-btn').click()
  await expect.soft(fieldError(page, 'Informe o nome')).toBeVisible()
  expect.soft(posts()).toBe(0)
  // The URL is optional on screen (no asterisk): empty must not block the submit.
  await expect
    .soft(
      fieldError(page, 'Informe o slug'),
      'URL vazia reprova com "Informe o slug" (campo opcional)',
    )
    .toHaveCount(0)
  // Cancel goes back to the list (replace).
  await page.getByTestId('create-table-cancel-btn').click()
  await expect(page).toHaveURL(/\/tables\?/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-058
test('TBL-01a2 empty URL does not prevent creating (slug generated from the name)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = tableName('E2E SemUrl')
  try {
    await openCreate(page)
    await page.getByLabel(/^Nome/).fill(name)
    const posts = countRequests(page, 'POST', /\/tables$/)
    const created = waitApi(page, 'POST', /\/tables$/)
    await page.getByTestId('create-table-submit-btn').click()
    // Anchor: the create answered; a second POST from the same submit is already counted.
    await created
    expect
      .soft(
        posts(),
        'URL em branco barrou o envio (vine sem optional + convertEmptyStringsToNull)',
      )
      .toBe(1)
  } finally {
    await dropTable(api, slugOf(name))
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-01b a 41-character name shows "Informe no máximo 40 caracteres"', async ({
  page,
  errors,
}) => {
  await openCreate(page)
  const posts = countRequests(page, 'POST', /\/tables$/)
  await page.getByLabel(/^Nome/).fill('A'.repeat(41))
  await page.getByLabel('URL').fill('x-41')
  await page.getByTestId('create-table-submit-btn').click()
  await expect
    .soft(fieldError(page, 'Informe no máximo 40 caracteres'))
    .toBeVisible()
  expect.soft(posts()).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-01c name "Tabela@#" shows "Formato inválido"', async ({
  page,
  errors,
}) => {
  await openCreate(page)
  const posts = countRequests(page, 'POST', /\/tables$/)
  await page.getByLabel(/^Nome/).fill('Tabela@#')
  await page.getByLabel('URL').fill('tabela-x')
  await page.getByTestId('create-table-submit-btn').click()
  await expect.soft(fieldError(page, 'Formato inválido')).toBeVisible()
  expect.soft(posts()).toBe(0)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-01d existing slug returns 409 on the field and 5xx becomes a toast with "Tentar de novo"', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 409, url: /\/tables$/ })
  await openCreate(page)
  const name = tableName('E2E Dup')
  await page.getByLabel(/^Nome/).fill(name)
  await page.getByLabel('URL').fill('e2e-alvo')
  const res = waitApi(page, 'POST', /\/tables$/)
  await page.getByTestId('create-table-submit-btn').click()
  expect.soft((await res).status()).toBe(409)
  // The error goes back to the field (URL or Nome), not only to a toast.
  const form = page.getByTestId('create-table-form')
  await expect
    .soft(
      form.locator('[data-slot="field-error"]').first(),
      '409 TABLE_ALREADY_EXISTS nao voltou para o campo',
    )
    .toBeVisible()
  await expect(page).toHaveURL(/\/tables\/new\/blank$/)

  // Forced 5xx: "Erro ao criar a tabela" toast with the "Tentar de novo" action and the form keeps the typed input.
  errors.allow({ kind: 'http', status: 500, url: /\/tables$/ })
  errors.allow({ kind: 'toast-error', text: /Erro ao criar a tabela/ })
  await force500(page, /\/tables$/, 'POST')
  await page.getByLabel('URL').fill(`${slugOf(name)}-x`)
  await page.getByTestId('create-table-submit-btn').click()
  await expect
    .soft(toast(page, 'error', 'Erro ao criar a tabela').first())
    .toBeVisible({ timeout: 15_000 })
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]')
        .getByRole('button', { name: 'Tentar de novo' })
        .first(),
    )
    .toBeVisible()
  await expect.soft(page.getByLabel(/^Nome/)).toHaveValue(name)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-01e "Documento" layout without CATEGORY/TEXT_LONG: creating and opening does not break the screen', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = tableName('E2E Doc')
  const slug = slugOf(name)
  try {
    await openCreate(page)
    await page.getByLabel(/^Nome/).fill(name)
    await page.getByLabel('URL').fill(slug)
    await choose(
      page,
      selectTrigger(page.getByTestId('table-style-select-field')),
      'Documento',
    )
    const res = waitApi(page, 'POST', /\/tables$/)
    await page.getByTestId('create-table-submit-btn').click()
    expect((await res).status()).toBeLessThan(300)
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}`))
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({
      timeout: 30_000,
    })
    // The style rule requires CATEGORY + TEXT_LONG: the screen must not be left empty without an explanation.
    await expect
      .poll(
        async () =>
          (await page.getByTestId('private-layout').innerText()).length,
        { message: 'tabela Documento sem campos exigidos ficou vazia' },
      )
      .toBeGreaterThan(40)
    await expect.soft(page.getByText(/Algo deu errado/)).toHaveCount(0)
  } finally {
    await dropTable(api, slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-01f double click on "Criar" creates a single table', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = tableName('E2E Duplo')
  const slug = slugOf(name)
  try {
    await openCreate(page)
    await page.getByLabel(/^Nome/).fill(name)
    await page.getByLabel('URL').fill(slug)
    const posts = countRequests(page, 'POST', /\/tables$/)
    await page.getByTestId('create-table-submit-btn').dblclick()
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}`), {
      timeout: 30_000,
    })
    expect.soft(posts()).toBe(1)
    const list = typed<{ data: Array<unknown> }>(
      await (
        await api.get('/tables/paginated', {
          params: { page: 1, perPage: 50, name },
        })
      ).json(),
    )
    expect.soft(list.data).toHaveLength(1)
  } finally {
    await dropTable(api, slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-053
test('TBL-01i with the client profile still loading the form opens directly, without skeleton', async ({
  page,
  errors,
}) => {
  // FE-168: the private layout waits for the profile in `beforeLoad` (routes/_private/layout.tsx), so the
  // permission never "loads" on screen and the skeleton was dead code (removed). Holding the browser
  // GET /profile must not lock the screen.
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route(/\/profile(\?|$)/, async (route) => {
    await held
    await route.continue()
  })
  try {
    await page.goto('/tables/new/blank')
    const shell = page.getByTestId('create-table-page')
    await expect(shell).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('create-table-form')).toBeVisible({
      timeout: 30_000,
    })
    await expect(shell.locator('[data-slot="skeleton"]')).toHaveCount(0)
  } finally {
    release()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-054 F-TBL-004
test('TBL-01g registered without CREATE_TABLE: no "Nova Tabela" and /tables/new/blank denies', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page.getByTestId('create-table-btn')).toHaveCount(0)
    await page.goto('/tables/new/blank')
    await waitHydrated(page)
    const denied = page.getByTestId('access-denied-page')
    await expect
      .soft(denied.or(page.getByTestId('tables-page')))
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(page.getByTestId('create-table-form')).toHaveCount(0)
    await expect
      .soft(
        page.getByTestId('create-table-submit-btn'),
        'sem permissao nao ha rodape',
      )
      .toHaveCount(0)
    // /tables/new has no guard (F-TBL-004): record what the user sees.
    await page.goto('/tables/new')
    await waitHydrated(page)
    await expect
      .soft(
        page.getByTestId('new-table-page'),
        '/tables/new aberta a quem nao pode criar',
      )
      .toHaveCount(0)
  } finally {
    await ctx.close()
  }
})

test('TBL-01h custom (group with CREATE_TABLE) creates a table through the screen', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: statePath('custom') })
  const page = await ctx.newPage()
  const api = await apiAsActor('custom')
  const name = tableName('E2E Custom')
  const slug = slugOf(name)
  try {
    await openCreate(page)
    await page.getByLabel(/^Nome/).fill(name)
    await page.getByLabel('URL').fill(slug)
    const res = waitApi(page, 'POST', /\/tables$/)
    await page.getByTestId('create-table-submit-btn').click()
    expect.soft((await res).status()).toBeLessThan(300)
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${slug}`))
  } finally {
    await dropTable(api, slug)
    await dropTable(await master(), slug)
    await ctx.close()
  }
})

// Table edit form (table-update-form, tables/$slug/-components/detail.tsx): empty,
// invalid on the client, server 409 on the field and valid persisted (F5). TBL-07 in config.spec.ts
// covers the full flow; here live the variants the form was missing.
test('TBL-07h edit table: empty, invalid format, repeated URL (409 on the field) and valid persisted', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E EditForm')
  const newName = tableName('E2E Editada')
  let slug = t.slug
  try {
    await page.goto(`/tables/${t.slug}/detail`)
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByTestId('table-edit-btn').click()
    const form = page.getByTestId('table-update-form')
    await expect(form).toBeVisible()
    const puts = countRequests(page, 'PUT', new RegExp(`^/tables/${t.slug}$`))
    const submitBtn = page.getByTestId('table-update-submit-btn')

    // Empty.
    await page.getByLabel(/^Nome/).fill('')
    await submitBtn.click()
    await expect.soft(fieldError(page, 'Informe o nome')).toBeVisible()
    // Invalid on the client.
    await page.getByLabel(/^Nome/).fill('Tabela@#')
    await submitBtn.click()
    await expect.soft(fieldError(page, 'Formato inválido')).toBeVisible()
    expect.soft(puts()).toBe(0)

    // Invalid on the server: another table URL -> 409 TABLE_ALREADY_EXISTS (table/update/update.use-case.ts:164-169).
    errors.allow({
      kind: 'http',
      status: 409,
      url: new RegExp(`/tables/${t.slug}$`),
    })
    errors.allow({ kind: 'console', text: /status of 409/ })
    await page.getByLabel(/^Nome/).fill(newName)
    await page.getByLabel('URL', { exact: true }).fill('e2e-alvo')
    const conflict = waitApi(page, 'PUT', new RegExp(`^/tables/${t.slug}$`))
    await submitBtn.click()
    const c = await conflict
    expect.soft(c.status(), 'URL repetida na edicao da tabela').toBe(409)
    expect(
      c.status(),
      'a edicao trocou a URL para a de outra tabela',
    ).not.toBeLessThan(300)
    await expect
      .soft(
        form.locator('[data-slot="field-error"]').first(),
        '409 TABLE_ALREADY_EXISTS nao voltou para o campo',
      )
      .toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/edit`))

    // Valid.
    await page.getByLabel('URL', { exact: true }).fill(t.slug)
    const put = waitApi(page, 'PUT', new RegExp(`^/tables/${t.slug}$`))
    await submitBtn.click()
    const r = await put
    expect(r.status()).toBeLessThan(300)
    slug = typed<{ slug: string }>(await r.json()).slug
    await expectToast(page, 'success', 'Tabela atualizada')
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}(\\?|$)`))
    // Persistiu: F5 no detalhe.
    await page.goto(`/tables/${slug}/detail`)
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('table-detail-view'))
      .toContainText(newName, { timeout: 30_000 })
  } finally {
    await dropTable(api, slug)
    // Same slug: the second `dropTable` does not find the table and does nothing.
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
