import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { getTable, listRows, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  countRequests,
  expectToast,
  fieldError,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { extension, setEnabled, snapshotExtension } from './support/extensions'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise, tempWorkspace } from './support/session'
import {
  dropTable,
  dropTablesNamed,
  openClone,
  slugOf,
  tableName,
  undoUnexpectedClone,
} from './support/tables'
import { expect, test } from './support/test'

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-02 (docs/USER-FLOWS.md 2.12) — create from a template: `/tables/new` → "Usar um Modelo"
 * → `/tables/clone` (`R/-components/form-clone.tsx`, `table-fields-clone.tsx`). The instance
 * Setting already lists the predefined templates (Kanban, Cards, Mosaico...): nothing global is changed,
 * except in TBL-02c (clone-table extension turned off and back on in the `finally`).
 */
test.use({ storageState: statePath('master') })

// covers: F-TBL-006 F-TBL-062 F-TBL-064 F-TBL-065 F-TBL-066 F-TBL-067 F-TBL-070 F-FLD-001 F-TBL-048
test('TBL-02 clone the Kanban template: template fields and no records', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const name = tableName('E2E Clone')
  let slug: string | null = null
  try {
    // Loading the Setting: skeleton in place of the fields (delayed response).
    // Same matcher in `route` and `unroute`: `unroute` compares functions by identity, so a
    // fresh arrow left the route active.
    const isSetting = (u: URL): boolean => u.pathname === '/setting'
    await page.route(isSetting, async (r) => {
      await new Promise((res) => setTimeout(res, 2500))
      await r.fallback()
    })
    await page.goto('/tables/new')
    await waitHydrated(page)
    await page.getByTestId('new-table-use-model-card').click()
    await expect(page).toHaveURL(/\/tables\/clone$/)
    await expect
      .soft(page.getByText('Criar nova tabela utilizando modelo'))
      .toBeVisible()
    await expect(page.getByTestId('table-clone-form-fields')).toBeVisible({
      timeout: 30_000,
    })
    await page.unroute(isSetting)
    await a11y('tables-clone')

    // Empty: PT-BR messages and no POST.
    const posts = countRequests(page, 'POST', /\/tools\/clone-table$/)
    await page.getByTestId('clone-table-submit-btn').click()
    await expect.soft(fieldError(page, 'Informe o nome')).toBeVisible()
    await expect
      .soft(fieldError(page, /Informe as tabelas de modelo|Informe o modelo/))
      .toBeVisible()
    expect.soft(posts()).toBe(0)

    const model = page.getByTestId('clone-model-select')
    await choose(page, model, 'Kanban')
    await expect.soft(model).toContainText('Kanban')
    await expect.soft(model).not.toContainText('KANBAN_TEMPLATE')

    // Invalid on the client: name outside TABLE_NAME_REGEX -> "Formato inválido", no POST.
    await page.getByLabel(/^Nome/).fill('Tabela@#')
    await page.getByTestId('clone-table-submit-btn').click()
    await expect.soft(fieldError(page, 'Formato inválido')).toBeVisible()
    expect.soft(posts()).toBe(0)

    // Invalid on the server: a name whose slug already exists (e2e-alvo) -> 409 TABLE_ALREADY_EXISTS on Nome
    // (clone-table.use-case.ts:168-180).
    errors.allow({ kind: 'http', status: 409, url: /\/tools\/clone-table$/ })
    errors.allow({ kind: 'console', text: /status of 409/ })
    await page.getByLabel(/^Nome/).fill('E2E Alvo')
    const conflict = waitApi(page, 'POST', /\/tools\/clone-table$/, 60_000)
    await page.getByTestId('clone-table-submit-btn').click()
    const c = await conflict
    expect.soft(c.status(), 'clone com nome de tabela existente').toBe(409)
    await undoUnexpectedClone(page, api, model, c)
    await expect
      .soft(
        fieldError(page, 'Já existe uma tabela com este nome'),
        '409 nao voltou para o campo Nome',
      )
      .toBeVisible()
    await expect(page).toHaveURL(/\/tables\/clone$/)
    const before = posts()

    await page.getByLabel(/^Nome/).fill(name)

    const res = waitApi(page, 'POST', /\/tools\/clone-table$/, 60_000)
    await page.getByTestId('clone-table-submit-btn').dblclick()
    const r = await res
    expect(r.status()).toBeLessThan(300)
    const reqBody = typed<{ baseTableId: string; name: string }>(
      r.request().postDataJSON(),
    )
    expect.soft(reqBody).toEqual({ baseTableId: 'KANBAN_TEMPLATE', name })
    slug = typed<{ slug: string }>(await r.json()).slug
    await expectToast(page, 'success', 'Tabela clonada')
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}`))
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({
      timeout: 30_000,
    })
    expect.soft(posts() - before, 'duplo clique clonou duas vezes').toBe(1)
    // Persisted: F5 on the new table.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({
      timeout: 30_000,
    })

    const t = await getTable(api, slug)
    expect.soft(t.style).toBe('KANBAN')
    expect
      .soft(t.fields.filter((f) => !f.native).map((f) => f.slug))
      .toEqual(expect.arrayContaining(['titulo', 'lista']))
    expect.soft((await listRows(api, slug)).meta.total).toBe(0)
  } finally {
    await dropTable(api, slug ?? slugOf(name))
    await dropTablesNamed(api, name)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-068 F-TBL-069
test('TBL-02a a new workspace lists the native templates and Cancel goes back to /tables/new', async ({
  page,
  errors,
}) => {
  // The Setting always answers the built-in templates (Kanban...) in MODEL_CLONE_TABLES
  // (backend settings show use-case), so a fresh environment is never empty: the
  // "Nenhum modelo disponível" alert has no real path left. The instance Setting is untouched.
  const ws = await tempWorkspace()
  try {
    await page.goto(`/w/${ws.slug}/tables/new`)
    await page.waitForURL((u) => !u.pathname.startsWith('/w/'), {
      timeout: 30_000,
    })
    await waitHydrated(page)
    await page.getByTestId('new-table-use-model-card').click()
    await expect
      .soft(page.getByText('Nenhum modelo disponível para clonagem.'))
      .toHaveCount(0)
    const select = page.getByTestId('clone-model-select')
    await select.click()
    await expect
      .soft(page.getByRole('option', { name: 'Kanban', exact: true }))
      .toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByTestId('clone-table-cancel-btn').click()
    await expect.soft(page).toHaveURL(/\/tables\/new/)
  } finally {
    await ws.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-02b CREATE_TABLE without USE_CLONE_TABLE: the clone screen denies access, without POST', async ({
  browser,
}) => {
  // FE-137: without USE_CLONE_TABLE the account never reaches a clone form that ended in a silent 403.
  const u = await disposableUser(['CREATE_TABLE'])
  const ctx = await browser.newContext({ storageState: u.state })
  const page = await ctx.newPage()
  try {
    let posts = 0
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/tools/clone-table'))
        posts += 1
    })
    await page.goto('/tables/new')
    await waitHydrated(page)
    await page.getByTestId('new-table-use-model-card').click()
    // The route guard (clone/index.tsx `requireAreaCapability`, TASKS 1.36 F9-01) sends the
    // account without USE_CLONE_TABLE back to /tables before the screen mounts, so the
    // in-screen "Acesso negado" (form-clone.tsx) is only the fallback.
    await expect(page).toHaveURL(/\/tables(\?|$)/, { timeout: 30_000 })
    await expect(page).not.toHaveURL(/\/tables\/clone/)
    await expect.soft(page.getByTestId('clone-table-form')).toHaveCount(0)
    await expect.soft(page.getByTestId('clone-table-submit-btn')).toHaveCount(0)
    expect.soft(posts).toBe(0)
  } finally {
    await ctx.close()
    await u.cleanup()
  }
})

test('TBL-02c clone-table extension off: rejects with a readable message; 5xx becomes "Tentar de novo"', async ({
  page,
  errors,
}) => {
  const api = await master()
  // clone-table is a core extension (backend/app/extensions/core/tools/clone-table), registered at boot:
  // there is no install route, only enable. Missing = real failure (extension() throws). Ensures it is on
  // before testing the turn-off; the snapshot restores the original state at the end.
  const restore = await snapshotExtension(api, 'clone-table')
  await setEnabled(api, 'clone-table', true)
  const ext = await extension(api, 'clone-table')
  const name = tableName('E2E ExtOff')
  // An inactive extension answers 404 EXTENSION_NOT_ACTIVE (extension-active-middleware.service.ts:32-36).
  errors.allow({ kind: 'http', status: 404, url: /\/tools\/clone-table/ })
  errors.allow({ kind: 'console', text: /status of 404/ })
  errors.allow({ kind: 'http', status: 500, url: /\/tools\/clone-table/ })
  errors.allow({ kind: 'toast-error' })
  try {
    await openClone(page)
    await page.getByLabel(/^Nome/).fill(name)
    await choose(page, page.getByTestId('clone-model-select'), 'Cards')
    await ok(
      await api.patch(`/extensions/${ext._id}/toggle`, {
        data: { enabled: false },
      }),
    )
    const res = waitApi(page, 'POST', /\/tools\/clone-table$/, 60_000)
    await page.getByTestId('clone-table-submit-btn').click()
    const r = await res
    expect.soft(r.status()).toBe(404)
    const body = typed<{ code?: string }>(await r.json().catch(() => ({})))
    expect.soft(body.code).toBe('EXTENSION_NOT_ACTIVE')
    const shown = page
      .locator('[data-slot="field-error"], [data-sonner-toast]')
      .first()
    await expect.soft(shown, 'recusa sem mensagem na tela').toBeVisible()
    await expect(page).toHaveURL(/\/tables\/clone$/)
  } finally {
    await api.patch(`/extensions/${ext._id}/toggle`, {
      data: { enabled: true },
    })
    await restore()
  }
  // Forced 5xx: "Erro ao clonar tabela" toast with "Tentar de novo"; the name stays typed.
  await force500(page, /\/tools\/clone-table$/, 'POST')
  await page.getByTestId('clone-table-submit-btn').click()
  await expect
    .soft(toast(page, 'error', 'Erro ao clonar tabela').first())
    .toBeVisible()
  await expect
    .soft(
      page
        .locator('[data-sonner-toast]')
        .getByRole('button', { name: 'Tentar de novo' })
        .first(),
    )
    .toBeVisible()
  await expect.soft(page.getByLabel(/^Nome/)).toHaveValue(name)
  await dropTable(api, slugOf(name))
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TBL-063
test('TBL-02d registered without CREATE_TABLE on /tables/clone sees "Acesso negado" without footer', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/tables/clone')
    await waitHydrated(page)
    // Redirected by the route guard (`requireCreateTable`, TASKS 1.36 F9-01), not an
    // "Acesso negado" screen.
    await expect.soft(page).toHaveURL(/\/tables(\?|$)/, { timeout: 30_000 })
    await expect.soft(page).not.toHaveURL(/\/tables\/clone/)
    await expect.soft(page.getByTestId('clone-table-form')).toHaveCount(0)
    await expect.soft(page.getByTestId('clone-table-submit-btn')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})
