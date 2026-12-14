import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { statePath } from './support/actors'
import { api, archiveWorkspace, createTempWorkspace } from './support/admin'
import type { WorkspaceDoc } from './support/admin'
import { apiAsActor, ok, seed } from './support/api'
import {
  allowShellDups,
  catchDownload,
  dialog,
  exerciseDialogClose,
  expectToast,
  sidebarItem,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { API_URL, WS_A } from './support/env'
import { typed } from './support/narrow'
import { actorContext, setWorkspaceCookie } from './support/session'
import { expect, test } from './support/test'
import { FILES, openWorkspaces, wsMenuItem, wsRow } from './support/workspaces'

/**
 * Script section 2.3, WS-06 (isolation) and WS-07 (export and import); WS-01 to 05 are in
 * `workspaces.spec.ts`, the helpers in `support/workspaces.ts`.
 * Shared state: every edit/archive/default uses a DISPOSABLE workspace created here;
 * the default goes back to `ambiente-e2e` in the finally. The workspace switch only touches the
 * test context cookie (the storageState on disk does not change).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Workspaces (WS-*)', () => {
  test('WS-06 isolation: outsider sees nothing of ambiente-e2e (direct URL and forged cookie)', async ({
    browser,
    errors,
  }) => {
    test.setTimeout(120_000)
    const s = seed()
    const rowId = s.tables['e2e-todos-campos']?.rows[0] ?? ''
    const out = await actorContext(browser, 'outsider')
    const seen: Array<{ url: string; status: number; code?: string }> = []
    out.page.on('response', async (r) => {
      if (!r.url().startsWith(API_URL) || r.status() < 400) return
      let code: string | undefined
      try {
        code = typed<{ code?: string }>(await r.json()).code
      } catch {
        /* no body */
      }
      seen.push({ url: r.url(), status: r.status(), code })
    })
    try {
      await out.page.goto('/tables/e2e-todos-campos')
      await out.page.waitForLoadState('load')
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await out.page.waitForTimeout(2_000)
      await expect
        .soft(
          out.page.getByText('Registro01'),
          'dado de WS_A exibido ao outsider',
        )
        .toHaveCount(0)
      await expect.soft(out.page.getByTestId('route-error-page')).toHaveCount(0)

      await out.page.goto(`/tables/e2e-todos-campos/row/${rowId}`)
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await out.page.waitForTimeout(2_000)
      await expect.soft(out.page.getByText('Registro01')).toHaveCount(0)
      await expect.soft(out.page.getByTestId('route-error-page')).toHaveCount(0)

      await setWorkspaceCookie(out.context, WS_A)
      await out.page.goto('/tables')
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await out.page.waitForTimeout(3_000)
      await expect
        .soft(
          out.page.getByText('E2E Todos Campos'),
          'cookie forjado mostrou tabela de WS_A',
        )
        .toHaveCount(0)
      await expect
        .soft(
          out.page.getByTestId('route-error-page'),
          '"Algo deu errado" com cookie forjado',
        )
        .toHaveCount(0)
      // With the forged cookie the 403 comes out on SSR, out of the browser's sight: checks the API directly.
      const forged = await apiAsActor('outsider', WS_A)
      const r = await forged.get('/tables/paginated', {
        params: { page: 1, perPage: 1 },
      })
      const body = typed<{ code?: string }>(await r.json().catch(() => ({})))
      expect
        .soft(
          { status: r.status(), code: body.code },
          'API deveria responder 403 NOT_A_WORKSPACE_MEMBER',
        )
        .toEqual({ status: 403, code: 'NOT_A_WORKSPACE_MEMBER' })
      await forged.dispose()
      expect.soft(seen.filter((x) => x.status >= 500)).toEqual([])
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await out.context.close()
    }
  })

  // covers: F-WS-009 F-WS-024 F-WS-025 F-WS-026 F-WS-027 F-WS-028 F-WS-029
  test('WS-07 export the active workspace and import the package (Importar ambiente dialog)', async ({
    page,
    context,
    errors,
  }) => {
    test.setTimeout(240_000)
    // The workspace switch is a hard reload: the previous page socket drops mid-handshake.
    errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
    const master = await api('master')
    const ws = await createTempWorkspace(master, 'e2e-exp')
    const created: Array<string> = [ws._id]
    try {
      const W = await api('master', ws.slug)
      const t = await ok<{ slug: string }>(
        await W.post('/tables', {
          data: { name: 'Tabela Export', style: 'LIST' },
        }),
      )
      for (const n of ['Um', 'Dois'])
        await ok(await W.post(`/tables/${t.slug}/rows`, { data: { nome: n } }))
      await W.dispose()

      await setWorkspaceCookie(context, ws.slug)
      await openWorkspaces(page)
      const row = wsRow(page, ws.name)
      const exp = await wsMenuItem(page, row, 'Exportar')
      await expect(exp).not.toHaveAttribute('aria-disabled', 'true')
      const expReq = page.waitForRequest((r) =>
        /\/workspaces\/[^/]+\/export/.test(r.url()),
      )
      const file = await catchDownload(page, () => exp.click())
      expect
        .soft(new URL((await expReq).url()).searchParams.get('rows'))
        .toBe('true')
      expect.soft(file.name).toBe(`workspace-${ws.slug}.json`)
      mkdirSync(FILES, { recursive: true })
      const pkgPath = join(FILES, 'ambiente.json')
      writeFileSync(pkgPath, file.text)
      const pkg = typed<{ workspace?: { slug?: string } }>(
        JSON.parse(file.text),
      )
      expect.soft(pkg.workspace?.slug).toBe(ws.slug)

      // Import: close with Cancelar/Esc/outside.
      const trig = page.getByTestId('workspace-import-trigger')
      await exerciseDialogClose(page, () => trig.click(), 'Importar ambiente')
      await trig.click()
      const d = dialog(page, 'Importar ambiente')
      await expect
        .soft(
          d.getByText('É cópia: o ambiente de origem continua onde estava.', {
            exact: false,
          }),
        )
        .toBeVisible()
      await expect.soft(d.getByTestId('workspace-import-submit')).toBeDisabled()
      await d.getByLabel('Arquivo').setInputFiles(pkgPath)
      await expect.soft(d.getByText('ambiente.json com conteúdo')).toBeVisible()
      const importedSlug = `${ws.slug}-copia`
      await expect.soft(d.getByLabel('Identificador')).toHaveValue(importedSlug)
      await expect.soft(d.getByLabel('Nome')).toHaveValue(ws.name)
      const impName = `${ws.name} Importado`
      await d.getByLabel('Nome').fill(impName)
      const post = waitApi(page, 'POST', /^\/workspaces\/import$/, 180_000)
      await d.getByTestId('workspace-import-submit').click()
      const pr = await post
      expect(pr.status()).toBeLessThan(300)
      const imported = typed<WorkspaceDoc>(await pr.json())
      created.push(imported._id)
      await expectToast(page, 'success', `Ambiente "${impName}" importado`)
      await expect.soft(wsRow(page, impName)).toBeVisible()

      const I = await api('master', imported.slug ?? importedSlug)
      const rows = await I.get(`/tables/${t.slug}/rows/paginated`, {
        params: { page: 1, perPage: 10 },
      })
      // Without the table there are no records to count: stops here.
      expect(rows.status(), 'tabela nao veio no ambiente importado').toBe(200)
      expect
        .soft(
          typed<{ meta: { total: number } }>(await rows.json()).meta.total,
          'registros nao vieram',
        )
        .toBe(2)
      await I.dispose()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const id of created) await archiveWorkspace(master, id)
      await master.dispose()
    }
  })

  test('WS-07a a file that is not a LowCodeJS package becomes an "Arquivo invalido" toast', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'toast-error', text: /Arquivo inválido/ })
    await openWorkspaces(page)
    await page.getByTestId('workspace-import-trigger').click()
    const d = dialog(page, 'Importar ambiente')
    await d.getByLabel('Arquivo').setInputFiles({
      name: 'lixo.json',
      mimeType: 'application/json',
      buffer: Buffer.from('nao e json {'),
    })
    await expectToast(page, 'error', 'Arquivo inválido')
    await expect
      .soft(page.getByText('Não foi possível ler o JSON.'))
      .toBeVisible()
    await d.getByLabel('Arquivo').setInputFiles({
      name: 'lista.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[1,2]'),
    })
    await expect
      .soft(page.getByText('O conteúdo não é um pacote de ambiente.'))
      .toBeVisible()
    await expect.soft(d.getByTestId('workspace-import-submit')).toBeDisabled()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-07b JSON without slug: the identifier must not become "-copia"', async ({
    page,
    errors,
  }) => {
    await openWorkspaces(page)
    await page.getByTestId('workspace-import-trigger').click()
    const d = dialog(page, 'Importar ambiente')
    await d.getByLabel('Arquivo').setInputFiles({
      name: 'vazio.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}'),
    })
    await expect
      .soft(d.getByText('vazio.json sem tabelas; o ambiente nasce vazio'))
      .toBeVisible()
    // import-dialog.tsx:135 — without `workspace.slug` the identifier becomes "-copia" (B-057, low).
    await expect
      .soft(
        d.getByLabel('Identificador'),
        'identificador "-copia" invalido sugerido',
      )
      .not.toHaveValue('-copia')
    await d.getByRole('button', { name: 'Cancelar' }).click()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('WS-01f without MANAGE_WORKSPACE: menu disappears and /workspaces goes back to the root', async ({
    browser,
    errors,
  }) => {
    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/tables')
      await expect(reg.page.getByTestId('app-sidebar')).toBeVisible()
      await expect.soft(sidebarItem(reg.page, 'Ambientes')).toHaveCount(0)
      await reg.page.goto('/workspaces')
      await reg.page.waitForLoadState('load')
      await expect
        .soft(reg.page.getByRole('heading', { name: 'Ambientes' }))
        .toHaveCount(0)
      expect.soft(new URL(reg.page.url()).pathname).not.toBe('/workspaces')
      // The registered user switcher has no "Gerenciar ambientes".
      await reg.page.getByTestId('workspace-switcher').click()
      await expect
        .soft(reg.page.getByRole('menuitem', { name: 'Gerenciar ambientes' }))
        .toHaveCount(0)
    } finally {
      await reg.context.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
})
