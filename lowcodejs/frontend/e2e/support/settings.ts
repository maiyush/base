import type {
  APIRequestContext,
  Locator,
  Page,
  Response,
} from '@playwright/test'

import { statePath } from './actors'
import { api, archiveWorkspace, createTempWorkspace } from './admin'
import type { WorkspaceDoc } from './admin'
import { ok } from './api'
import { allowShellDups, expectToast, sidebarItem, waitApi } from './base-ui'
import { trackCoverageGaps } from './coverage-gaps'
import type { DRIVER } from './env'
import { typed } from './narrow'
import { setWorkspaceCookie } from './session'
import { expect, test } from './test'
import type { ErrorAllow } from './test'

/**
 * The settings screen helpers of `admin-settings*.spec.ts` (script section 2.8).
 *
 * The Setting is per workspace (`updateCurrent` writes to the current workspace's setting): every
 * edit runs in a DISPOSABLE workspace (cookie only in this context), so as not to touch pagination,
 * name, logos or storage of `ambiente-e2e` while other agents test. Even so each test
 * restores the original values in the finally, and the workspace is archived at the end.
 */

type SettingsState = {
  readonly ws: WorkspaceDoc
  /** API as master inside `ws`. */
  readonly W: APIRequestContext
  /** The setting as it was before the spec. */
  readonly original: Record<string, unknown>
}

const RESTORE_KEYS = [
  'SYSTEM_NAME',
  'SYSTEM_DESCRIPTION',
  'LOCALE',
  'FILE_UPLOAD_MAX_SIZE',
  'FILE_UPLOAD_MAX_FILES_PER_UPLOAD',
  'PAGINATION_PER_PAGE',
  'AI_ASSISTANT_ENABLED',
  'CHAT_HISTORY_ENABLED',
  'AUDIT_LOG_ACTIONS',
  'AI_LLM_PROVIDER',
  'LLM_MODEL',
  'REPOSITORY_ENABLED',
  'REPOSITORY_URL',
  'STORAGE_DRIVER',
] as const

/** The disposable workspace of a settings spec, filled by its `beforeAll`. */
export class SettingsWorkspace {
  private state: SettingsState | null = null

  /**
   * Registers the spec hooks (master session, disposable workspace, coverage
   * tracking, restore and archive at the end) and returns the workspace the
   * tests read once `beforeAll` ran.
   */
  static register(): SettingsWorkspace {
    const env = new SettingsWorkspace()

    test.use({ storageState: statePath('master') })

    test.beforeAll(async () => {
      const master = await api('master')
      const ws = await createTempWorkspace(master, 'e2e-set')
      await master.dispose()
      const W = await api('master', ws.slug)
      const original = await ok<Record<string, unknown>>(
        await W.get('/setting'),
      )
      env.state = { ws, W, original }
    })

    test.beforeEach(async ({ errors, page, context }) => {
      // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
      errors.allow({
        kind: 'console',
        text: /WebSocket connection to .* failed/,
      })
      await trackCoverageGaps(page)
      allowShellDups(errors)
      await setWorkspaceCookie(context, env.ws.slug)
    })

    test.afterAll(async () => {
      await env.restore()
      await env.W.dispose()
      const master = await api('master')
      await archiveWorkspace(master, env.ws._id)
      await master.dispose()
    })

    return env
  }

  private ready(): SettingsState {
    if (this.state === null)
      throw new Error('workspace descartavel das configuracoes ausente')
    return this.state
  }

  get ws(): WorkspaceDoc {
    return this.ready().ws
  }

  get W(): APIRequestContext {
    return this.ready().W
  }

  /** Puts back the setting values the spec found. */
  async restore(): Promise<void> {
    const { original, W } = this.ready()
    const body: Record<string, unknown> = {}
    for (const k of RESTORE_KEYS)
      if (original[k] !== undefined && original[k] !== null)
        body[k] = original[k]
    if (Array.isArray(original.FILE_UPLOAD_ACCEPTED))
      body.FILE_UPLOAD_ACCEPTED = original.FILE_UPLOAD_ACCEPTED.join(';')
    body.MODEL_CLONE_TABLES = []
    await W.put('/setting', { data: body }).catch(() => null)
  }
}

export async function openSettings(page: Page): Promise<void> {
  await page.goto('/tables')
  await sidebarItem(page, 'Configurações').first().click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByTestId('settings-page')).toBeVisible()
}

// Each card edits on its own: "Editar" in the header, Salvar/Cancelar in the footer.
type CardId =
  | 'system-name'
  | 'language'
  | 'paging'
  | 'clone-template'
  | 'logos'
  | 'login-background'
  | 'storage'
  | 'upload'
  | 'ai-assistant'
  | 'repository'
  | 'email'
  | 'audit-log'

export async function edit(page: Page, id: CardId): Promise<Locator> {
  await page.getByTestId(`settings-${id}-edit-btn`).click()
  const form = page.getByTestId(`settings-${id}-form`)
  await expect(form).toBeVisible()
  return form
}

/** The label of the data tables database on screen, by the suite driver. */
export const DRIVER_LABEL = {
  mongo: 'MongoDB',
  postgres: 'PostgreSQL',
} satisfies Record<typeof DRIVER, string>

/** The other driver, for the PUT that tries to switch the database. */
export const OTHER_DRIVER = {
  mongo: 'postgres',
  postgres: 'mongo',
} satisfies Record<typeof DRIVER, typeof DRIVER>

// Only one card edits at a time: the Salvar/Cancelar on screen is its own.
export function saveBtn(page: Page): Locator {
  return page.locator('[data-testid^="settings-"][data-testid$="-save-btn"]')
}

export function cancelBtn(page: Page): Locator {
  return page.locator('[data-testid^="settings-"][data-testid$="-cancel-btn"]')
}

/**
 * Finding: the backend requires a TLD (`vine.url()`) and rejects the MCP on localhost. The caller
 * measures the rejection in an `expect.soft`; once rejected, here it switches to URLs with a TLD and saves
 * again. Returns the saved body and the MCP URL that remained.
 */
export async function settleMcpSave(
  page: Page,
  form: Locator,
  errors: ErrorAllow,
  probe: Response,
): Promise<{ body: Record<string, unknown>; mcp: string }> {
  if (probe.status() < 300)
    return {
      body: typed<Record<string, unknown>>(probe.request().postDataJSON()),
      mcp: 'http://localhost:3001/mcp',
    }
  const mcp = 'https://mcp.e2e.test/mcp'
  errors.allow({ kind: 'http', status: 422, url: /\/setting$/ })
  errors.allow({ kind: 'console', text: /status of 422/ })
  await form.getByLabel('URL do Servidor MCP', { exact: true }).fill(mcp)
  await form
    .getByLabel('URL da API (MCP)', { exact: true })
    .fill('https://api.e2e.test')
  return { body: await save(page), mcp }
}

export async function save(page: Page): Promise<Record<string, unknown>> {
  const put = waitApi(page, 'PUT', /^\/setting$/)
  await saveBtn(page).click()
  const r = await put
  expect(r.status(), await r.text()).toBeLessThan(300)
  await expectToast(page, 'success', 'Configurações atualizadas')
  await expect
    .soft(saveBtn(page), 'cartao seguiu em edicao depois de salvar')
    .toHaveCount(0)
  return typed<Record<string, unknown>>(r.request().postDataJSON())
}

export function card(page: Page, title: string): Locator {
  return page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(title, { exact: true }) })
    .first()
}
