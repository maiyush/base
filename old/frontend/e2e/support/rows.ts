import { expect } from '@playwright/test'
import type {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
} from '@playwright/test'

import { statePath } from './actors'
import {
  createField,
  createRow,
  createTable,
  getTable,
  ok,
  presetPermissions,
  putTable,
  seed,
} from './api'
import type { Binding, TableDoc, master } from './api'
import { waitHydrated } from './auth'
import { clickOutside } from './base-ui'
import { APP_URL, WS_B, alnum, uniq } from './env'
import { asText, defined, typed } from './narrow'
import { openTable } from './tables'
import type { ErrorAllow } from './test'

/**
 * Record helpers (records, ROW-*). Everything that creates data creates it with a unique name;
 * a disposable table goes away through `drop` in the spec `finally`.
 */

/**
 * Disposable table (LIST) with extra fields. `perms` overrides actions of the RESTRICTED
 * preset (VIEW_TABLE/VIEW_ROW for REGISTERED).
 */
export async function scratch(
  api: APIRequestContext,
  prefix: string,
  fields: Array<Record<string, unknown>> = [],
  perms: Partial<Record<string, Binding>> = {},
  style = 'LIST',
): Promise<TableDoc> {
  const t = await createTable(api, uniq(`E2E D ${prefix} `).slice(0, 40), style)
  // A failure after `createTable`: the caller never gets the slug, so the
  // table would be orphaned and leak into the other specs.
  try {
    for (const f of fields)
      await createField(api, t.slug, { permissions: PUB3, ...f })
    const REG = seed().groups.REGISTERED
    await putTable(api, t.slug, {
      permissions: { ...presetPermissions('RESTRICTED', REG), ...perms },
    })
    return await getTable(api, t.slug)
  } catch (error) {
    await drop(api, t.slug)
    throw error
  }
}

/** Disposable table with a single file field ("Arquivo") and a multiple one ("Anexos"). */
export async function uploadTable(
  api: APIRequestContext,
  prefix = 'Upload',
): Promise<TableDoc> {
  return scratch(api, prefix, [
    { name: 'Arquivo', type: 'FILE' },
    { name: 'Anexos', type: 'FILE', multiple: true },
  ])
}

export const PUB3 = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

export const regGroup = (): Binding => ({
  kind: 'GROUP',
  group: seed().groups.REGISTERED,
})
export const nobody = (): Binding => ({ kind: 'NOBODY', group: null })

/** Trash + permanent deletion of the table (idempotent). */
export async function drop(
  api: APIRequestContext,
  slug: string | undefined | null,
): Promise<void> {
  if (!slug) return
  await api.patch(`/tables/${slug}/archive`).catch(() => null)
  await api.delete(`/tables/${slug}`).catch(() => null)
}

/** Deletes a record (trash + permanent), ignoring errors. */
export async function dropRow(
  api: APIRequestContext,
  slug: string,
  id: string | undefined | null,
): Promise<void> {
  if (!id) return
  await api.patch(`/tables/${slug}/rows/${id}/archive`).catch(() => null)
  await api.delete(`/tables/${slug}/rows/${id}`).catch(() => null)
}

/**
 * Id of the draft the "Novo registro" form creates on the first auto-save (no eager-create):
 * the screen saves nothing on open. To clean up in the `finally` what the test produced.
 */
export function trackDraftId(
  page: Page,
  slug: string,
): () => string | undefined {
  let id: string | undefined
  const path = `/tables/${slug}/rows/auto-save`
  page.on('response', async (r) => {
    if (id || r.request().method() !== 'PATCH' || !r.ok()) return
    if (new URL(r.url()).pathname !== path) return
    try {
      id = typed<{ _id?: string }>(await r.json())._id
    } catch {
      // The body is gone when the page closed first: nothing to clean.
    }
  })
  return () => id
}

export async function getRow(
  api: APIRequestContext,
  slug: string,
  id: string,
): Promise<Record<string, unknown>> {
  return ok<Record<string, unknown>>(
    await api.get(`/tables/${slug}/rows/${id}`),
  )
}

/** Records whose `field` contains `text` (API filter). */
export async function findRows(
  api: APIRequestContext,
  slug: string,
  field: string,
  text: string,
  trashed = false,
): Promise<Array<Record<string, unknown> & { _id: string }>> {
  const params: Record<string, string | number> = {
    page: 1,
    perPage: 50,
    [field]: text,
  }
  if (trashed) params.trashed = 'true'
  const res = await api.get(`/tables/${slug}/rows/paginated`, { params })
  const body = typed<{
    data?: Array<Record<string, unknown> & { _id: string }>
  }>(await res.json())
  return (body.data ?? []).filter((r) => asText(r[field] ?? '').includes(text))
}

export { createRow, getTable, putTable }

/** Listing "Registro" button → "Novo registro" screen (waits for the form). */
export async function openNewRow(page: Page, slug: string): Promise<void> {
  await openTable(page, slug)
  const btn = page.getByRole('link', { name: 'Registro', exact: true })
  await expect(btn).toBeEnabled({ timeout: 30_000 })
  await btn.click()
  await expect(page).toHaveURL(new RegExp(`/tables/${slug}/row/new$`))
  await expect(page.getByTestId('create-row-page')).toBeVisible()
  await expect(page.getByTestId('auto-save-row-form')).toBeVisible()
  await expect(page.getByTestId('create-row-fields')).toBeVisible({
    timeout: 20_000,
  })
}

/** LIST row that contains the text. */
export const listRow = (page: Page, text: string): Locator =>
  page
    .getByTestId('table-list-view')
    .locator('tbody tr', { hasText: text })
    .first()

/** Record form textbox by its displayed label (`Nome (obrigatório)`, `Email`). */
export const textbox = (page: Page, label: string): Locator =>
  page
    .getByTestId('create-row-fields')
    .getByRole('textbox', { name: label, exact: true })

/** Group of a form field (label + control). */
export const fieldGroup = (page: Page, label: string | RegExp): Locator =>
  page
    .getByTestId('create-row-fields')
    .getByRole('group')
    .filter({
      has: page.locator('[data-slot="field-label"]', { hasText: label }),
    })
    .first()

/**
 * Blurs (Tab) and waits for the auto-save PATCH response. While the record is a
 * draft the indicator does not become "Salvo" (stays at "Rascunho: ..."), so the wait is
 * on the network, not on the text.
 */
export async function blurSave(page: Page): Promise<void> {
  const res = page
    .waitForResponse(
      (r) =>
        r.request().method() === 'PATCH' &&
        /\/rows\/auto-save$/.test(new URL(r.url()).pathname),
      { timeout: 15_000 },
    )
    .catch(() => null)
  await page.keyboard.press('Tab')
  await res
}

/** Disposable table for N:N relationships in "manage" mode (source → target). */
export async function scratchRelation(
  api: APIRequestContext,
  opts: { required?: boolean } = {},
): Promise<{
  source: TableDoc
  target: TableDoc
  relField: string
}> {
  const target = await scratch(api, 'Alvo', [
    { name: 'Codigo', type: 'TEXT_SHORT' },
  ])
  const nomeT = defined(target.fields.find((f) => f.slug === 'nome'))
  const source = await scratch(api, 'Origem', [
    {
      name: 'Ligados',
      type: 'RELATIONSHIP',
      multiple: true,
      required: Boolean(opts.required),
      relationship: {
        table: { _id: target._id, slug: target.slug },
        field: { _id: nomeT._id, slug: 'nome' },
        order: 'asc',
        formMode: 'manage',
        mirror: { multiple: true, visible: true, label: 'Origens' },
      },
    },
  ])
  return { source, target, relField: 'ligados' }
}

export async function createAlnumRows(
  api: APIRequestContext,
  slug: string,
  n: number,
  prefix: string,
): Promise<Array<string>> {
  const ids: Array<string> = []
  for (let i = 1; i <= n; i++)
    ids.push((await createRow(api, slug, { nome: `${prefix}${i}` }))._id)
  return ids
}

/** Removes `required` from a field (`nome` is born required on every table). */
export async function makeOptional(
  api: APIRequestContext,
  slug: string,
  fieldSlug: string,
): Promise<void> {
  const t = await getTable(api, slug)
  const f = t.fields.find((x) => x.slug === fieldSlug)
  if (!f) throw new Error(`campo ${fieldSlug} nao existe em ${slug}`)
  const fd = await ok<Record<string, unknown>>(
    await api.get(`/tables/${slug}/fields/${f._id}`),
  )
  for (const k of [
    '_id',
    'createdAt',
    'updatedAt',
    'slug',
    'native',
    'trashed',
    'trashedAt',
    '__v',
    'table',
    'workspace',
  ])
    delete fd[k]
  await ok(
    await api.put(`/tables/${slug}/fields/${f._id}`, {
      data: { ...fd, required: false },
    }),
  )
}

/** Only the global GETs repeated on load (already reported by the authentication batch). */
export function allowGlobalDups(errors: ErrorAllow): void {
  errors.allow({
    kind: 'dup-request',
    url: /\/(setup\/status|authentication\/accounts|profile|workspaces|user-group|extensions\/active|menu|setting|notifications\/[^/?]+)(\?|$)/,
  })
}

/**
 * Resets 5 active records in `e2e-lixeira`. The common `resetTrashTable` creates only with
 * `titulo` and the table requires `nome` (422) — reported; this one fills both.
 */
export async function resetLixeira(api: APIRequestContext): Promise<void> {
  const res = await api.get('/tables/e2e-lixeira/rows/paginated', {
    params: { page: 1, perPage: 100 },
  })
  let total = typed<{ meta: { total: number } }>(await res.json()).meta.total
  while (total < 5) {
    const n = alnum('Descartavel')
    await createRow(api, 'e2e-lixeira', { nome: n, titulo: n })
    total += 1
  }
}

/**
 * The record detail shows the relationship as chips; the links table
 * (`relationship-rows-data-table`) sits behind "Gerenciar" (or "Ver em tabela",
 * without edit permission). Opens all of them on the detail.
 */
export async function openRelationshipManagers(
  page: Page,
  scope?: Locator,
): Promise<void> {
  const root = scope ?? page.locator('body')
  const fields = root.locator('[data-slot="relationship-detail-field"]')
  await expect(fields.first()).toBeVisible({ timeout: 30_000 })
  for (const field of await fields.all()) {
    const trigger = field.getByRole('button', {
      name: /^(Gerenciar|Ver em tabela)/,
    })
    if ((await trigger.getAttribute('aria-expanded')) !== 'true')
      await trigger.click()
  }
}

/** "Ações" menu of a LIST row. */
export async function listRowAction(
  page: Page,
  text: string,
  item: string | RegExp,
): Promise<void> {
  await listRow(page, text).getByRole('button', { name: 'Ações' }).click()
  const mi = page.getByRole('menuitem', { name: item }).first()
  await expect(mi).toBeVisible()
  await mi.click()
}

/**
 * Noise already reported by an own test of the batch (ROW-01 and ROW-12) or of another batch
 * (AUTH-01: repeated global GETs): the other tests do not repeat it, so the report
 * has one finding per defect.
 * - duplicate global GETs on load (`/workspaces`, `/menu`, ...) and the duplicate
 *   queries of the record screens (`rows/paginated`, `/tables/:slug`, `users/paginated`);
 * - 404 of disabled plugin endpoints (`conditional-fields`, `cascade-dropdown`)
 *   requested by every record form;
 * - Base UI "nativeButton" warning in the console;
 * - socket dropped on page switch/reload ("WebSocket ... failed" / "closed before ...").
 */
export function allowRowNoise(errors: ErrorAllow): void {
  errors.allow({
    kind: 'dup-request',
    url: /\/(setup\/status|authentication\/accounts|profile|workspaces|user-group|extensions\/active|menu|setting|notifications\/[^/?]+|users\/paginated|tables\/[^/?]+|tables\/[^/]+\/rows\/paginated|tables\/[^/]+\/ai-access|tables\/[^?]+|plugins\/[^?]+)(\?|$)/,
  })
  errors.allow({
    kind: 'http',
    status: 404,
    url: /\/plugins\/(conditional-fields|cascade-dropdown)\//,
  })
  errors.allow({
    kind: 'console',
    text: /Base UI: A component (that acts as a button|is changing the default value)/,
  })
  errors.allow({
    kind: 'console',
    text: /WebSocket connection to .* failed|WebSocket is closed before the connection is established/,
  })
}

export async function bulkTable(api: APIRequestContext): Promise<TableDoc> {
  const t = await scratch(api, 'Lote', [
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'aberto', label: 'Aberto' },
        { id: 'fechado', label: 'Fechado' },
      ],
    },
    { name: 'Obs', type: 'TEXT_SHORT' },
    { name: 'Longo', type: 'TEXT_LONG' },
    { name: 'Contato', type: 'TEXT_SHORT', format: 'EMAIL' },
  ])
  for (let i = 1; i <= 5; i++)
    await createRow(api, t.slug, { nome: `Lote${i}`, situacao: ['aberto'] })
  return t
}

export const box = (page: Page, i: number): Locator =>
  page.getByRole('checkbox', { name: /^Selecionar registro / }).nth(i)

export async function select3(page: Page): Promise<void> {
  for (const i of [0, 1, 2]) await box(page, i).click()
  await expect(page.getByText('3 registros selecionados')).toBeVisible()
}

export async function csvTable(api: APIRequestContext): Promise<TableDoc> {
  const t = await scratch(api, 'Csv', [
    { name: 'Texto', type: 'TEXT_SHORT' },
    { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
    { name: 'Email', type: 'TEXT_SHORT', format: 'EMAIL' },
    {
      name: 'Situação',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'aberto', label: 'Aberto' },
        { id: 'fechado', label: 'Fechado' },
      ],
    },
  ])
  await makeOptional(api, t.slug, 'nome')
  return t
}

export async function openImport(page: Page): Promise<void> {
  await page.getByTestId('table-rows-csv-btn').click()
  await expect(page.getByTestId('table-rows-csv-content')).toBeVisible()
  await page.getByTestId('table-rows-csv-import').click()
  await expect(page.getByRole('dialog', { name: 'Importar CSV' })).toBeVisible()
}

/**
 * If the sheet stayed open or the list did not update (findings measured by the caller), F5
 * to continue to edit/remove; after F5 the row must be there.
 */
export async function reloadUntilShown(
  page: Page,
  row: Locator,
  message: string,
): Promise<void> {
  if (await row.isVisible()) return
  await page.reload()
  await waitHydrated(page)
  await expect(row, message).toBeVisible({ timeout: 30_000 })
}

export async function ownRow(
  api: Awaited<ReturnType<typeof master>>,
  name: string,
): Promise<string> {
  const s = seed()
  // `alvo` is N:1 (mirror.multiple=true): another record may point to the same target.
  const alvo = defined(defined(s.tables['e2e-alvo']).rows[0])
  const { _id } = await createRow(api, ALL_FIELDS_SLUG, {
    nome: name,
    texto: name,
    inteiro: '10',
    email: 'detalhe@e2e.local',
    longo: 'longo antes',
    situacao: ['aberto'],
    alvo: [alvo],
    itens: [{ descricao: 'Item semeado', quantidade: '1' }],
  })
  return _id
}

export async function batchTable(api: APIRequestContext): Promise<TableDoc> {
  return scratch(api, 'Lote Arq', [{ name: 'Anexo', type: 'FILE' }])
}

export const dialogOf = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Criar registros a partir de arquivos' })

export const ALL_FIELDS_SLUG = 'e2e-todos-campos'

export const PAGINATED = new RegExp(
  `/tables/${ALL_FIELDS_SLUG}/rows/paginated$`,
)

export function countList(page: Page): () => number {
  let n = 0
  page.on('request', (r) => {
    if (r.method() === 'GET' && PAGINATED.test(new URL(r.url()).pathname))
      n += 1
  })
  return () => n
}

export const firstText = (page: Page): Locator =>
  page
    .getByTestId('table-list-view')
    .locator('tbody tr')
    .first()
    .getByTestId('text-short-cell')
    .first()

export async function reactTable(api: APIRequestContext): Promise<TableDoc> {
  // Reacting and evaluating require UPDATE_ROW (FE-051, 431831aeb), and access is the intersection
  // global capability x binding: MANAGER has the capability, the binding goes to it.
  const t = await scratch(
    api,
    'Reacao',
    [
      { name: 'Curtir', type: 'REACTION' },
      { name: 'Nota', type: 'EVALUATION' },
    ],
    {
      UPDATE_ROW: { kind: 'GROUP', group: seed().groups.MANAGER },
    },
  )
  await createRow(api, t.slug, { nome: 'Avaliado' })
  await createRow(api, t.slug, { nome: 'Outro' })
  return t
}

export type Rel = { source: TableDoc; target: TableDoc; relField: string }

export const relId = (rel: Rel): string =>
  defined(
    defined(rel.source.fields.find((f) => f.slug === rel.relField)).relationship
      ?.relationshipId,
  )

export async function link(
  api: APIRequestContext,
  rel: Rel,
  recordId: string,
  otherId: string,
): Promise<void> {
  const res = await api.post(
    `/tables/${rel.source.slug}/relationships/${relId(rel)}/links`,
    {
      data: { side: 'source', recordId, otherId },
    },
  )
  if (!res.ok()) throw new Error(`link: ${res.status()} ${await res.text()}`)
}

export const relTable = (page: Page): Locator =>
  page.locator('[data-slot="relationship-rows-data-table"]')

// The card title holds "Item n" plus the auto-save indicator, so match the title prefix.
export const card = (inline: Locator, n: number): Locator =>
  inline
    .locator('[data-slot="card"]')
    .filter({
      has: inline.page().getByText(new RegExp(`^Item ${n}(?!\\d)`)),
    })
    .last()

export async function openDetail(
  page: Page,
  slug: string,
  id: string,
): Promise<void> {
  await page.goto(`/tables/${slug}/row/${id}`)
  await waitHydrated(page)
  await openRelationshipManagers(page)
  await expect(relTable(page).first()).toBeVisible({ timeout: 30_000 })
}

export const fieldGroupByLabel = (page: Page, label: string): Locator =>
  page
    .getByTestId('create-row-fields')
    .getByRole('group')
    .filter({
      has: page.locator('[data-slot="field-label"]', { hasText: label }),
    })
    .first()

/** Actor context with ANOTHER workspace active in the cookie. */
export async function otherWorkspaceContext(
  browser: Browser,
  key: 'master' | 'registered',
): Promise<BrowserContext> {
  const ctx = await browser.newContext({ storageState: statePath(key) })
  // Only master is a member of WS_B (support/seed-fixtures.ts); registered has no other workspace to
  // leave active, so it opens the link in its own context.
  if (key === 'master')
    await ctx.addCookies([
      { name: 'activeWorkspaceSlug', value: WS_B, url: APP_URL },
    ])
  return ctx
}

export async function checkAlertStaysOpen(
  page: Page,
  dlg: Locator,
  reopen: () => Promise<void>,
): Promise<void> {
  await expect(dlg).toBeVisible()
  await page.keyboard.press('Escape')
  await expect
    .soft(dlg, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
    .toBeHidden()
  if (!(await dlg.isVisible())) await reopen()
  await clickOutside(page)
  // A dismiss flips the popup to `data-closed` in the click handler, before the exit
  // animation: readable right away, no fixed wait.
  await expect
    .soft(dlg, 'AlertDialog fechou no clique fora')
    .not.toHaveAttribute('data-closed')
  await expect.soft(dlg, 'AlertDialog fechou no clique fora').toBeVisible()
  if (!(await dlg.isVisible())) await reopen()
  await dlg.getByRole('button', { name: 'Cancelar' }).click()
  await expect.soft(dlg).toBeHidden()
}

/**
 * Tab to the "escolha o arquivo" trigger (at most 25 stops). The control is named by the
 * field label (`id` + `htmlFor`); the visible text is the hint.
 */
export async function tabToFileChooser(page: Page): Promise<boolean> {
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab')
    const reached = await page.evaluate(
      () => document.activeElement?.textContent?.trim() === 'escolha o arquivo',
    )
    if (reached) return true
  }
  return false
}

export const fileInput = (page: Page, label: string): Locator =>
  fieldGroup(page, label).locator('input[type="file"]')
