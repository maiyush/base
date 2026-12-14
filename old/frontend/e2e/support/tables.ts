import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect } from '@playwright/test'
import type {
  APIRequestContext,
  APIResponse,
  Browser,
  Locator,
  Page,
  Response,
} from '@playwright/test'
import ExcelJS from 'exceljs'

import { statePath } from './actors'
import type { ActorKey } from './actors'
import { createField, createTable, getTable, ok } from './api'
import type { FieldDoc, TableDoc } from './api'
import { waitHydrated } from './auth'
import {
  choose,
  expectToast,
  nextFrame,
  solveCaptcha,
  waitApi,
} from './base-ui'
import { uniq } from './env'
import { FILES_DIR } from './files'
import { typed } from './narrow'

/**
 * Table helpers (tables, fields, methods, import). Everything that creates data creates it
 * with a unique name and returns the slug for the spec `finally` to delete.
 */

/** Valid table name (TABLE_NAME_REGEX: letters, digits, space, `-`, `_`; up to 40). */
export const tableName = (prefix = 'E2E C'): string =>
  uniq(`${prefix} `).slice(0, 40)

export const slugOf = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Trigger of the field form "Tipo" Select. */
export const typeTrigger = (page: Page): Locator =>
  page.getByTestId('table-field-type-select').getByRole('combobox')

/** Trigger of the field form "Formato" Select. */
export const formatTrigger = (page: Page): Locator =>
  page.getByTestId('table-field-format-select').getByRole('combobox')

/** Disposable table (LIST) with optional extra fields. */
export async function scratchTable(
  api: APIRequestContext,
  prefix = 'E2E C',
  fields: Array<Record<string, unknown>> = [],
  style = 'LIST',
): Promise<TableDoc> {
  const t = await createTable(api, tableName(prefix), style)
  // Same default as the create field screen: visible on list/form/detail (PUBLIC).
  const pub = { kind: 'PUBLIC', group: null }
  // A failure after `createTable`: the caller never gets the slug, so the
  // table would be orphaned and leak into the other specs.
  try {
    for (const f of fields)
      await createField(api, t.slug, {
        permissions: { list: pub, form: pub, detail: pub },
        ...f,
      })
    return await getTable(api, t.slug)
  } catch (error) {
    await dropTable(api, t.slug)
    throw error
  }
}

/** Trash + permanent deletion (idempotent, ignores 404). */
export async function dropTable(
  api: APIRequestContext,
  slug: string | undefined | null,
): Promise<void> {
  if (!slug) return
  await api.patch(`/tables/${slug}/archive`).catch(() => null)
  await api.delete(`/tables/${slug}`).catch(() => null)
}

/** Deletes every table whose name starts with the prefix (cleanup of the spec own leftovers). */
export async function dropTablesNamed(
  api: APIRequestContext,
  name: string,
): Promise<void> {
  for (const trashed of [false, true]) {
    const res = await api.get('/tables/paginated', {
      params: {
        page: 1,
        perPage: 50,
        name,
        ...(trashed && { trashed: 'true' }),
      },
    })
    if (!res.ok()) continue
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const t of body.data.filter((x) => x.name.startsWith(name)))
      await dropTable(api, t.slug)
  }
}

export async function fieldBySlug(
  api: APIRequestContext,
  table: string,
  slug: string,
): Promise<FieldDoc | undefined> {
  const t = await getTable(api, table)
  return t.fields.find((f) => f.slug === slug)
}

/** Opens the table "Configuracao" menu (waits for it to leave `pending`). */
export async function openConfigMenu(page: Page): Promise<Locator> {
  const btn = page.getByRole('button', { name: 'Configuração', exact: true })
  await expect(btn).toBeEnabled({ timeout: 20_000 })
  await btn.click()
  const menu = page.getByTestId('table-config-dropdown')
  await expect(menu).toBeVisible()
  return menu
}

/** Clicks an item of the "Configuracao" menu (or of a submenu). */
export async function configItem(
  page: Page,
  name: string | RegExp,
  submenu?: string | RegExp,
): Promise<void> {
  await openConfigMenu(page)
  if (submenu) {
    const sub = page
      .getByRole('menuitem', {
        name: submenu,
        exact: typeof submenu === 'string',
      })
      .first()
    await sub.hover()
    await sub.click().catch(() => null)
  }
  await page
    .getByRole('menuitem', { name, exact: typeof name === 'string' })
    .last()
    .click()
}

/** Opens the table listing and waits for the header. */
export async function openTable(
  page: Page,
  slug: string,
  query = '',
): Promise<void> {
  await page.goto(`/tables/${slug}${query}`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
}

/** A "Você foi atribuído ao card" notification for `userId`, through its own kanban board. */
export async function makeKanbanBoard(
  a: APIRequestContext,
  name: string,
): Promise<{ slug: string; titleSlug: string; userSlug: string }> {
  const r = await ok<{ tableId: string; slug: string }>(
    await a.post('/tools/clone-table', {
      data: { baseTableId: 'KANBAN_TEMPLATE', name },
    }),
  )
  const t = await ok<{
    fields: Array<{
      slug: string
      type: string
      native?: boolean
      format?: string | null
      required?: boolean
      dropdown?: Array<{ id: string }>
    }>
  }>(await a.get(`/tables/${r.slug}`))
  const user = t.fields.find((f) => f.type === 'USER' && !f.native)
  const title = t.fields.find((f) => f.type === 'TEXT_SHORT' && !f.native)
  if (!user || !title) throw new Error('modelo kanban sem campo USER/texto')
  return { slug: r.slug, titleSlug: title.slug, userSlug: user.slug }
}

export async function trashTable(
  a: APIRequestContext,
  slug: string,
): Promise<void> {
  await a.patch(`/tables/${slug}/archive`).catch(() => null)
  await a.delete(`/tables/${slug}`).catch(() => null)
}

/**
 * Closes the chat with "Fechar chat" when the click reaches it; covered by the Sheet X
 * (finding measured by the caller), closes with Esc.
 */
export async function closeChat(
  page: Page,
  closeButton: Locator,
  reachable: boolean,
): Promise<void> {
  if (reachable) await closeButton.click()
  else await page.keyboard.press('Escape')
}

/**
 * If the clone with a repeated name went through (the caller already measured the 409 in an `expect.soft`),
 * deletes the copy (never e2e-alvo) and goes back to the form with the chosen template.
 */
export async function undoUnexpectedClone(
  page: Page,
  api: APIRequestContext,
  model: Locator,
  res: Response,
): Promise<void> {
  if (res.status() >= 300) return
  const dup = typed<{ slug: string }>(await res.json()).slug
  if (dup !== 'e2e-alvo') await dropTable(api, dup)
  await page.goto('/tables/clone')
  await waitHydrated(page)
  await choose(page, model, 'Kanban')
}

export async function openClone(page: Page): Promise<void> {
  await page.goto('/tables/new')
  await waitHydrated(page)
  await page.getByTestId('new-table-use-model-card').click()
  await expect(page).toHaveURL(/\/tables\/clone$/)
  await expect(page.getByTestId('clone-table-form')).toBeVisible({
    timeout: 30_000,
  })
}

export type P = Page

export const binding = (page: P, label: string): Locator =>
  page
    .getByTestId('field-permission-binding')
    .filter({ has: page.getByText(label, { exact: true }) })
    .getByRole('combobox')

export async function pickBinding(
  page: P,
  label: string,
  option: RegExp,
): Promise<void> {
  await binding(page, label).click()
  await page.getByRole('option', { name: option }).first().click()
}

export const presetTrigger = (page: P): Locator =>
  page
    .getByText('Modelo de colaboração', { exact: true })
    .locator('xpath=..')
    .getByRole('combobox')

export async function openDetail(page: P, slug: string): Promise<void> {
  await page.goto(`/tables/${slug}/detail`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-view')).toBeVisible({
    timeout: 30_000,
  })
}

export async function openCreate(page: Page): Promise<void> {
  await page.goto('/tables')
  await waitHydrated(page)
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('create-table-btn').click()
  await expect(page).toHaveURL(/\/tables\/new$/)
  await expect(page.getByTestId('new-table-page')).toBeVisible()
  await page.getByTestId('new-table-create-card').click()
  await expect(page).toHaveURL(/\/tables\/new\/blank$/)
  await expect(page.getByTestId('create-table-form')).toBeVisible()
}

export const GROUP = 'Itens E2E'

export const groupSheet = (page: P): Locator =>
  page.getByRole('dialog', { name: `Gerenciar campos - ${GROUP}` })

export async function groupMenu(page: P, item: string | RegExp): Promise<void> {
  await openConfigMenu(page)
  await page
    .getByRole('menuitem', { name: new RegExp(`^Gerenciar\\s*${GROUP}$`) })
    .hover()
  // Inside the group submenu: the main menu also has "Novo campo" (without ?group).
  await page
    .locator('[data-slot="dropdown-menu-sub-content"]')
    .getByRole('menuitem', { name: item, exact: typeof item === 'string' })
    .first()
    .click()
}

/**
 * "Salvar ordem" only shows when the drag changed the order; if changed, saves and checks the PUT
 * and the toast.
 */
export async function saveGroupOrder(page: P, slug: string): Promise<void> {
  const saveOrder = groupSheet(page).getByRole('button', {
    name: 'Salvar ordem',
  })
  if (!(await saveOrder.isVisible())) return
  const so = waitApi(page, 'PUT', new RegExp(`/tables/${slug}$`))
  await saveOrder.click()
  expect.soft((await so).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Ordem atualizada com sucesso')
}

export async function childField(
  page: P,
  slug: string,
  title: string,
  showInParent: boolean,
): Promise<void> {
  await openTable(page, slug)
  await groupMenu(page, 'Novo campo')
  await expect(page).toHaveURL(/field\/new\?group=itens-e2e/)
  // In a group context the type selector leaves out Grupo de campos, Reação, Avaliação and Relacionamento.
  const type = page.getByTestId('table-field-type-select').getByRole('combobox')
  await type.click()
  for (const blocked of [
    'Grupo de campos',
    'Reação',
    'Avaliação',
    'Relacionamento',
  ])
    await expect
      .soft(
        page.getByRole('option', { name: blocked, exact: true }),
        `${blocked} oferecido no grupo`,
      )
      .toHaveCount(0)
  await page.getByRole('option', { name: 'Texto curto', exact: true }).click()
  await page.getByLabel(/^Título exibido/).fill(title)
  await choose(
    page,
    page.getByTestId('table-field-format-select').getByRole('combobox'),
    'Alfanumérico',
  )
  const parent = page.getByRole('switch', {
    name: 'Exibir na listagem geral da lista',
  })
  await expect.soft(parent).toBeVisible()
  if (showInParent) await parent.click()
  const post = waitApi(
    page,
    'POST',
    new RegExp(`/tables/${slug}/groups/itens-e2e/fields$`),
  )
  await page.getByTestId('create-field-submit-btn').click()
  expect((await post).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Campo criado')
}

export type Field = Omit<FieldDoc, 'relationship'> & {
  relationship?: {
    order?: string
    onDelete?: string
    max?: number
    labelSeparator?: string
    mirror?: { multiple?: boolean } | null
  } | null
  permissions?: { detail?: { kind?: string } }
} & Record<string, unknown>

export async function openFieldCreate(
  page: P,
  slug: string,
  qs = '',
): Promise<void> {
  await page.goto(`/tables/${slug}/field/new${qs}`)
  await waitHydrated(page)
  await expect(page.getByTestId('create-field-form')).toBeVisible({
    timeout: 30_000,
  })
}

export const sw = (page: P, name: string | RegExp): Locator =>
  page.getByRole('switch', { name })

export async function base(
  page: P,
  title: string,
  type: string,
): Promise<void> {
  await page.getByLabel(/^Título exibido/).fill(title)
  await choose(page, typeTrigger(page), type)
}

export async function submit(page: P, slug: string): Promise<Field> {
  const res = waitApi(
    page,
    'POST',
    new RegExp(`/tables/${slug}/(groups/[^/]+/)?fields$`),
  )
  await page.getByTestId('create-field-submit-btn').click()
  const r = await res
  expect(r.status(), await r.text().catch(() => '')).toBeLessThan(300)
  await expectToast(page, 'success', 'Campo criado')
  await expect(page).toHaveURL(new RegExp(`/tables/${slug}(\\?|$)`))
  return typed<Field>(await r.json())
}

/**
 * If the repeated slug was accepted (the caller already measured the 409 in an `expect.soft`), the screen
 * went back to the detail: reopens editing so the rest of the flow continues.
 */
export async function backToEditIfSaved(
  page: Page,
  res: Response,
): Promise<void> {
  if (res.status() < 300) await page.getByTestId('field-edit-btn').click()
}

export async function openField(
  page: P,
  slug: string,
  id: string,
  qs = '',
): Promise<void> {
  await page.goto(`/tables/${slug}/field/${id}${qs}`)
  await waitHydrated(page)
  await expect(page.getByTestId('field-detail-page')).toBeVisible({
    timeout: 30_000,
  })
}

export const sheet = (page: P): Locator =>
  page.getByRole('dialog', { name: 'Gerenciar campos' })

export const item = (page: P, label: string): Locator =>
  sheet(page)
    .locator('div')
    .filter({ has: page.getByRole('button', { name: 'Arrastar campo' }) })
    .filter({ hasText: label })
    .last()

export async function openSheet(page: P): Promise<void> {
  await configItem(page, 'Gerenciar', 'Gerenciar campos')
  await expect(sheet(page)).toBeVisible()
}

/** Drags by the handle with the mouse (dnd-kit PointerSensor), in steps. */
export async function dragUp(
  page: P,
  handle: Locator,
  target: Locator,
): Promise<void> {
  const a = await handle.boundingBox()
  const b = await target.boundingBox()
  if (!a || !b) throw new Error('alca ou alvo sem caixa')
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 10, {
    steps: 5,
  })
  await page.mouse.move(b.x + b.width / 2, b.y + 2, { steps: 15 })
  // One painted frame lets dnd-kit commit the `over` target before the drop.
  await nextFrame(page)
  await page.mouse.up()
}

export const headers = async (page: P): Promise<Array<string>> =>
  (await page.getByRole('columnheader').allInnerTexts())
    .map((t) => t.trim())
    .filter(Boolean)

/** With the sheet open the list is aria-hidden: closes, reads the headers (without F5) and reopens. */
export async function headersBehindSheet(page: P): Promise<Array<string>> {
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toBeHidden()
  const h = await headers(page)
  await openSheet(page)
  return h
}

/** planilha.xlsx: 2 sheets; on the 2nd the header is on row 2; Cidade repeats (dropdown), Alvo matches the target table. */
export async function makeXlsx(name: string): Promise<string> {
  mkdirSync(FILES_DIR, { recursive: true })
  const wb = new ExcelJS.Workbook()
  const resumo = wb.addWorksheet('Resumo')
  resumo.addRow(['Resumo da planilha'])
  resumo.addRow(['gerado pelo E2E'])
  const dataValue = wb.addWorksheet('Dados')
  dataValue.addRow(['Relatório de clientes E2E'])
  dataValue.addRow([
    'Nome',
    'Cidade',
    'Tags',
    'Alvo',
    'Fornecedor',
    'Data',
    'Ignorar',
  ])
  const cidades = ['SP', 'sp', 'RJ', 'Rio']
  for (let i = 1; i <= 10; i++) {
    let data
    if (i === 4 || i === 9) data = 'data-ruim'
    else data = `${String(i).padStart(2, '0')}/03/2026`
    let alvo = `Alvo Faltante ${i}`
    if (i <= 7) alvo = `Alvo ${(i % 3) + 1}`
    dataValue.addRow([
      `Cliente ${i}`,
      cidades[i % 4],
      ['novo', 'vip;novo'][i % 2],
      alvo,
      `Forn ${i % 3}`,
      data,
      `x${i}`,
    ])
  }
  const path = join(FILES_DIR, `${name}.xlsx`)
  await wb.xlsx.writeFile(path)
  return path
}

export async function openImport(page: P): Promise<void> {
  await page.goto('/tables/new')
  await waitHydrated(page)
  await page.getByTestId('new-table-from-file-card').click()
  await expect(page).toHaveURL(/\/tables\/import-file$/)
  await expect(page.getByTestId('file-import-page')).toBeVisible({
    timeout: 30_000,
  })
}

export const next = (page: P): Locator =>
  page.getByTestId('file-import-next-btn')

export const pick = (page: P): Locator =>
  page.getByTestId('file-import-dropzone-root').locator('input[type="file"]')

export const col = (page: P, i: number): Locator =>
  page.getByTestId(`file-import-column-select-${i}`)

export const panel = (page: P): Locator =>
  page.getByTestId('file-import-column-panel')

export async function setType(page: P, type: string): Promise<void> {
  await choose(
    page,
    panel(page).getByTestId('table-field-type-select').getByRole('combobox'),
    type,
  )
}

export async function uploadAndAnalyze(page: P, path: string): Promise<void> {
  await pick(page).setInputFiles(path)
  await expect(page.getByTestId('file-import-selected-file')).toBeVisible()
  const up = waitApi(page, 'POST', /\/tables\/imports\/file$/, 60_000)
  const an = waitApi(page, 'POST', /\/tables\/imports\/[^/]+\/analyze$/, 60_000)
  await next(page).click()
  expect((await up).status()).toBeLessThan(300)
  expect((await an).status()).toBeLessThan(300)
  await expect(page.getByTestId('file-import-step-name')).toBeVisible({
    timeout: 30_000,
  })
}

export function yamlFile(name: string, body: string): string {
  mkdirSync(FILES_DIR, { recursive: true })
  const path = join(FILES_DIR, `${name}.yaml`)
  writeFileSync(path, body)
  return path
}

export async function openSchema(page: P): Promise<void> {
  await page.goto('/tables/new')
  await waitHydrated(page)
  await page.getByTestId('new-table-schema-import-card').click()
  await expect(page).toHaveURL(/\/tables\/schema-import$/)
  await expect(
    page.getByRole('heading', { name: 'Importar Schema', level: 1 }),
  ).toBeVisible({ timeout: 30_000 })
}

export const importBtn = (page: P): Locator =>
  page.getByRole('button', { name: /^(Importar Schema|Importando…)$/ })

export async function loadYaml(page: P, path: string): Promise<void> {
  await page.locator('input[type="file"][accept*=".yaml"]').setInputFiles(path)
}

export async function openList(page: Page, qs = ''): Promise<void> {
  await page.goto(`/tables${qs}`)
  await waitHydrated(page)
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
}

export async function monacoReady(page: P): Promise<void> {
  await expect(page.locator('.monaco-editor').first()).toBeVisible({
    timeout: 40_000,
  })
}

export async function typeInMonaco(page: P, code: string): Promise<void> {
  const editor = page.locator('.monaco-editor').first()
  await editor.click()
  await expect(editor).toHaveClass(/\bfocused\b/)
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  // Paste, not insertText: Monaco's native EditContext treats inserted text as typing, so
  // auto-indent and auto-closing brackets mangled the code. A paste goes in verbatim.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((c) => navigator.clipboard.writeText(c), code)
  await page.keyboard.press('Control+V')
  // The paste reads the clipboard asynchronously: keys sent before it lands go elsewhere.
  await expect
    .poll(() => monacoText(page))
    .toContain(code.trim().split('\n')[0])
}

export const monacoText = async (page: P): Promise<string> =>
  (
    await page.locator('.monaco-editor .view-lines').first().innerText()
  ).replace(/\u00a0/g, ' ')

/** Writes the value through the Monaco model (editor onChange -> form value). */
export async function setMonaco(page: P, code: string): Promise<void> {
  const done = await page.evaluate((c) => {
    const m = window.monaco
    const eds = m?.editor.getEditors() ?? []
    const ed = eds.at(-1)
    if (!ed) return false
    ed.setValue(c)
    // setValue does not focus: without this the next keystrokes go to the last clicked tab.
    ed.focus()
    return true
  }, code)
  if (!done) await typeInMonaco(page, code)
}

export type Action =
  | 'VIEW_ROW'
  | 'CREATE_ROW'
  | 'UPDATE_ROW_ALHEIO'
  | 'REMOVE_ROW'
  | 'CREATE_FIELD'
  | 'UPDATE_TABLE'

export type Access = 'ALLOW' | 'DENY'

export const FAKE_ID = '0123456789abcdef01234567'

export const MEMBERS_SLUG = 'e2e-membros'

export type Probe = { status: number; code?: string; access: Access }

export const toAccess = (status: number, code?: string): Access => {
  if (status === 403 || status === 401) return 'DENY'
  // A table the account cannot reach answers 404 TABLE_NOT_FOUND, the same as a missing slug
  // (baadd5d2c, TASKS 1.28, backend.md 4.6): it is a denial, not an allowance.
  if (status === 404 && code === 'TABLE_NOT_FOUND') return 'DENY'
  return 'ALLOW'
}

export async function probe(
  api: APIRequestContext,
  masterApi: APIRequestContext,
  masterRow: string,
): Promise<Partial<Record<Action, Probe>>> {
  const out: Partial<Record<Action, Probe>> = {}
  const rec = async (a: Action, res: APIResponse): Promise<number> => {
    const body = typed<{ code?: string }>(await res.json().catch(() => ({})))
    out[a] = {
      status: res.status(),
      code: body.code,
      access: toAccess(res.status(), body.code),
    }
    return res.status()
  }
  await rec(
    'VIEW_ROW',
    await api.get(`/tables/${MEMBERS_SLUG}/rows/paginated`, {
      params: { page: 1, perPage: 5 },
    }),
  )
  const created = await api.post(`/tables/${MEMBERS_SLUG}/rows`, {
    data: { nome: '' },
  })
  if ((await rec('CREATE_ROW', created)) < 300) {
    const id = typed<{ _id?: string }>(await created.json())._id
    if (id) {
      await masterApi.patch(`/tables/${MEMBERS_SLUG}/rows/${id}/archive`)
      await masterApi.delete(`/tables/${MEMBERS_SLUG}/rows/${id}`)
    }
  }
  // Trashing someone else's record (the master's): 403/OWN_ROW_ONLY = denied; 2xx = allowed (undone).
  if (
    (await rec(
      'UPDATE_ROW_ALHEIO',
      await api.patch(`/tables/${MEMBERS_SLUG}/rows/${masterRow}/archive`),
    )) < 300
  )
    await masterApi.patch(`/tables/${MEMBERS_SLUG}/rows/${masterRow}/unarchive`)
  await rec(
    'REMOVE_ROW',
    await api.delete(`/tables/${MEMBERS_SLUG}/rows/${FAKE_ID}`),
  )
  await rec(
    'CREATE_FIELD',
    await api.post(`/tables/${MEMBERS_SLUG}/fields`, { data: {} }),
  )
  await rec(
    'UPDATE_TABLE',
    await api.put(`/tables/${MEMBERS_SLUG}`, { data: {} }),
  )
  return out
}

export type Ui = {
  deniedScreen: boolean
  rowsVisible: boolean
  registroBtn: boolean
  configBtn: boolean
  novoCampo: boolean
  editarTabela: boolean
  lixeiraBtn: boolean
  privadaMsg: boolean
}

export async function observeUi(browser: Browser, key: ActorKey): Promise<Ui> {
  const ctx = await browser.newContext({ storageState: statePath(key) })
  const page = await ctx.newPage()
  try {
    await page.goto(`/tables/${MEMBERS_SLUG}`)
    await waitHydrated(page)
    await page
      .getByTestId('table-detail-page')
      .or(page.getByTestId('access-denied-page'))
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => null)
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(2500)
    const ui: Ui = {
      deniedScreen: await page
        .getByTestId('access-denied-page')
        .isVisible()
        .catch(() => false),
      rowsVisible: await page
        .getByText('Membro 1')
        .first()
        .isVisible()
        .catch(() => false),
      registroBtn: await page
        .getByRole('link', { name: 'Registro', exact: true })
        .isVisible()
        .catch(() => false),
      configBtn: await page
        .getByRole('button', { name: 'Configuração', exact: true })
        .isVisible()
        .catch(() => false),
      novoCampo: false,
      editarTabela: false,
      lixeiraBtn: await page
        .getByRole('button', { name: /^(Ver|Sair da) lixeira$/ })
        .isVisible()
        .catch(() => false),
      // A private table the account reaches by no action answers 404 (TABLE_HIDDEN, backend.md 4.6,
      // uniform 404): the screen is "not found", not "Acesso negado" (cross-permissions-matrix PERM-03b).
      privadaMsg: await page
        .getByTestId('route-not-found-page')
        .or(page.getByText(/Esta tabela é privada|Acesso negado/))
        .first()
        .isVisible()
        .catch(() => false),
    }
    if (ui.configBtn) {
      await page
        .getByRole('button', { name: 'Configuração', exact: true })
        .click()
      // `isVisible` does not wait: without waiting for the menu to open, the items did not exist yet.
      await page
        .getByTestId('table-config-dropdown')
        .waitFor({ timeout: 10_000 })
        .catch(() => null)
      ui.novoCampo = await page
        .getByRole('menuitem', { name: 'Novo campo' })
        .first()
        .isVisible()
        .catch(() => false)
      ui.editarTabela = await page
        .getByRole('menuitem', { name: 'Editar tabela' })
        .isVisible()
        .catch(() => false)
      await page.keyboard.press('Escape')
    }
    return ui
  } finally {
    await ctx.close()
  }
}

/** Returns the fixture record original title when the edit went through. */
export async function restoreRowIfEdited(
  masterApi: APIRequestContext,
  row: string | undefined,
  edited: boolean,
): Promise<void> {
  if (!edited) return
  await masterApi
    .put(`/tables/${MEMBERS_SLUG}/rows/${row}`, {
      data: { titulo: 'Membro 1', nome: 'Membro 1' },
    })
    .catch(() => null)
}

/** The slug of the table the POST created; if rejected, `null`. */
export async function createdSlug(res: APIResponse): Promise<string | null> {
  if (!res.ok()) return null
  return typed<{ slug: string }>(await res.json()).slug
}

/**
 * The detail only asks for the challenge sometimes (finding measured by the caller, which compares with the
 * list): solves it when it is on screen.
 */
export async function solveCaptchaIfAsked(dialog: Locator): Promise<void> {
  if (await dialog.locator('#permanent-delete-captcha').isVisible())
    await solveCaptcha(dialog)
}

export async function listFiltered(
  page: P,
  name: string,
  trashed = false,
): Promise<void> {
  const qs = new URLSearchParams({
    name,
    page: '1',
    perPage: '50',
    'order-created-at': 'desc',
  })
  if (trashed) qs.set('trashed', 'true')
  await page.goto(`/tables?${qs}`)
  await waitHydrated(page)
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
}

export const row = (page: P, name: string): Locator =>
  page.getByTestId('tables-table').getByRole('row').filter({ hasText: name })

export async function tableRowAction(
  page: P,
  name: string,
  action: string,
): Promise<void> {
  await row(page, name).getByRole('button', { name: 'Ações' }).click()
  await page.getByRole('menuitem', { name: action }).click()
}
