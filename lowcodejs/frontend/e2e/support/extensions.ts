import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { format } from 'node:util'

import { expect } from '@playwright/test'
import type {
  APIRequestContext,
  Locator,
  Page,
  Response,
} from '@playwright/test'

import { API_URL, APP_URL, createField, createTable, ok } from './api'
import { waitHydrated } from './auth'
import { openFromSidebar, waitApi } from './base-ui'
import { MASTER_EMAIL, MASTER_PASSWORD, WS_A, dotenv } from './env'
import { typed } from './narrow'
import { drop } from './rows'
import type { ErrorAllow, ErrorCollector } from './test'

/**
 * Extension helpers (extensions, modules, tools and plugins — docs/USER-FLOWS.md 2.17).
 * Extension on/off and plugin scope are GLOBAL configuration: every spec saves the
 * state with `snapshotExtension` and restores it in the `finally` (other batches depend on
 * `clone-table` enabled, for example).
 */

export type ExtensionDoc = {
  _id: string
  pkg: string
  type: 'PLUGIN' | 'MODULE' | 'TOOL'
  extensionId: string
  name: string
  description?: string | null
  version: string
  author?: string | null
  enabled: boolean
  available: boolean
  tableScope: { mode: 'all' | 'specific' | 'none'; tableIds: Array<string> }
  configRoute?: string | null
}

export async function extensions(
  api: APIRequestContext,
): Promise<Array<ExtensionDoc>> {
  const body = await ok<Array<ExtensionDoc> | { data: Array<ExtensionDoc> }>(
    await api.get('/extensions'),
  )
  if (Array.isArray(body)) return body
  return body.data
}

export async function extension(
  api: APIRequestContext,
  extensionId: string,
): Promise<ExtensionDoc> {
  const ext = (await extensions(api)).find((e) => e.extensionId === extensionId)
  if (!ext) throw new Error(`extensao ${extensionId} nao existe`)
  return ext
}

/** Enables/disables through the API (no screen). */
export async function setEnabled(
  api: APIRequestContext,
  extensionId: string,
  enabled: boolean,
): Promise<void> {
  const ext = await extension(api, extensionId)
  if (ext.enabled !== enabled)
    await ok(
      await api.patch(`/extensions/${ext._id}/toggle`, { data: { enabled } }),
    )
}

/**
 * Saves the extension state and scope; the returned function restores both (call it in the
 * `finally`). Never throws: restoring is best effort, the error goes to stderr.
 */
export async function snapshotExtension(
  api: APIRequestContext,
  extensionId: string,
): Promise<() => Promise<void>> {
  const before = await extension(api, extensionId)
  return async () => {
    try {
      const now = await extension(api, extensionId)
      if (
        before.type === 'PLUGIN' &&
        JSON.stringify(now.tableScope) !== JSON.stringify(before.tableScope)
      ) {
        await api.patch(`/extensions/${before._id}/table-scope`, {
          data: {
            mode: before.tableScope.mode,
            tableIds: before.tableScope.tableIds,
          },
        })
      }
      if (now.enabled !== before.enabled)
        await api.patch(`/extensions/${before._id}/toggle`, {
          data: { enabled: before.enabled },
        })
    } catch (e) {
      process.stderr.write(
        `${format('[extensions] restaurar %s falhou:', extensionId, e)}\n`,
      )
    }
  }
}

/** Enables the extension (plugin: `specific` scope on the given tables). Returns the restorer. */
export async function withExtension(
  api: APIRequestContext,
  extensionId: string,
  tableIds: Array<string> = [],
): Promise<() => Promise<void>> {
  const restore = await snapshotExtension(api, extensionId)
  const ext = await extension(api, extensionId)
  if (!ext.enabled)
    await ok(
      await api.patch(`/extensions/${ext._id}/toggle`, {
        data: { enabled: true },
      }),
    )
  if (tableIds.length) {
    let current: Array<string> = []
    if (ext.tableScope.mode === 'specific') current = ext.tableScope.tableIds
    const ids = [...new Set([...current, ...tableIds])]
    await ok(
      await api.patch(`/extensions/${ext._id}/table-scope`, {
        data: { mode: 'specific', tableIds: ids },
      }),
    )
  }
  return restore
}

/** Opens an area through the sidebar (rule 0.12) starting from the profile. */
export async function openArea(
  page: Page,
  name: string | RegExp,
  testId: string,
): Promise<void> {
  await page.goto('/profile')
  await waitHydrated(page)
  await openFromSidebar(page, name)
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 45_000 })
}

/** Opens the sidebar "Ferramentas" group (link to /tools + "Alternar Ferramentas" button). */
export async function expandTools(page: Page): Promise<void> {
  const sidebar = page.getByTestId('app-sidebar')
  const toggle = sidebar.getByRole('button', { name: 'Alternar Ferramentas' })
  if ((await toggle.count()) === 0) return
  // The button only shows with the mouse over the item (SidebarMenuAction, sidebar.tsx:212).
  await sidebar
    .getByRole('link', { name: 'Ferramentas', exact: true })
    .first()
    .hover()
    .catch(() => undefined)
  const expanded = await toggle.first().getAttribute('aria-expanded')
  // eslint-disable-next-line playwright/no-force-option -- the toggle is still animating after the hover; the click only expands the section
  if (expanded !== 'true') await toggle.first().click({ force: true })
}

/**
 * Noise already reported by EXT-01 (one finding per defect): `view.tsx:388-400` mounts
 * `<TableScopeSheet key={scopeNonce}>` and `<RowAccessConfigSheet key={rowAccessNonce}>` as
 * siblings, both with key 0 -> "Encountered two children with the same key" in the console.
 */
export function allowDupKeyWarning(errors: {
  allow: (r: { kind?: 'console'; text?: RegExp }) => void
}): void {
  errors.allow({
    kind: 'console',
    text: /Encountered two children with the same key/,
  })
}

/**
 * Opens a tool through the sidebar: "Ferramentas" becomes collapsible with the active ones as children
 * (`use-menu-dynamic.tsx:220-240`).
 */
export async function openTool(
  page: Page,
  name: string,
  testId: string,
): Promise<void> {
  await page.goto('/profile')
  await waitHydrated(page)
  const sidebar = page.getByTestId('app-sidebar')
  await expect(sidebar).toBeVisible()
  const link = sidebar.getByRole('link', { name, exact: true }).first()
  // "Ferramentas" only shows once the active extensions load: expanding before that
  // found no toggle and left the submenu closed.
  await expect(async () => {
    await expandTools(page)
    await expect(link).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
  await link.click()
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 45_000 })
}

/**
 * `TableMultiSelect`/`TableCombobox`: the list pages 10 at a time (newest first) and the
 * filter is local. Types the name and, if the option is not loaded, asks for "Carregar mais".
 */
export async function pickTable(
  page: Page,
  input: Locator,
  name: string,
): Promise<void> {
  await input.click()
  await input.fill(name)
  const opt = page
    .getByRole('option', {
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    })
    .first()
  const more = page.getByRole('button', { name: 'Carregar mais' })
  await expect(async () => {
    if (await more.isVisible()) await more.click()
    await expect(opt).toBeVisible({ timeout: 1000 })
  }).toPass()
  await opt.click()
}

/** File downloaded through the screen (browser download) as text. */
export async function downloadText(
  page: Page,
  trigger: () => Promise<unknown>,
): Promise<{ name: string; text: string }> {
  const wait = page.waitForEvent('download', { timeout: 60_000 })
  await trigger()
  const dl = await wait
  const path = await dl.path()
  const { readFileSync } = await import('node:fs')
  return { name: dl.suggestedFilename(), text: readFileSync(path, 'utf8') }
}

/** `<ExtensionCard>` row by `extensionId` (the `data-testid` uses the `_id`). */
export const card = (page: Page, ext: ExtensionDoc): Locator =>
  page.getByTestId(`extension-card-${ext._id}`)

/**
 * Enables the extension and restricts the scope to the given tables; returns the function that
 * restores the original state and scope (call it in the `finally`).
 */
export async function scopeExtension(
  api: APIRequestContext,
  key: string,
  tableIds: Array<string>,
  enabled = true,
): Promise<() => Promise<void>> {
  const before = await extension(api, key)
  if (before.enabled !== enabled)
    await ok(
      await api.patch(`/extensions/${before._id}/toggle`, {
        data: { enabled },
      }),
    )
  const ids = [...new Set([...(before.tableScope.tableIds ?? []), ...tableIds])]
  if (tableIds.length)
    await ok(
      await api.patch(`/extensions/${before._id}/table-scope`, {
        data: { mode: 'specific', tableIds: ids },
      }),
    )
  return async () => {
    const now = await extension(api, key)
    const keep = (now.tableScope.tableIds ?? []).filter(
      (id) => !tableIds.includes(id) || before.tableScope.tableIds.includes(id),
    )
    let mode = before.tableScope.mode
    if (mode === 'specific' && keep.length === 0) mode = 'none'
    let nextTableIds: Array<string> = []
    if (mode === 'specific') nextTableIds = keep
    await api
      .patch(`/extensions/${before._id}/table-scope`, {
        data: { mode, tableIds: nextTableIds },
      })
      .catch(() => null)
    if (now.enabled !== before.enabled)
      await api
        .patch(`/extensions/${before._id}/toggle`, {
          data: { enabled: before.enabled },
        })
        .catch(() => null)
  }
}

export const diagram = (
  user: string,
  rule: string,
): string => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_User" name="${user}"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:userTask>
    <bpmn:businessRuleTask id="Task_Rule" name="${rule.replace(/&/g, '&amp;')}"><bpmn:incoming>F2</bpmn:incoming></bpmn:businessRuleTask>
    <bpmn:sequenceFlow id="F1" sourceRef="StartEvent_1" targetRef="Task_User" />
    <bpmn:sequenceFlow id="F2" sourceRef="Task_User" targetRef="Task_Rule" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="180" y="160" width="36" height="36" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_User_di" bpmnElement="Task_User"><dc:Bounds x="270" y="138" width="100" height="80" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Rule_di" bpmnElement="Task_Rule"><dc:Bounds x="430" y="138" width="100" height="80" /></bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="F1_di" bpmnElement="F1"><di:waypoint x="216" y="178" /><di:waypoint x="270" y="178" /></bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="F2_di" bpmnElement="F2"><di:waypoint x="370" y="178" /><di:waypoint x="430" y="178" /></bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`

/**
 * Editor coverage step: places a new task from the palette when it is on
 * screen (bpmn-js mounts the palette after the diagram).
 */
export async function addTaskFromPalette(
  page: Page,
  canvas: Locator,
): Promise<void> {
  const paletteTask = canvas
    .locator('.djs-palette .entry.bpmn-icon-task')
    .first()
  if (!(await paletteTask.isVisible().catch(() => false))) return
  const box = await canvas.boundingBox()
  await paletteTask.click()
  if (box)
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.75)
  await page.keyboard.press('Escape')
}

/** Deletes the process the test managed to create (`null` when the POST did not happen). */
export async function dropProcess(
  api: APIRequestContext,
  processId: string | null,
): Promise<void> {
  if (!processId) return
  await api.patch(`/tools/bpm-modeler/${processId}/trash`).catch(() => null)
  await api.delete(`/tools/bpm-modeler/${processId}`).catch(() => null)
}

export type Config = {
  apiUrl: string | null
  model: string | null
  documentTypes: Array<unknown>
  apiKeyConfigured: boolean
}

export async function snapshotConfig(
  api: APIRequestContext,
): Promise<() => Promise<void>> {
  const before = await ok<Config>(
    await api.get('/tools/doc-transcription/config'),
  )
  return async () => {
    await api
      .patch('/tools/doc-transcription/config', {
        data: {
          apiUrl: before.apiUrl,
          model: before.model,
          documentTypes: before.documentTypes,
          ...(!before.apiKeyConfigured && { apiKey: null }),
        },
      })
      .catch(() => null)
  }
}

export const RESULT = {
  documentTypeId: 'cnh-e2e',
  documentTypeName: 'CNH E2E',
  fields: [
    { key: 'nome', label: 'Nome', value: 'Fulano E2E', type: 'text' },
    { key: 'ativo', label: 'Ativo', value: true, type: 'boolean' },
    { key: 'obs', label: 'Obs', value: null, type: 'text' },
  ],
  raw: { nome: 'Fulano E2E', ativo: true, obs: null },
}

/** With the environment API (E2E_DOC_TRANSCRIPTION_URL) the result is the real one, not the simulated one. */
export const REAL_API = Boolean(process.env.E2E_DOC_TRANSCRIPTION_URL)

/**
 * Without the real API the submit falls into the handled error and the result comes simulated. The
 * default address (127.0.0.1) hits the destination guard (SSRF) of transcribe.use-case.ts
 * before connecting: the message is the disallowed destination one.
 */
export async function failThenSimulate(
  page: Page,
  send: Locator,
  first: Response,
): Promise<void> {
  if (REAL_API) return
  expect.soft(first.status()).toBeGreaterThanOrEqual(400)
  const errorToast = page
    .locator('[data-sonner-toast][data-type="error"]')
    .first()
  await expect.soft(errorToast).toContainText(/Erro ao transcrever documento/)
  await expect
    .soft(errorToast)
    .toContainText(
      /Não foi possível conectar à API de transcrição\.|A API de transcrição retornou um erro\.|A URL da API não é um destino permitido\./,
    )
  await page.route(/\/tools\/doc-transcription\/transcribe$/, (r) =>
    r.fulfill({ json: RESULT }),
  )
  await send.click()
}

/** The fields of the simulated result (`RESULT`); with the real API the values differ. */
export async function expectSimulatedFields(tool: Locator): Promise<void> {
  if (REAL_API) return
  await expect.soft(tool.getByText('Fulano E2E')).toBeVisible()
  // The value sits in the same span as the field-key Badge ("ativo"), so the element text is "Simativo".
  await expect.soft(tool.getByText(/^Sim\s*ativo$/)).toBeVisible()
  await expect.soft(tool.getByText('Não informado').first()).toBeVisible()
}

export const json = (
  name: string,
  body: unknown,
): { name: string; mimeType: string; buffer: Buffer } => {
  let text = JSON.stringify(body)
  if (typeof body === 'string') text = body
  return { name, mimeType: 'application/json', buffer: Buffer.from(text) }
}

/** The exported JSON without `tableSlug` at any level: the old file format. */
export function stripSlug(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(stripSlug)
  if (o && typeof o === 'object')
    return Object.fromEntries(
      Object.entries(o)
        .filter(([k]) => k !== 'tableSlug')
        .map(([k, v]) => [k, stripSlug(v)]),
    )
  return o
}

/** The CSV separator from the downloaded template header (`;` when it uses `;`). */
export function csvSeparator(header: string): string {
  if (header.includes(';')) return ';'
  return ','
}

export const SYSTEM_DB = dotenv('DB_DATABASE') ?? 'lowcodejs'

/** The source rejected by design: 422 SOURCE_DATA_DRIVER_UNSUPPORTED. */
export async function isUnsupportedSource(r: Response): Promise<boolean> {
  if (r.ok()) return false
  const body = typed<{ code?: string }>(await r.json().catch(() => ({})))
  return body.code === 'SOURCE_DATA_DRIVER_UNSUPPORTED'
}

/**
 * Installation with the data tables on Postgres: the importer only reads a Mongo source, and the
 * installation itself is the source here. The rejection is by design (422 with a clear message);
 * the rest of the flow cannot run against this source, and the caller skips from there.
 */
export async function expectUnsupportedSource(
  page: Page,
  errors: ErrorCollector,
  r: Response,
  unsupported: boolean,
): Promise<void> {
  if (!unsupported) return
  errors.allow({
    kind: 'http',
    status: 422,
    url: /\/installation-import\/connections$/,
  })
  errors.allow({ kind: 'toast-error', text: /só lê origens no MongoDB/ })
  expect.soft(r.status()).toBe(422)
  await expect
    .soft(
      page.locator('[data-sonner-toast][data-type="error"]', {
        hasText: 'só lê origens no MongoDB',
      }),
    )
    .toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
}

/**
 * The installation splits system and data: when the connection without the data database is rejected, tries
 * again with it. Returns the response that counts.
 */
export async function retryWithDataDatabase(
  page: Page,
  errors: ErrorAllow,
  first: Response,
): Promise<Response> {
  if (first.ok()) return first
  errors.allow({
    kind: 'http',
    status: first.status(),
    url: /\/installation-import\/connections$/,
  })
  errors.allow({ kind: 'toast-error', text: /Não foi possível conectar/ })
  await page.getByLabel(/Banco de dados dinâmicos/).fill(`${SYSTEM_DB}_data`)
  const res = waitApi(
    page,
    'POST',
    /\/tools\/installation-import\/connections$/,
    60_000,
  )
  await page.getByRole('button', { name: 'Testar e salvar' }).click()
  return res
}

/**
 * Map dropdown values: sheet with Cancelar and Salvar. The caller already measured the
 * button's presence in an `expect.soft`; without it, there is no sheet to exercise.
 */
export async function mapDropdownValues(
  page: Page,
  mapValues: Locator,
): Promise<void> {
  if (!(await mapValues.isVisible().catch(() => false))) return
  await mapValues.click()
  const sheet = page.getByRole('dialog', { name: /Mapear valores · / })
  await expect(sheet).toBeVisible()
  await expect
    .soft(sheet)
    .toContainText(
      'Os identificadores de opção são diferentes entre instalações.',
    )
  await sheet.getByRole('button', { name: 'Cancelar' }).click()
  await expect.soft(sheet).toBeHidden()
  await mapValues.click()
  await expect(sheet).toBeVisible()
  const fechado = sheet.getByRole('combobox').nth(1)
  if (await fechado.isVisible().catch(() => false)) {
    await fechado.click()
    await page.getByRole('option', { name: 'Encerrado' }).click()
  }
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  await expect.soft(sheet).toBeHidden()
}

/**
 * With the "Salas" table created by the test, the app comes in as "Salas 2" and the dialog lists the
 * renaming. Without it (the API rejected), there is no guaranteed collision to check.
 */
export async function expectCollisionRenamed(
  dlg: Locator,
  collision: { slug: string } | null,
): Promise<void> {
  if (!collision) return
  await expect
    .soft(dlg)
    .toContainText('Renomeadas para não sobrescrever o que já existia:')
  await expect.soft(dlg).toContainText(/Salas - Salas → Salas - Salas \d/)
}

/** Slug that `GET /e/core/repository/catalog` reads in the default workspace. */
export const CATALOG_SLUG = 'apps'

/** The fields of `backend/database/remodels/create-repository-apps-table.ts`. */
export const CATALOG_FIELDS = [
  { name: 'Nome', type: 'TEXT_SHORT' },
  { name: 'Descrição', type: 'TEXT_LONG' },
  { name: 'Categoria', type: 'TEXT_SHORT' },
  { name: 'Versão', type: 'TEXT_SHORT' },
  { name: 'Tabelas', type: 'TEXT_LONG' },
  { name: 'Arquivo', type: 'FILE' },
  { name: 'Autor', type: 'USER' },
]

// support/ -> e2e/ -> frontend/ -> repo root: the script lives in the root `backend/`, not in `frontend/backend/`.
export const SEED_SCRIPT = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'backend',
  'scripts',
  'seed-repository-apps.mjs',
)

/**
 * Local MOD-02 catalog (TASKS 4.23): the API itself publishes the `apps` table,
 * seeded by the real catalog script, and the Setting points to it. The API
 * reads the catalog from 127.0.0.1 only with `REPOSITORY_ALLOW_PRIVATE_ENDPOINT=true`
 * (the CI job turns it on; `docs/ENV.md`). Returns the restorer.
 */
export async function publishLocalCatalog(
  api: APIRequestContext,
): Promise<() => Promise<void>> {
  const before = await ok<{
    REPOSITORY_URL?: string | null
    REPOSITORY_CATALOG_PUBLISHED?: boolean
  }>(await api.get('/setting'))
  // Leftover from a run that crashed before the restorer.
  await drop(api, CATALOG_SLUG)
  const table = await createTable(api, 'Apps')
  expect(table.slug).toBe(CATALOG_SLUG)
  // A new table is born with the default "Nome" field (tables/create/create.use-case.ts),
  // so creating it again returns 409 FIELD_ALREADY_EXIST; only the missing ones are created.
  const born = new Set(table.fields.map((f) => f.slug))
  for (const field of CATALOG_FIELDS) {
    if (field.name === 'Nome' && born.has('nome')) continue
    await createField(api, CATALOG_SLUG, field)
  }

  const restoreTools = await withExtension(api, 'tables-import-export')
  try {
    execFileSync(
      process.execPath,
      [
        SEED_SCRIPT,
        '--url',
        API_URL,
        '--email',
        MASTER_EMAIL,
        '--origin',
        APP_URL,
        '--workspace',
        WS_A,
        '--only',
        'room-booking,accounts-payable',
      ],
      {
        env: { ...process.env, LOWCODEJS_PASSWORD: MASTER_PASSWORD },
        stdio: 'pipe',
      },
    )
  } finally {
    await restoreTools()
  }

  // `localhost` does not pass the Setting validator `url()` (no TLD); the IP does.
  const central = new URL(API_URL)
  if (central.hostname === 'localhost') central.hostname = '127.0.0.1'
  await ok(
    await api.put('/setting', {
      // The central only answers `/catalog` with the flag on (F7-08): off, 404
      // REPOSITORY_CATALOG_NOT_PUBLISHED, and the screen shows "Catálogo indisponível".
      data: {
        REPOSITORY_ENABLED: true,
        REPOSITORY_URL: central.origin,
        REPOSITORY_CATALOG_PUBLISHED: true,
      },
    }),
  )

  return async () => {
    let url = 'https://api.net.lowcodejs.org'
    if (before.REPOSITORY_URL) url = before.REPOSITORY_URL
    await api
      .put('/setting', {
        data: {
          REPOSITORY_URL: url,
          REPOSITORY_CATALOG_PUBLISHED:
            before.REPOSITORY_CATALOG_PUBLISHED ?? false,
        },
      })
      .catch(() => null)
    await drop(api, CATALOG_SLUG)
  }
}

export type CloneResult = {
  slug: string
  tables?: Array<{ slug: string; tableId?: string; _id?: string }>
}

/** The slug of the copy the POST created; if rejected, none. */
export async function clonedSlugs(res: Response): Promise<Array<string>> {
  if (!res.ok()) return []
  return [typed<CloneResult>(await res.json()).slug]
}

/** The scope label on the card: singular with one table. */
export function selectedTablesLabel(n: number): string {
  if (n === 1) return '1 tabela selecionada'
  return `${n} tabelas selecionadas`
}

/** Enables the extension through the card when it is disabled (the test starts with it enabled). */
export async function setOn(
  page: Page,
  ext: Pick<ExtensionDoc, '_id' | 'enabled'>,
): Promise<void> {
  if (ext.enabled) return
  await page.getByTestId(`extension-toggle-${ext._id}`).click()
  await expect(
    page
      .locator('[data-sonner-toast]', { hasText: 'Extensão ativada' })
      .first(),
  ).toBeVisible()
}
