import { expect } from '@playwright/test'
import type { APIRequestContext, Locator, Page } from '@playwright/test'

import { createRow, getTable, ok } from './api'
import type { TableDoc } from './api'
import { waitHydrated } from './auth'
import { alnum } from './env'
import { asText, typed } from './narrow'
import { drop, scratch } from './rows'
import type { ErrorAllow } from './test'

/**
 * Rich editor helpers (RTE-* and CMP-*: rich editor, shell, common components, upload, tree,
 * dynamic table). Every table, user and record created here is disposable and goes away in the
 * spec `finally`; the 30 seeded records of `e2e-todos-campos` are not changed.
 */

export { drop }

/** Disposable table with a "Rico" field (TEXT_LONG / RICH_TEXT) and a "Titulo" (plain text). */
export async function richTable(api: APIRequestContext): Promise<TableDoc> {
  return scratch(api, 'RTE', [
    { name: 'Titulo', type: 'TEXT_SHORT' },
    { name: 'Rico', type: 'TEXT_LONG', format: 'RICH_TEXT' },
  ])
}

/** Record of the editor table (through the API), to open in edit mode. */
export async function richRow(
  api: APIRequestContext,
  slug: string,
  rico = '',
): Promise<string> {
  return (
    await createRow(api, slug, { nome: alnum('Rte'), titulo: 'titulo', rico })
  )._id
}

/** Opens the record in edit mode and waits for the rich editor to mount. Returns the editor container. */
export async function openRichEdit(
  page: Page,
  slug: string,
  id: string,
): Promise<Locator> {
  await page.goto(`/tables/${slug}/row/${id}/edit`)
  await waitHydrated(page)
  const box = page.getByTestId('table-row-rich-text')
  await expect(box).toBeVisible({ timeout: 30_000 })
  const ed = box.getByTestId('rich-editor')
  await expect(ed.locator('.ProseMirror[contenteditable="true"]')).toBeVisible({
    timeout: 30_000,
  })
  return ed
}

/** Editable area (ProseMirror) of an editor. */
export const prose = (ed: Locator): Locator =>
  ed.locator('.ProseMirror[contenteditable="true"]').first()

/**
 * Toolbar button order (`rich-editor/toolbar.tsx`): none has an `aria-label` (tooltip only),
 * and the bold/italic `data-testid`s do not reach the DOM (0.9). The heading dropdown sits
 * outside the list (`data-slot="editor-heading-dropdown"`).
 */
export const TOOLBAR = [
  'Desfazer',
  'Refazer',
  'Negrito',
  'Itálico',
  'Sublinhado',
  'Tachado',
  'Cor do texto',
  'Destaque',
  'Alinhar à esquerda',
  'Centralizar',
  'Alinhar à direita',
  'Justificar',
  'Lista com marcadores',
  'Lista numerada',
  'Link',
  'Imagem',
  'Tabela',
  'Citação',
  'Linha divisória',
] as const
export type ToolbarName = (typeof TOOLBAR)[number]

export const toolbarButton = (ed: Locator, name: ToolbarName): Locator =>
  ed
    .getByTestId('rich-editor-toolbar')
    .locator('[data-slot="editor-toolbar-button"]')
    .nth(TOOLBAR.indexOf(name))

/** Hovers the button and checks the tooltip (the only name it has). */
export async function expectTooltip(
  page: Page,
  button: Locator,
  text: string,
): Promise<void> {
  await button.hover()
  await expect
    .soft(
      page.locator('[data-slot="tooltip-content"]', { hasText: text }).first(),
      `tooltip "${text}"`,
    )
    .toBeVisible({ timeout: 5_000 })
  await page.mouse.move(2, 2)
}

/** A bubble button by order (bubbles have no aria-label either). */
export const bubbleButton = (
  page: Page,
  bubble: string,
  index: number,
): Locator =>
  page
    .getByTestId(bubble)
    .locator('[data-slot="editor-toolbar-button"], button')
    .nth(index)

/**
 * Selects the current paragraph text (End, Shift+Home) and waits for ProseMirror to have the whole
 * line. Just "non-empty selection" was not enough: right after closing a Base UI popup, the
 * focus return to the trigger sometimes arrives after the click back on the text and swallows keys;
 * the state ended up with a fragment (the highlight took "colo" from "colorido") or empty. That is why the
 * keys are repeated (up to 3 times) while the whole line has not reached the state.
 */
export async function selectLine(page: Page): Promise<void> {
  const wholeLine = (): Promise<boolean | null> =>
    page.evaluate(() => {
      type Sel = {
        empty: boolean
        from: number
        to: number
        $from: { start: () => number }
        $to: { end: () => number }
      }
      // Tiptap hangs the `editor` on the ProseMirror element; in the browser its type is not available.
      const pm = document.activeElement?.closest('.ProseMirror')
      if (!pm) return null
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- runs in the page: the editor Tiptap hangs on the node has no type there, and no helper of this module reaches it
      const sel: Sel | undefined = Reflect.get(pm, 'editor')?.state.selection
      if (sel)
        return (
          !sel.empty &&
          sel.from === sel.$from.start() &&
          sel.to === sel.$to.end()
        )
      return null
    })
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Home')
    const selected = await expect
      .poll(wholeLine, { timeout: 2_000 })
      .toBe(true)
      .then(
        () => true,
        () => false,
      )
    if (selected) return
  }
  await expect
    .poll(wholeLine, {
      message: 'a linha inteira nao chegou selecionada ao ProseMirror',
    })
    .toBe(true)
}

/**
 * Waits for ProseMirror to absorb the selection made in the DOM. It reaches the editor state through
 * `selectionchange`, which is asynchronous: a shortcut (Ctrl+B/I/U) typed right after landed on the old
 * empty selection and only became a stored mark (measured: Shift+Home at 56 ms, selectionchange at 68 ms,
 * Ctrl+B at 60 ms).
 */
export async function pmSelectionSynced(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pm = document.activeElement?.closest('.ProseMirror')
          if (!pm) return null
          /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- runs in the page: the editor Tiptap hangs on the node has no type there, and no helper of this module reaches it */
          const sel: { empty: boolean } | undefined = Reflect.get(pm, 'editor')
            ?.state.selection
          /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- end of the page-side read */
          if (sel) return !sel.empty
          return null
        }),
      { message: 'selecao nao chegou ao ProseMirror' },
    )
    .toBe(true)
}

/**
 * Waits for the ProseMirror selection to have `size` characters (0 = cursor). Same race as
 * `pmSelectionSynced`: the End that collapses the selection in the DOM only reaches the state on `selectionchange`,
 * and an Enter right after saw the line still selected and erased it when splitting the paragraph.
 */
export async function pmSelectionSize(page: Page, size: number): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pm = document.activeElement?.closest('.ProseMirror')
          if (!pm) return null
          /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- runs in the page: the editor Tiptap hangs on the node has no type there, and no helper of this module reaches it */
          const sel: { from: number; to: number } | undefined = Reflect.get(
            pm,
            'editor',
          )?.state.selection
          /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- end of the page-side read */
          if (sel) return sel.to - sel.from
          return null
        }),
      { message: `selecao do ProseMirror com ${size} caracteres` },
    )
    .toBe(size)
}

/** Clicks the record edit form "Salvar" and waits for the PUT. */
export async function saveRow(
  page: Page,
  slug: string,
  id: string,
): Promise<Record<string, unknown>> {
  // Clicking "Salvar" blurs the editor, and its onBlur emits the value without the debounce.
  const put = page.waitForResponse(
    (r) =>
      r.request().method() === 'PUT' &&
      new RegExp(`/tables/${slug}/rows/${id}$`).test(new URL(r.url()).pathname),
    { timeout: 30_000 },
  )
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  const res = await put
  expect.soft(res.status(), 'PUT do registro').toBeLessThan(300)
  return typed<Record<string, unknown>>(
    (await res.request().postDataJSON()) ?? {},
  )
}

/** Saved value of the rich field (markdown). */
export async function savedRico(
  api: APIRequestContext,
  slug: string,
  id: string,
): Promise<string> {
  const row = await ok<Record<string, unknown>>(
    await api.get(`/tables/${slug}/rows/${id}`),
  )
  return asText(row.rico ?? '')
}

/** A mark of a Tiptap JSON node (`{ type: 'bold' }`, `{ type: 'link', attrs: { href } }`). */
export type RichMark = {
  type: string
  attrs?: Record<string, unknown>
}

/** A node of the Tiptap document (`editor.getJSON()`) the rich editor stores since commit 30177e3d5. */
export type RichNode = {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: Array<RichMark>
  content?: Array<RichNode>
}

/**
 * Every node of the stored document, depth first, root included. The editor stores
 * `JSON.stringify(editor.getJSON())` (no markdown, no HTML), so the specs assert on the
 * nodes and marks; a value that is not JSON throws and says what arrived.
 */
export function richNodes(stored: string): Array<RichNode> {
  return flat(richDoc(stored))
}

/** Nodes of one `type` (`heading`, `bulletList`, `mention`, `image`, `tableHeader`...). */
export function richOfType(stored: string, type: string): Array<RichNode> {
  return richNodes(stored).filter((node) => node.type === type)
}

/** Text nodes that carry the mark (`bold`, `italic`, `underline`, `strike`, `link`, `textStyle`, `highlight`). */
export function richMarked(stored: string, mark: string): Array<RichNode> {
  return richNodes(stored).filter(
    (node) =>
      node.type === 'text' && (node.marks ?? []).some((m) => m.type === mark),
  )
}

/** The plain text of a node, one text node after the other. */
export function richText(node: RichNode): string {
  return flat(node)
    .map((n) => n.text ?? '')
    .join('')
}

/** The stored document as a node (the `doc` root). */
export function richDoc(stored: string): RichNode {
  return typed<RichNode>(JSON.parse(stored))
}

function flat(node: RichNode): Array<RichNode> {
  return [node, ...(node.content ?? []).flatMap(flat)]
}

/** Pastes files/text on an element through a synthetic `paste` event (Playwright has no file clipboard). */
export async function pasteInto(
  target: Locator,
  payload: {
    text?: string
    html?: string
    png?: { name: string; base64: string }
  },
): Promise<void> {
  await target.evaluate((el, p) => {
    const dt = new DataTransfer()
    if (p.text !== undefined) dt.setData('text/plain', p.text)
    if (p.html !== undefined) dt.setData('text/html', p.html)
    if (p.png) {
      const bin = atob(p.png.base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      dt.items.add(new File([bytes], p.png.name, { type: 'image/png' }))
    }
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, payload)
}

/** Drops a PNG file on the element (synthetic drop with DataTransfer). */
export async function dropPng(
  target: Locator,
  name: string,
  base64: string,
): Promise<void> {
  const handle = await target.evaluateHandle(
    (_el, p) => {
      const dt = new DataTransfer()
      const bin = atob(p.base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      dt.items.add(new File([bytes], p.name, { type: 'image/png' }))
      return dt
    },
    { name, base64 },
  )
  const box = await target.boundingBox()
  let at
  if (box) at = { clientX: box.x + 20, clientY: box.y + 10 }
  else at = {}
  await target.dispatchEvent('dragenter', { dataTransfer: handle, ...at })
  await target.dispatchEvent('dragover', { dataTransfer: handle, ...at })
  await target.dispatchEvent('drop', { dataTransfer: handle, ...at })
}

export { getTable }

/**
 * Noise already reported by other batches' own tests (AUTH-01: repeated global GETs;
 * ROW-01/ROW-12: duplicate queries of the record screens, 404 of disabled plugins and
 * Base UI warnings). The other errors stay in the collector.
 */
export function allowEditorNoise(errors: ErrorAllow): void {
  errors.allow({
    kind: 'dup-request',
    url: /\/(setup\/status|authentication\/accounts|profile|workspaces|user-group|extensions\/active|menu|setting|notifications\/[^/?]+|notifications\/paginated|users\/paginated|tables\/[^/?]+|tables\/paginated|tables\/[^/]+\/rows\/paginated|tables\/[^/]+\/ai-access|tables\/[^/]+\/rows\/[^/?]+|tables\/[^/]+\/relationships\/[^?]+|plugins\/[^?]+|permissions|user-group\/paginated|users\/[^/?]+|menu\/[^/?]+|logs\/paginated|error-logs\/paginated)(\?|$)/,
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
}

// ------------------------------------------------------------------ rich editor table
