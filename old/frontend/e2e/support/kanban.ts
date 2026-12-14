import type {
  APIRequestContext,
  Locator,
  Page,
  Response,
} from '@playwright/test'

import { master, ok } from './api'
import { uniq } from './env'
import { defined, typed } from './narrow'
import { dropTable, scratchTable } from './tables'
import { expect } from './test'
import { cloneTemplate, gotoTable } from './views'

/**
 * Kanban board helpers (VIEW-KANBAN-*, docs/USER-FLOWS.md 2.15): board and card dialog
 * selectors, disposable tables cloned from the template and their cleanup.
 */
export const column = (page: Page, id: string): Locator =>
  page.getByTestId(`kanban-column-${id}`)
export const cardByTitle = (page: Page, title: string): Locator =>
  page.locator('[data-slot="kanban-card"]', {
    has: page.getByRole('button', { name: `Abrir ${title}` }),
  })
export const rowDialog = (page: Page): Locator =>
  page.getByTestId('kanban-row-dialog')
export const cardTitle = (): string => uniq('Card').replace(/[^a-zA-Z0-9]/g, '')

export async function kanbanClone(
  api: APIRequestContext,
): Promise<{ slug: string; name: string }> {
  const t = await cloneTemplate(api, 'KANBAN_TEMPLATE', 'E2E VK', 'KANBAN')
  return { slug: t.slug, name: t.name }
}

/**
 * Board built without the template: the KANBAN_TEMPLATE fields are `locked` and trashing them
 * is 403 FIELD_LOCKED by design (field.service.ts). For a board WITHOUT a template field,
 * the table is born without it (title + list + `extra`).
 */
export async function kanbanScratch(
  api: APIRequestContext,
  extra: Array<Record<string, unknown>> = [],
): Promise<{ slug: string; name: string }> {
  const t = await scratchTable(
    api,
    'E2E VK',
    [
      { name: 'Titulo', type: 'TEXT_SHORT' },
      {
        name: 'Lista',
        type: 'DROPDOWN',
        dropdown: [
          { id: 'todo', label: 'A fazer' },
          { id: 'done', label: 'Feito' },
        ],
      },
      ...extra,
    ],
    'KANBAN',
  )
  return { slug: t.slug, name: t.name }
}

/** Types into the rich editor (Tiptap) inside `scope`. */
export async function typeRich(
  page: Page,
  scope: Locator,
  text: string,
): Promise<void> {
  const pm = scope.locator('.ProseMirror').first()
  await pm.click()
  await page.keyboard.type(text)
}

export async function openCard(page: Page, title: string): Promise<Locator> {
  // Top left corner: the middle of the card holds the date/members buttons (they open the quick editor).
  await page
    .getByRole('button', { name: `Abrir ${title}` })
    .click({ position: { x: 8, y: 8 } })
  const d = rowDialog(page)
  await expect(d).toBeVisible()
  return d
}

/** Reopens the card a step closed by accident (finding measured by the caller). */
export async function reopenClosedCard(
  page: Page,
  title: string,
  closed: boolean,
): Promise<void> {
  if (closed) await openCard(page, title)
}

/** Closes the card dialog when the `?rowId=` deep link reopened it. */
export async function closeCardDialog(page: Page): Promise<void> {
  if (!(await rowDialog(page).isVisible())) return
  await rowDialog(page).getByRole('button', { name: 'Fechar' }).last().click()
  await expect(rowDialog(page)).toBeHidden()
}

/**
 * The card dialog after Back: the `?rowId=` restored in the URL reopens it by itself;
 * without it, opens through the card.
 */
export async function cardDialogAfterBack(
  page: Page,
  title: string,
): Promise<Locator> {
  if (!new URL(page.url()).searchParams.has('rowId'))
    return openCard(page, title)
  const d = rowDialog(page)
  await expect(d).toBeVisible()
  return d
}

/** Closes the dialog the `?rowId=` restored on Back reopened, when it did. */
export async function closeDeepLinkedCard(page: Page): Promise<void> {
  if (!new URL(page.url()).searchParams.has('rowId')) return
  await expect(rowDialog(page)).toBeVisible()
  await closeCardDialog(page)
}

/**
 * The copy id, when duplicating worked. On Postgres the POST returns 409
 * ROW_UNIQUE_VIOLATION (the caller already measured it in an `expect.soft`): no copy.
 */
export async function duplicatedIds(res: Response): Promise<Array<string>> {
  if (res.status() !== 201) return []
  return [typed<{ _id: string }>(await res.json())._id]
}

/**
 * Without the copy, Excluir sent the ORIGINAL to the trash: restores it through the API and reloads
 * (the board also does not reflect the new title without F5 — handleRowUpdated does not touch
 * rowsState), without the deep link ?rowId= (otherwise F5 reopens the dialog over the board).
 */
export async function restoreOriginalWithoutCopy(
  page: Page,
  api: APIRequestContext,
  copies: Array<string>,
  rowId: string,
): Promise<void> {
  if (copies.length > 0) return
  await ok(await api.patch(`/tables/e2e-kanban/rows/${rowId}/unarchive`))
  await gotoTable(page, 'e2e-kanban', 'table-kanban-view')
  await closeCardDialog(page)
}

/** The text of the last comment the PUT carried; without a PUT (timed out), empty. */
export function lastCommentSent(res: Response | null): string {
  if (!res) return ''
  const body = typed<{ comentarios: Array<{ comentario: string }> }>(
    res.request().postDataJSON(),
  )
  return body.comentarios.at(-1)?.comentario ?? ''
}

/** Removes the disposable `E2E VK *` tables the board tests created. */
export async function dropKanbanScratchTables(): Promise<void> {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VK ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VK ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
}

/** Rendered box of `locator`, or the test stops naming what had no box (hidden, detached). */
export async function boxOf(
  locator: Locator,
  what: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  return defined(await locator.boundingBox(), `caixa de ${what}`)
}

/**
 * Rendered box of the TEXT inside `locator`, without its padding: the card title keeps a
 * right padding exactly to leave room for the handle and the arrows, so the element box
 * overlaps them by design. A DOM `Range` over the contents measures only the line boxes
 * (developer.mozilla.org/docs/Web/API/Range/getBoundingClientRect).
 */
export async function textBoxOf(
  locator: Locator,
  what: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(locator, what).toBeVisible()
  return locator.evaluate((element) => {
    const range = element.ownerDocument.createRange()
    range.selectNodeContents(element)
    const rect = range.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })
}

/** Whether two rendered boxes share any area (touching edges do not count). */
export function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  )
}
