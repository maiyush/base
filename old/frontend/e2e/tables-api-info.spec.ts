import { ANON, statePath } from './support/actors'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  exerciseDialogClose,
  expectToast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { WS_A } from './support/env'
import { defined } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  configItem,
  dropTable,
  openConfigMenu,
  openTable,
  scratchTable,
  tableName,
} from './support/tables'
import { expect, test } from './support/test'

test.beforeEach(async ({ page, errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  // "Revogar esta credencial?" is a ConfirmDialog: the fixtures.ts recorder only sees
  // `alert-dialog-title`, and without the complement zz-coverage flagged the AlertDialog as not exercised
  // (Mongo run), even though TBL-10/10b open and confirm it.
  await trackCoverageGaps(page)
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-10 (docs/USER-FLOWS.md 2.12) — "Informações da API" (`api-endpoints-modal.tsx`), embed and
 * share (`table-configuration.tsx`, `table-view.tsx`) and "Conectar IA"
 * (`ai-access-modal.tsx`) on a disposable Kanban board cloned from the template.
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-018 F-TCFG-020 F-TCFG-078 F-TCFG-079 F-TCFG-080 F-TCFG-081 F-TCFG-082 F-TCFG-083
test('TBL-10 Informações da API, embed and share copy what they promise', async ({
  page,
  context,
  browser,
  errors,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const api = await master()
  const t = await scratchTable(api, 'E2E ApiInfo')
  try {
    await openTable(page, t.slug)
    await openConfigMenu(page)
    await expect(
      page.getByRole('menuitem', { name: 'Informações da API' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')

    const open = (): Promise<void> => configItem(page, 'Informações da API')
    await exerciseDialogClose(page, open, `API Endpoints - ${t.slug}`, {
      cancel: null,
    })
    await open()
    const modal = page.getByTestId('api-endpoints-modal')
    await expect(modal).toBeVisible()
    await expect
      .soft(modal)
      .toContainText(
        `Endpoints disponíveis para integração com a tabela "${t.slug}"`,
      )
    await expect.soft(modal).toContainText('Base URL:')
    for (const [m, p] of [
      ['GET', `/tables/${t.slug}`],
      ['GET', `/tables/${t.slug}/rows/paginated`],
      ['GET', `/tables/${t.slug}/rows/:id`],
      ['POST', `/tables/${t.slug}/rows`],
      ['PUT', `/tables/${t.slug}/rows/:id`],
      ['DELETE', `/tables/${t.slug}/rows/:id`],
      ['PATCH', `/tables/${t.slug}/rows/:id/archive`],
      ['PATCH', `/tables/${t.slug}/rows/:id/unarchive`],
    ])
      await expect
        .soft(modal.getByText(defined(p), { exact: true }).first(), `${m} ${p}`)
        .toBeVisible()
    await expect.soft(modal).toContainText('Parâmetros de exemplo:')
    await expect
      .soft(modal)
      .toContainText('Todos os endpoints exigem sessão e o header do ambiente.')
    await expect
      .soft(modal)
      .toContainText(
        'Sessão: o cookie accessToken, obtido em POST /authentication/sign-in.',
      )
    await expect.soft(modal).toContainText(`X-Workspace: ${WS_A}`)
    const doc = modal.getByRole('link', { name: /\/documentation/ })
    await expect.soft(doc).toHaveAttribute('target', '_blank')
    await expect.soft(doc).toHaveAttribute('rel', /noopener/)
    await modal.getByTitle('Copiar URL completa').first().click()
    await expectToast(page, 'info', 'Endpoint copiado')
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toMatch(new RegExp(`/tables/${t.slug}$`))
    await page.keyboard.press('Escape')

    // Embed: the dialog shows the <iframe> with the table URL; "Copiar codigo" copies.
    await configItem(page, 'Gerar código embed')
    const embedDialog = page.getByRole('dialog', { name: 'Código embed' })
    await expect(embedDialog).toBeVisible()
    await embedDialog.getByRole('button', { name: 'Copiar código' }).click()
    await expectToast(page, 'info', 'Código embed copiado')
    const embed = await page.evaluate(() => navigator.clipboard.readText())
    expect
      .soft(embed)
      .toMatch(
        /^<iframe src="[^"]+" title="[^"]*" width="100%" height="600" frameborder="0"><\/iframe>$/,
      )
    await expect.soft(embedDialog.getByLabel('Código')).toHaveValue(embed)
    await page.keyboard.press('Escape')
    await expect(embedDialog).toBeHidden()
    const src = embed.match(/src="([^"]+)"/)?.[1] ?? ''
    expect.soft(src).toContain(`/tables/${t.slug}`)

    // The iframe points to a private route: opened without a session it lands on sign-in (embed limitation).
    const anon = await browser.newContext({ storageState: ANON })
    const ap = await anon.newPage()
    await ap.goto(src)
    await waitHydrated(ap)
    await expect
      .soft(
        ap.getByTestId('sign-in-page'),
        'embed abre o login para quem nao esta logado',
      )
      .toHaveCount(0, { timeout: 15_000 })
    await anon.close()

    // Share (table header).
    await page.getByRole('button', { name: 'Compartilhar' }).click()
    await expectToast(page, 'info', 'Link da tabela copiado')
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toContain(`/w/${WS_A}/tables/${t.slug}`)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TCFG-019 F-TCFG-084 F-TCFG-085 F-TCFG-086 F-TCFG-087 F-TCFG-088 F-TCFG-089 F-TCFG-090 F-TCFG-091 F-TCFG-092
test('TBL-10a Conectar IA on a Kanban: generate credential, copy command and revoke', async ({
  page,
  context,
  errors,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const api = await master()
  const name = tableName('E2E Quadro IA')
  const created = await ok<{ slug: string }>(
    await api.post('/tools/clone-table', {
      data: { baseTableId: 'KANBAN_TEMPLATE', name },
    }),
  )
  const slug = created.slug
  try {
    await openTable(page, slug)
    const open = async (): Promise<void> => {
      await openConfigMenu(page)
      await page.getByRole('menuitem', { name: 'Conectar IA' }).click()
    }
    await exerciseDialogClose(page, open, 'Conectar IA a este quadro', {
      cancel: null,
    })
    await open()
    const modal = page.getByTestId('ai-access-modal')
    await expect(modal).toBeVisible()
    await expect.soft(modal).toContainText('Nunca apaga card.')
    await expect
      .soft(modal)
      .toContainText(
        'Nenhuma credencial gerada ainda. Use "Gerar acesso" para criar a primeira.',
      )

    // Empty name: error toast and no POST.
    let posts = 0
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/ai-access')) posts += 1
    })
    errors.allow({ kind: 'toast-error', text: /Dê um nome à credencial/ })
    await modal.getByRole('button', { name: 'Gerar acesso' }).click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]', {
          hasText: 'Dê um nome à credencial',
        }),
      )
      .toBeVisible()
    expect.soft(posts).toBe(0)

    await modal.getByLabel('Nome da credencial').fill('Claude E2E')
    await choose(page, modal.locator('#ai-access-validity'), '30 dias')
    const post = waitApi(page, 'POST', new RegExp(`/tables/${slug}/ai-access$`))
    await modal.getByRole('button', { name: 'Gerar acesso' }).click()
    const res = await post
    expect(res.status()).toBeLessThan(300)
    expect
      .soft(res.request().postDataJSON())
      .toEqual({ label: 'Claude E2E', expiresInDays: 30 })
    await expect
      .soft(modal)
      .toContainText(
        'Cole este comando no terminal. Ele aparece uma única vez.',
      )
    const cmd = await modal.locator('code').first().innerText()
    expect
      .soft(cmd)
      .toMatch(
        /^claude mcp add --transport http \S+ \S+ --header "Authorization: Bearer [^"]+"/,
      )
    expect.soft(cmd).toContain(`X-Workspace: ${WS_A}`)
    await modal.getByTitle('Copiar comando').click()
    await expectToast(page, 'info', 'Comando copiado')
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe(cmd)
    await expect.soft(modal).toContainText('Claude E2E')
    await expect.soft(modal).toContainText('Nunca usada')
    await expect.soft(modal.getByLabel('Nome da credencial')).toHaveValue('')

    // Closing and reopening must NOT show the one-time secret again.
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()
    await open()
    await expect
      .soft(
        modal.getByText('Cole este comando no terminal.'),
        'segredo de uso unico reexibido ao reabrir o modal',
      )
      .toHaveCount(0)

    // Revogar asks for confirmation (TBL-10b): confirms in the AlertDialog.
    const del = waitApi(
      page,
      'DELETE',
      new RegExp(`/tables/${slug}/ai-access/[^/]+$`),
    )
    await modal.getByRole('button', { name: 'Revogar' }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Revogar' })
      .click()
    expect((await del).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Credencial revogada')
    await expect
      .soft(modal.getByText('Revogada', { exact: true }))
      .toBeVisible()
    await expect
      .soft(modal.getByRole('button', { name: 'Revogar' }))
      .toHaveCount(0)
  } finally {
    await dropTable(api, slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-10b "Revogar" credential asks for confirmation', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = tableName('E2E Quadro Rev')
  const { slug } = await ok<{ slug: string }>(
    await api.post('/tools/clone-table', {
      data: { baseTableId: 'KANBAN_TEMPLATE', name },
    }),
  )
  try {
    await ok(
      await api.post(`/tables/${slug}/ai-access`, {
        data: { label: 'Rev E2E', expiresInDays: 30 },
      }),
    )
    await openTable(page, slug)
    await openConfigMenu(page)
    await page.getByRole('menuitem', { name: 'Conectar IA' }).click()
    const modal = page.getByTestId('ai-access-modal')
    await expect(modal.getByText('Rev E2E')).toBeVisible()
    let deletes = 0
    page.on('request', (r) => {
      if (r.method() === 'DELETE' && r.url().includes('/ai-access/'))
        deletes += 1
    })
    await modal.getByRole('button', { name: 'Revogar' }).click()
    // Anchor: the confirmation opened from that click; a DELETE without it would already be out.
    await expect
      .soft(
        page.getByRole('alertdialog'),
        'Revogar sem AlertDialog de confirmacao',
      )
      .toBeVisible()
    expect.soft(deletes, 'Revogar executa sem confirmacao').toBe(0)
  } finally {
    await dropTable(api, slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TCFG-021
test('TBL-10c non-Kanban table: no "Conectar IA" and no AI credentials GET', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await scratchTable(api, 'E2E SemIA')
  const calls: Array<string> = []
  // API calls only: the dev server serves the `ai-access-modal.tsx` module, which is not a credentials GET.
  page.on('request', (r) => {
    if (
      ['fetch', 'xhr'].includes(r.resourceType()) &&
      r.url().includes('/ai-access')
    )
      calls.push(r.url())
  })
  try {
    await openTable(page, t.slug)
    await openConfigMenu(page)
    await expect
      .soft(page.getByRole('menuitem', { name: 'Conectar IA' }))
      .toHaveCount(0)
    await page.keyboard.press('Escape')
    expect
      .soft(
        calls,
        'GET /tables/:slug/ai-access dispara em tabela que nao e Kanban',
      )
      .toEqual([])
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
