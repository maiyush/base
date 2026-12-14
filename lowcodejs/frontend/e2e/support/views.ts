import { expect } from '@playwright/test'
import type {
  APIRequestContext,
  Locator,
  Page,
  Response,
} from '@playwright/test'

import {
  createField,
  createGroupField,
  createRow,
  createTable,
  getTable,
  listRows,
  ok,
  putTable,
} from './api'
import type { TableDoc, master } from './api'
import { waitHydrated } from './auth'
import { nextFrame, openFromSidebar, waitApi } from './base-ui'
import { alnum, uniq } from './env'
import { asText, defined } from './narrow'
import { scratch } from './rows'
import { cloneTable } from './seed-fixtures'
import type { ErrorAllow } from './test'

/**
 * View helpers (VIEW-*: the 9 table views, docs/USER-FLOWS.md 2.15).
 * Disposable tables are born from the template (`/tools/clone-table`) and go away in the `finally`.
 */

/** Opens `/tables/<slug>` and waits for the table page (and the view, if `view`). */
export async function gotoTable(
  page: Page,
  slug: string,
  view?: string,
  qs = '',
): Promise<void> {
  await page.goto(`/tables/${slug}${qs}`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  if (view)
    await expect(page.getByTestId(view)).toBeVisible({ timeout: 30_000 })
}

/** Rule 0.12: the route opens from the menu (sidebar "Tabelas" -> table row). */
export async function openTableFromMenu(
  page: Page,
  name: string,
  view?: string,
): Promise<void> {
  await page.goto('/profile')
  await waitHydrated(page)
  await openFromSidebar(page, 'Tabelas')
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  // The list pages: filters by name in the URL to find the row.
  await page.goto(`/tables?name=${encodeURIComponent(name)}`)
  await waitHydrated(page)
  // Click the name: the row center can land on the slug's "Copiar link" button.
  await page
    .getByTestId('tables-table')
    .getByRole('row')
    .filter({ hasText: name })
    .first()
    .getByRole('cell', { name, exact: true })
    .click()
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  if (view)
    await expect(page.getByTestId(view)).toBeVisible({ timeout: 30_000 })
}

/** "Exibicao" button (the `data-testid` sits on Menu.Root, which renders no element). */
export const styleButton = (page: Page): Locator =>
  page
    .getByTestId('table-detail-page')
    .getByRole('button', { name: /Exibição/ })

/**
 * Switches the style through the "Exibicao" menu and waits for `PUT /tables/:slug`. After a switch the
 * screen refetches the table query and the menu remounts: retries if the item leaves the DOM on click.
 */
export async function switchStyle(
  page: Page,
  slug: string,
  label: string,
): Promise<void> {
  const put = waitApi(page, 'PUT', new RegExp(`/tables/${slug}$`))
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(styleButton(page)).toBeEnabled({ timeout: 20_000 })
    await styleButton(page).click()
    const item = page.getByRole('menuitemradio', { name: label })
    await expect(item).toBeVisible()
    const clicked = await item.click({ timeout: 5000 }).then(
      () => true,
      () => false,
    )
    if (clicked) break
    await page.keyboard.press('Escape')
  }
  expect((await put).status()).toBeLessThan(300)
}

/** Style -> view container. */
export const VIEW_ID: Record<string, string> = {
  LIST: 'table-list-view',
  GALLERY: 'table-grid-view',
  CARD: 'table-card-view',
  MOSAIC: 'table-mosaic-view',
  DOCUMENT: 'table-document-view',
  KANBAN: 'table-kanban-view',
  FORUM: 'table-forum-view',
  CALENDAR: 'table-calendar-view',
  GANTT: 'table-gantt-view',
}

/**
 * Base test of `VIEW-<STYLE>-01` (2.15): switches the style to `other` and back to
 * `back` through the selector; the URL does not change and the view comes back; F5 keeps it.
 */
export async function roundTripStyle(
  page: Page,
  slug: string,
  back: { label: string; style: string },
  other: { label: string; style: string },
): Promise<void> {
  const url = page.url()
  await switchStyle(page, slug, other.label)
  await expect
    .soft(page.getByTestId(defined(VIEW_ID[other.style])))
    .toBeVisible({ timeout: 30_000 })
  expect.soft(page.url(), 'trocar o estilo mudou a URL').toBe(url)
  await switchStyle(page, slug, back.label)
  await expect(page.getByTestId(defined(VIEW_ID[back.style]))).toBeVisible({
    timeout: 30_000,
  })
  expect.soft(page.url()).toBe(url)
  await page.reload()
  await waitHydrated(page)
  await expect(page.getByTestId(defined(VIEW_ID[back.style]))).toBeVisible({
    timeout: 30_000,
  })
}

/** Disposable table from a template, in the given style (and with the owner preset). */
export async function cloneTemplate(
  api: APIRequestContext,
  template: string,
  prefix: string,
  style?: string,
): Promise<TableDoc> {
  const t = await cloneTable(api, template, uniq(`${prefix} `).slice(0, 40))
  if (!style) return t
  await putTable(api, t.slug, { style })
  return getTable(api, t.slug)
}

/** Deletes records created by the test (trash + permanent), without failing. */
export async function dropRows(
  api: APIRequestContext,
  slug: string,
  ids: Array<string | undefined | null>,
): Promise<void> {
  for (const id of ids) {
    if (!id) continue
    await api.patch(`/tables/${slug}/rows/${id}/archive`).catch(() => null)
    await api.delete(`/tables/${slug}/rows/${id}`).catch(() => null)
  }
}

/** Records with a field value (to find what the screen created). */
export async function rowsWhere(
  api: APIRequestContext,
  slug: string,
  field: string,
  value: string,
): Promise<Array<Record<string, unknown> & { _id: string }>> {
  const rows = await listRows(api, slug)
  return rows.data.filter((r) => asText(r[field] ?? '') === value)
}

/** Records every write (POST/PUT/PATCH/DELETE) against the API from now on. */
export function trackWrites(
  page: Page,
): Array<{ method: string; path: string }> {
  const out: Array<{ method: string; path: string }> = []
  page.on('request', (r) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) return
    const u = new URL(r.url())
    if (u.port !== '3000' && !u.pathname.startsWith('/api')) return
    // socket.io long-polling (use-notifications-socket.ts) is not a data write.
    if (u.pathname.includes('/socket.io/')) return
    out.push({ method: r.method(), path: u.pathname })
  })
  return out
}

/** Drags with the mouse in steps (dnd-kit requires a minimum offset before activating). */
export async function dragBySteps(
  page: Page,
  from: Locator,
  to: Locator | { x: number; y: number },
  steps = 12,
): Promise<void> {
  const a = await from.boundingBox()
  if (!a) throw new Error('origem do arraste sem caixa')
  let tx: number
  let ty: number
  if ('x' in to) {
    tx = to.x
    ty = to.y
  } else {
    const b = await to.boundingBox()
    if (!b) throw new Error('destino do arraste sem caixa')
    tx = b.x + b.width / 2
    ty = b.y + b.height / 2
  }
  const sx = a.x + a.width / 2
  const sy = a.y + a.height / 2
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx + 15, sy + 5, { steps: 3 })
  for (let i = 1; i <= steps; i++)
    await page.mouse.move(
      sx + ((tx - sx) * i) / steps,
      sy + ((ty - sy) * i) / steps,
    )
  // One painted frame lets dnd-kit commit the `over` target before the drop.
  await nextFrame(page)
  await page.mouse.up()
}

/**
 * Noise already reported by other batches' own tests (one finding per defect): global GETs
 * repeated on load (AUTH-01), duplicate queries of the table/record screen (ROW-12)
 * and the Base UI uncontrolled Select warning (ROW-*). The rest stays in the collector.
 */
export function allowViewNoise(errors: ErrorAllow): void {
  errors.allow({
    kind: 'dup-request',
    url: /\/(setup\/status|authentication\/accounts|profile|workspaces|user-group|extensions\/active|menu|setting|notifications\/[^/?]+|users\/paginated|tables\/[^/?]+|tables\/[^/]+\/rows\/paginated|tables\/[^/]+\/ai-access|tables\/[^/]+\/rows\/[^/?]+|tables\/[^/]+\/relationships\/[^?]+|plugins\/[^?]+)(\?|$)/,
  })
  errors.allow({
    kind: 'console',
    text: /Base UI: A component (that acts as a button|is changing the default value)/,
  })
}

export const evTitle = (): string => uniq('Evento').replace(/[^a-zA-Z0-9]/g, '')

/** ISO of a Sao Paulo date/time (UTC-3, no daylight saving time). */
export const sp = (day: string, hm: string): string =>
  new Date(`${day}T${hm}:00-03:00`).toISOString()

/**
 * Workaround to go on to edit/delete: the caller already measured the rejection of the event with a
 * reminder in an `expect.soft`; once rejected, removes the reminder and submits again. Returns the
 * created event response.
 */
export async function createdWithoutReminder(
  page: Page,
  d: Locator,
  first: Response,
): Promise<Response> {
  if (first.status() === 201) return first
  await d.getByRole('button', { name: 'Excluir lembrete' }).click()
  const retry = waitApi(page, 'POST', /\/tables\/e2e-calendario\/rows$/)
  await d.getByTestId('calendar-event-submit-btn').click()
  const res = await retry
  expect(res.status()).toBe(201)
  return res
}

export async function goMonth(page: Page, ym: string): Promise<void> {
  await page
    .getByRole('button', { name: 'Mês', exact: false })
    .filter({ hasText: /Mês/ })
    .first()
    .click()
  await expect(page.getByTestId('calendar-month-view')).toBeVisible()
  await page
    .getByTestId('calendar-toolbar')
    .getByRole('button', { name: /de \d{4}$/ })
    .click()
  await page.locator('input[type="month"]').fill(ym)
  await page.getByRole('button', { name: 'Aplicar' }).click()
}

export async function calendarClone(
  api: APIRequestContext,
): Promise<{ slug: string }> {
  const t = await cloneTemplate(api, 'CALENDAR_TEMPLATE', 'E2E VC', 'CALENDAR')
  return { slug: t.slug }
}

export const sidebar = (page: Page): Locator =>
  page.getByTestId('document-sidebar')

export const node = (page: Page, label: string): Locator =>
  sidebar(page).getByRole('button', { name: label, exact: true })

export const nodeRow = (page: Page, label: string): Locator =>
  // The node's own row (1st child <div>): the whole node contains the expanded children, and filtering by it
  // matched the parent when looking for the child.
  sidebar(page)
    .locator('[data-slot="document-sidebar-tree-node"] > div:first-child', {
      has: page.getByRole('button', { name: label, exact: true }),
    })
    .first()

export async function docClone(
  api: APIRequestContext,
): Promise<{ slug: string; fieldId: string }> {
  const t = await cloneTemplate(api, 'DOCUMENT_TEMPLATE', 'E2E VD', 'DOCUMENT')
  const f = defined(t.fields.find((x) => x.type === 'CATEGORY'))
  return { slug: t.slug, fieldId: f._id }
}

export const FORUM_SLUG = 'e2e-forum'

export const channelName = (): string =>
  uniq('Canal').replace(/[^a-zA-Z0-9]/g, '')

export const channelBtn = (page: Page, name: string): Locator =>
  page
    .getByTestId('forum-sidebar')
    .getByRole('button', { name: new RegExp(`^#?\\s*${name}`) })
    .first()

// Edit/Delete are siblings of the channel button (FE-026: a button inside a button broke
// hydration), on the same row: look for them in the button's parent.
export const channelRow = (page: Page, name: string): Locator =>
  channelBtn(page, name).locator('xpath=..')

export const composerEditor = (page: Page): Locator =>
  page.getByTestId('forum-composer').locator('.ProseMirror').first()

export async function publicChannel(
  api: APIRequestContext,
  slug = FORUM_SLUG,
): Promise<{ _id: string; name: string }> {
  const name = channelName()
  const r = await createRow(api, slug, {
    canal: name,
    privacidade: ['publico'],
  })
  return { _id: r._id, name }
}

export async function postMessage(
  api: APIRequestContext,
  slug: string,
  rowId: string,
  text: string,
  mentions: Array<string> = [],
): Promise<void> {
  await ok(
    await api.post(`/tables/${slug}/rows/${rowId}/forum/messages`, {
      data: {
        text: `<p>${text}</p>`,
        mentions,
        attachments: [],
        replyTo: null,
      },
    }),
  )
}

export async function selectChannel(page: Page, name: string): Promise<void> {
  const get = waitApi(
    page,
    'GET',
    new RegExp(`/tables/${FORUM_SLUG}/rows/[0-9a-f]{24}$`),
  ).catch(() => null)
  await channelBtn(page, name).click()
  await get
  await expect(page.getByTestId('forum-header')).toContainText(name)
}

export const PUB3 = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

export async function galleryScratch(
  api: APIRequestContext,
  withRows: boolean,
): Promise<{ slug: string; name: string }> {
  const name = uniq('E2E VGC ').slice(0, 40)
  const t = await createTable(api, name, 'GALLERY')
  await createField(api, t.slug, {
    name: 'Descricao',
    type: 'TEXT_LONG',
    permissions: PUB3,
  })
  await createField(api, t.slug, {
    name: 'Capa',
    type: 'FILE',
    permissions: PUB3,
  })
  await putTable(api, t.slug, { style: 'GALLERY' })
  if (withRows) {
    await createRow(api, t.slug, {
      nome: 'SemCapa',
      descricao: 'Registro sem capa',
    })
    await ok(
      await api.patch(`/tables/${t.slug}/rows/auto-save`, {
        data: { nome: 'RascunhoGaleria' },
      }),
    )
  }
  return { slug: t.slug, name }
}

/** Opens the record by keyboard (Enter and Space) on the "Abrir registro" button that covers the card. */
export async function activateByKey(
  page: Page,
  article: Locator,
  key: 'Enter' | 'Space',
  slug: string,
): Promise<void> {
  await article.getByRole('button', { name: 'Abrir registro' }).focus()
  await page.keyboard.press(key)
  await expect
    .soft(page, `${key} no cartao nao abriu o registro`)
    .toHaveURL(new RegExp(`/tables/${slug}/row/[0-9a-f]{24}`))
  await page.goBack()
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
}

export const taskTitle = (): string =>
  uniq('Tarefa').replace(/[^a-zA-Z0-9]/g, '')

/** yyyy-mm-dd of today + n days in Sao Paulo. */
export function ymd(n: number, from: Date = new Date()): string {
  const d = new Date(from.getTime() + n * 86_400_000)
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

export const noon = (n: number): string =>
  new Date(`${ymd(n)}T12:00:00-03:00`).toISOString()

/** Days from today to day 1 of the current month (<= 0): start of the Gantt window (`startOfMonth`). */
export const monthStart = (): number => 1 - Number(ymd(0).slice(8, 10))

export const dayOf = (iso: unknown): string =>
  new Date(String(iso)).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  })

export const bar = (page: Page, title: string): Locator =>
  page.getByTestId('gantt-bar').filter({ hasText: title })

/**
 * The window opens on day 1 of the month: in the first days of the month the late task (due
 * yesterday) sits before it. Goes back one period only when the bar is not in the window.
 */
export async function showLateBar(page: Page, lateBar: Locator): Promise<void> {
  if (await lateBar.isVisible()) return
  await page
    .getByTestId('gantt-toolbar')
    .getByRole('button', { name: 'Período anterior' })
    .click()
}

export async function dragX(
  page: Page,
  x: number,
  y: number,
  dx: number,
  dy = 0,
): Promise<void> {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8)
  await page.mouse.up()
}

export type Scratch = { slug: string; name: string; rows: Array<string> }

export async function scratchList(
  api: APIRequestContext,
  n: number,
): Promise<Scratch> {
  const name = uniq('E2E VL ').slice(0, 40)
  const t = await createTable(api, name)
  await createField(api, t.slug, {
    name: 'Titulo',
    type: 'TEXT_SHORT',
    permissions: PUB3,
  })
  const rows: Array<string> = []
  for (let i = 1; i <= n; i++)
    rows.push(
      (
        await createRow(api, t.slug, {
          nome: `Linha ${String(i).padStart(3, '0')}`,
          titulo: `T${i}`,
        })
      )._id,
    )
  return { slug: t.slug, name, rows }
}

export const headerCell = (page: Page, slug: string): Locator =>
  page
    .getByTestId('data-table-header')
    .locator('th', { has: page.getByTestId(`column-header-order-${slug}`) })

export async function scratchTablePage(
  api: APIRequestContext,
  n = 12,
): Promise<{ slug: string; name: string; rows: Array<string> }> {
  const name = uniq('E2E VT ').slice(0, 40)
  const t = await createTable(api, name)
  await createField(api, t.slug, {
    name: 'Titulo',
    type: 'TEXT_SHORT',
    showInFilter: true,
    permissions: PUB3,
  })
  await createField(api, t.slug, {
    name: 'Arquivo',
    type: 'FILE',
    permissions: PUB3,
  })
  const rows: Array<string> = []
  for (let i = 1; i <= n; i++)
    rows.push(
      (
        await createRow(api, t.slug, {
          nome: `Linha${String(i).padStart(2, '0')}`,
          titulo: ['par', 'impar'][i % 2],
        })
      )._id,
    )
  return { slug: t.slug, name, rows }
}

export async function clipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText())
}

export const column = (page: Page, id: string): Locator =>
  page.getByTestId(`kanban-column-${id}`)

/** Disposable table with FIELD_GROUP `itens` (Descricao) and a record with one item. */
export async function groupTable(
  api: Awaited<ReturnType<typeof master>>,
): Promise<{ slug: string; id: string }> {
  const t = await scratch(api, 'GrupoCob', [
    { name: 'Itens', type: 'FIELD_GROUP', multiple: true },
  ])
  await createGroupField(api, t.slug, 'itens', {
    name: 'Descricao',
    type: 'TEXT_SHORT',
  })
  const { _id } = await createRow(api, t.slug, {
    nome: alnum('Grp'),
    itens: [{ descricao: 'ItemSemeado' }],
  })
  return { slug: t.slug, id: _id }
}
