import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { getTable, listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests, expectToast, waitApi } from './support/base-ui'
import {
  clonedSlugs,
  expandTools,
  extensions,
  openArea,
  openTool,
  pickTable,
  setEnabled,
  snapshotExtension,
} from './support/extensions'
import type { CloneResult } from './support/extensions'
import { defined, typed } from './support/narrow'
import { allowRowNoise, createRow, drop, scratch } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-01 / TOOL-02 (docs/USER-FLOWS.md 2.17) — `/tools` list
 * (`src/routes/_private/tools/-components/view.tsx`) and the Clone Table tool
 * (`extensions/core/tools/clone-table/index.tsx`). Source tables and clones are disposable.
 */
test.use({ storageState: statePath('master') })

// covers: F-TOOL-001 F-TOOL-002 F-TOOL-003 F-TOOL-004 F-EXT-005 F-EXT-006
test('TOOL-01 tools list: fixed card, active cards and tool route', async ({
  page,
  errors,
  a11y,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const active = (await extensions(api)).filter(
    (e) => e.type === 'TOOL' && e.enabled,
  )
  // Sidebar: "Ferramentas" link (-> /tools) + "Alternar Ferramentas" with the active ones as children.
  await openArea(page, 'Ferramentas', 'tools-page')
  const sidebar = page.getByTestId('app-sidebar')
  await expandTools(page)
  for (const t of active)
    await expect
      .soft(
        sidebar.getByRole('link', { name: t.name, exact: true }),
        `sidebar: ${t.name}`,
      )
      .toBeVisible()
  const view = page.getByTestId('tools-page')
  await expect.soft(page).toHaveTitle(/Ferramentas/)
  await expect
    .soft(view.getByRole('heading', { name: 'Ferramentas' }))
    .toBeVisible()
  await a11y('tools')

  const fixed = page.getByTestId('tool-card-schema-import')
  await expect.soft(fixed).toContainText('Importar Schema')
  await expect
    .soft(fixed)
    .toContainText(
      'Crie várias tabelas de uma vez via arquivo YAML declarativo',
    )
  // The technical id left the card body and moved to the link title.
  await expect.soft(fixed).toHaveAttribute('title', 'core/schema-import')
  await expect.soft(fixed).toHaveAttribute('href', '/tables/schema-import')
  for (const t of active) {
    const c = page.getByTestId(`tool-card-${t.extensionId}`)
    await expect.soft(c).toContainText(t.name)
    await expect.soft(c).toContainText(t.description ?? 'Sem descrição')
    await expect.soft(c).toHaveAttribute('title', `${t.pkg}/${t.extensionId}`)
  }
  // Tool route: "Carregando ferramenta…" and then the screen; unknown -> 404.
  await page.route(
    /extensions\/core\/tools\/clone-table\/index\.tsx|\/assets\/clone-table-[\w-]+\.js/,
    async (r) => {
      await new Promise((res) => setTimeout(res, 1500))
      await r.fallback()
    },
  )
  await page.reload()
  await waitHydrated(page)
  await page.getByTestId('tool-card-clone-table').click()
  await expect
    .soft(page.getByRole('heading', { name: 'Carregando ferramenta…' }))
    .toBeVisible()
  await expect(page.getByTestId('tool-clone-table')).toBeVisible({
    timeout: 30_000,
  })
  // The tab title is the tool name, not the generic "Ferramenta".
  await expect.soft(page).toHaveTitle(/^Clonar/i)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // The 404 below is triggered by the test: its error screen is expected.
  errors.allow({
    kind: 'error-screen',
    url: /\/tools\/core\/nao-existe$/,
    text: /Página não encontrada/,
  })
  await page.goto('/tools/core/nao-existe')
  await waitHydrated(page)
  await expect
    .soft(page.getByTestId('route-not-found-page'))
    .toBeVisible({ timeout: 20_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-001 F-TOOL-004
test('TOOL-01a a disabled tool disappears from the list but the route opens; registered is redirected', async ({
  page,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const restore = await snapshotExtension(api, 'generate-test-data')
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  try {
    await setEnabled(api, 'generate-test-data', false)
    await page.goto('/tools')
    await waitHydrated(page)
    await expect(page.getByTestId('tools-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByTestId('tool-card-generate-test-data'))
      .toHaveCount(0)
    await page.goto('/tools/core/generate-test-data')
    await waitHydrated(page)
    // Resolves through the full list (entry.tsx:13): opens and only fails on the calls (`media` finding).
    await expect
      .soft(
        page.getByTestId('tool-generate-test-data'),
        'ferramenta desligada ainda abre',
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)

    const p = await ctx.newPage()
    await p.goto('/tools')
    await waitHydrated(p)
    await expect.soft(p).not.toHaveURL(/\/tools$/, { timeout: 20_000 })
    await p.goto('/tools/core/clone-table')
    await waitHydrated(p)
    await expect
      .soft(p)
      .not.toHaveURL(/\/tools\/core\/clone-table$/, { timeout: 20_000 })
  } finally {
    await ctx.close()
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-005 F-TOOL-006 F-TOOL-007 F-TOOL-008 F-TOOL-009 F-TOOL-010 F-TOOL-011
test('TOOL-02 clone 2 templates with data only from the checked one; prefix validation; 1 template navigates', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  errors.allow({ kind: 'http', status: 409, url: /\/tools\/clone-table$/ })
  errors.allow({ kind: 'http', status: 422, url: /\/tools\/clone-table$/ })
  errors.allow({ kind: 'http', status: 400, url: /\/tools\/clone-table$/ })
  errors.allow({ kind: 'http', status: 403, url: /\/tools\/clone-table$/ })
  // A disabled extension answers 404 EXTENSION_NOT_ACTIVE (extension-active-middleware); the screen shows "Ferramenta inativa".
  errors.allow({ kind: 'http', status: 404, url: /\/tools\/clone-table$/ })
  errors.allow({ kind: 'console', text: /404 \(Not Found\)/ })
  errors.allow({
    kind: 'toast-error',
    text: /Nome já existe|Ferramenta inativa|Erro ao clonar/,
  })
  const api = await master()
  const restore = await snapshotExtension(api, 'clone-table')
  const a = await scratch(api, 'ModeloA')
  const b = await scratch(api, 'ModeloB')
  await createRow(api, a.slug, { nome: 'LinhaA1' })
  await createRow(api, a.slug, { nome: 'LinhaA2' })
  await createRow(api, b.slug, { nome: 'LinhaB1' })
  const clones: Array<string> = []
  try {
    await openTool(page, 'Clonar Tabela', 'tool-clone-table')
    const tool = page.getByTestId('tool-clone-table')
    await expect.soft(tool).toContainText('Clonar Modelos de Tabela')
    await expect
      .soft(tool)
      .toContainText('Crie uma ou mais tabelas com base nos modelos existentes')
    await a11y('tool-clone-table')
    const btn = page.getByTestId('tools-clone-btn')
    await expect.soft(btn, 'sem modelo nao clona').toBeDisabled()
    const prefix = tool.locator('#clone-table-prefix')
    await expect.soft(prefix).toHaveAttribute('placeholder', 'ex: Clone de ')
    await expect
      .soft(tool)
      .toContainText(
        'Vira o começo do nome de cada clone: prefixo Nome do modelo',
      )

    // Templates: the 1st one fills "Clone de ".
    await pickTable(page, tool.locator('#clone-table-models'), a.name)
    await page.keyboard.press('Escape')
    await expect.soft(prefix).toHaveValue('Clone de ')
    await expect
      .soft(
        tool,
        'previa com trim junta as palavras (clone-table/index.tsx:281)',
      )
      .toContainText(`Clone de ${a.name}`)
    await pickTable(page, tool.locator('#clone-table-models'), b.name)
    await page.keyboard.press('Escape')
    const copy = tool.getByRole('group', { name: 'Transportar dados' })
    await expect(copy.locator('[data-slot="checkbox"]')).toHaveCount(2)
    // The label sits next to the box (htmlFor), so the box is found by its name.
    const copyA = copy.getByRole('checkbox', { name: a.name })
    await copyA.click()
    await expect.soft(copyA).toBeChecked()

    // Validation: empty, 41 chars (maxLength cuts), invalid characters.
    await prefix.fill('')
    await expect.soft(btn).toBeDisabled()
    await prefix.fill('x'.repeat(41))
    await expect.soft(prefix, 'maxLength=40').toHaveValue('x'.repeat(40))
    await prefix.fill('@@ E2E')
    await btn.click()
    await expect
      .soft(
        tool.getByText(
          'Use apenas letras, números, espaço, hífen e sublinhado',
        ),
      )
      .toBeVisible()
    await prefix.fill('  ')
    await expect.soft(btn).toBeDisabled()
    const pfx = `E2E G ${Date.now().toString(36)} `
    await prefix.fill(pfx)
    await expect
      .soft(
        tool.getByText(
          'Use apenas letras, números, espaço, hífen e sublinhado',
        ),
      )
      .toHaveCount(0)

    const posts = countRequests(page, 'POST', /\/tools\/clone-table$/)
    const res = waitApi(page, 'POST', /\/tools\/clone-table$/, 90_000)
    await btn.dblclick()
    await expect.soft(btn).toContainText('Clonando…')
    const r = await res
    expect(r.status()).toBeLessThan(300)
    expect.soft(r.request().postDataJSON()).toEqual({
      baseTableIds: [a._id, b._id],
      copyDataTableIds: [a._id],
      name: pfx.trim(),
    })
    const data = typed<CloneResult>(await r.json())
    const slugs = (data.tables ?? []).map((t) => t.slug).filter(Boolean)
    clones.push(...slugs)
    await expectToast(page, 'success', 'Tabelas clonadas')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '2 tabelas foram clonadas com sucesso',
        }),
      )
      .toBeVisible()
    // The success toast comes after the response: a second POST would already be on the wire.
    expect.soft(posts(), 'duplo clique = um POST').toBe(1)
    await expect.soft(prefix, 'form limpo apos clonar').toHaveValue('')
    expect.soft(slugs).toHaveLength(2)
    const counts = await Promise.all(
      slugs.map(async (s) => ({
        s,
        n: (await listRows(api, s)).meta.total,
        name: (await getTable(api, s)).name,
      })),
    )
    const ca = counts.find((c) => c.name.includes(a.name))
    const cb = counts.find((c) => c.name.includes(b.name))
    expect.soft(ca?.n, 'clone da marcada leva os registros').toBe(2)
    expect.soft(cb?.n, 'clone da nao marcada vai vazio').toBe(0)

    // 1 template: navigates to the new table. The screen sends `baseTableIds` even with one template,
    // so the clone uses the prefix and the backend dodges the collision with the " 2" suffix
    // (clone-table.use-case ensureUniqueTableName; the 409 only applies to `baseTableId` alone,
    // see the 409 comment in the same use-case). Repeating the prefix creates the second copy, it does not give
    // "Nome já existe".
    const pfx1 = `E2E G1 ${Date.now().toString(36)} `
    const oneModel: Array<string> = []
    for (let i = 0; i < 2; i++) {
      await pickTable(page, tool.locator('#clone-table-models'), a.name)
      await page.keyboard.press('Escape')
      await prefix.fill(pfx1)
      const one = waitApi(page, 'POST', /\/tools\/clone-table$/, 90_000)
      await btn.click()
      const r1 = await one
      expect(r1.status()).toBeLessThan(300)
      const d1 = typed<CloneResult>(await r1.json())
      clones.push(d1.slug)
      oneModel.push(d1.slug)
      await expectToast(page, 'success', 'Tabela clonada')
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${d1.slug}`), { timeout: 30_000 })
      await page.goBack()
      await expect(page.getByTestId('tool-clone-table')).toBeVisible({
        timeout: 30_000,
      })
    }
    // The second copy with the same prefix.
    expect
      .soft(
        (await getTable(api, defined(oneModel[1], 'segunda copia'))).name,
        'mesmo nome duas vezes ganha sufixo',
      )
      .toMatch(/ 2$/)

    // Disabled extension: "Ferramenta inativa".
    await setEnabled(api, 'clone-table', false)
    // After goBack the form comes back clean: without a template the button stays disabled.
    await pickTable(page, tool.locator('#clone-table-models'), a.name)
    await page.keyboard.press('Escape')
    await prefix.fill(`E2E G2 ${Date.now().toString(36)} `)
    const off = waitApi(page, 'POST', /\/tools\/clone-table$/, 60_000)
    await btn.click()
    const ro = await off
    // Rejected (the expected outcome), there is no copy to delete at the end.
    clones.push(...(await clonedSlugs(ro)))
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: 'Ferramenta inativa' }),
      )
      .toBeVisible()
    await setEnabled(api, 'clone-table', true)
  } finally {
    await restore()
    for (const s of clones) await drop(api, s)
    await drop(api, a.slug)
    await drop(api, b.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-006
test('TOOL-02a clone without USE_CLONE_TABLE: "Acesso negado"', async ({
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const user = await disposableUser(['MANAGE_TOOLS'])
  const ctx = await browser.newContext({ storageState: user.state })
  try {
    const page = await ctx.newPage()
    await page.goto('/tools/core/clone-table')
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('access-denied-page'))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByText('Você não tem permissão para acessar esta página.'))
      .toBeVisible()
  } finally {
    await ctx.close()
    await user.cleanup()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
