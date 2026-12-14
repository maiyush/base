import { expect } from '@playwright/test'
import type {
  APIRequestContext,
  Locator,
  Page,
  Response,
} from '@playwright/test'

import { createRow, getTable, seed } from './api'
import type { FieldDoc, TableDoc } from './api'
import { waitHydrated } from './auth'
import { alnum } from './env'
import { defined, typed } from './narrow'
import { scratch } from './rows'

/**
 * Base UI component helpers (docs/USER-FLOWS.md 0.9). Portals (dialog, menu,
 * popover, toast) live outside `main`: always start from `page`.
 */

// ------------------------------------------------------------------ toasts (Sonner)

export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'loading'

export function toast(
  page: Page,
  type: ToastType,
  text?: string | RegExp,
): Locator {
  return page.locator(`[data-sonner-toast][data-type="${type}"]`, {
    ...(text && { hasText: text }),
  })
}

export async function expectToast(
  page: Page,
  type: ToastType,
  text?: string | RegExp,
  soft = true,
): Promise<void> {
  let e
  if (soft) e = expect.soft
  else e = expect
  await e(toast(page, type, text).first()).toBeVisible({ timeout: 15_000 })
}

// ------------------------------------------------------------------ Select / Combobox

/** Opens the Select (trigger = `trigger`) and picks the option by its visible name. */
export async function pickOption(
  page: Page,
  trigger: Locator,
  option: string | RegExp,
): Promise<void> {
  await trigger.click()
  const opt = page.getByRole('option', { name: option }).first()
  await expect(opt).toBeVisible()
  await opt.click()
}

/** Combobox/Autocomplete with search: types, waits for the response (debounce) and clicks the option. */
export async function pickCombobox(
  page: Page,
  input: Locator,
  text: string,
  option: string | RegExp = text,
  responseUrl?: RegExp,
): Promise<void> {
  await input.click()
  let wait
  if (responseUrl)
    wait = page
      .waitForResponse((r) => responseUrl.test(r.url()))
      .catch(() => null)
  else wait = null
  await input.fill(text)
  if (wait) await wait
  const opt = page.getByRole('option', { name: option }).first()
  await expect(opt).toBeVisible()
  await opt.click()
}

/** The Select trigger must not show the raw value (ObjectId, uppercase enum). */
export async function expectNoRawValue(trigger: Locator): Promise<void> {
  const text = (await trigger.innerText()).trim()
  expect
    .soft(text, 'Select mostra valor cru em vez do rotulo')
    .not.toMatch(/^[0-9a-f]{24}$|^[A-Z_]{3,}$/)
}

// ------------------------------------------------------------------ Dialog / Sheet / AlertDialog

export const dialog = (page: Page, name?: string | RegExp): Locator => {
  if (name) return page.getByRole('dialog', { name })
  return page.getByRole('dialog')
}

export const alertDialog = (page: Page, name?: string | RegExp): Locator => {
  if (name) return page.getByRole('alertdialog', { name })
  return page.getByRole('alertdialog')
}

/** One painted frame: the anchor for UI that measures on the next frame (dnd-kit). */
export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  )
}

/** Click on the backdrop (top left corner of the viewport, outside the content). */
export async function clickOutside(page: Page): Promise<void> {
  await page.mouse.click(5, 5)
}

type Opener = () => Promise<unknown>

/**
 * Rule 0.12 for Dialog/Sheet: opens and closes with Cancel (if any), Esc and outside click.
 * `cancel` = name of the cancel button (null: none). Leaves the dialog CLOSED at the end.
 */
export async function exerciseDialogClose(
  page: Page,
  open: Opener,
  name: string | RegExp,
  opts: { cancel?: string | RegExp | null; role?: 'dialog' } = {},
): Promise<void> {
  const d = (): Locator => dialog(page, name)
  let cancel
  if (opts.cancel === undefined) cancel = /^Cancelar$/
  else cancel = opts.cancel
  if (cancel) {
    await open()
    await expect(d()).toBeVisible()
    await d().getByRole('button', { name: cancel }).first().click()
    await expect.soft(d(), 'Cancelar nao fechou').toBeHidden()
  }
  await open()
  await expect(d()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.soft(d(), 'Esc nao fechou').toBeHidden()
  if (await d().isVisible()) await page.keyboard.press('Escape')
  await open()
  await expect(d()).toBeVisible()
  await clickOutside(page)
  await expect.soft(d(), 'clique fora nao fechou').toBeHidden()
  if (await d().isVisible()) await page.keyboard.press('Escape')
}

/**
 * Rule 0.12 for AlertDialog: outside click does NOT close; Esc closes (cancels, Base UI default);
 * Cancel closes. Leaves it OPEN
 * if `leaveOpen` (for the caller to confirm), otherwise closed through Cancel.
 */
export async function exerciseAlertDialog(
  page: Page,
  open: Opener,
  name: string | RegExp,
  opts: { cancel?: string | RegExp; leaveOpen?: boolean } = {},
): Promise<Locator> {
  const a = alertDialog(page, name)
  await open()
  await expect(a).toBeVisible()
  await page.keyboard.press('Escape')
  await expect
    .soft(a, 'AlertDialog nao fechou no Esc (padrao do Base UI)')
    .toBeHidden()
  if (!(await a.isVisible())) await open()
  await clickOutside(page)
  // A dismiss flips the popup to `data-closed` inside the click handler, before the exit
  // animation, so the attribute is readable right away without a fixed wait.
  await expect
    .soft(a, 'AlertDialog fechou no clique fora (so pode fechar pelos botoes)')
    .not.toHaveAttribute('data-closed')
  await expect.soft(a).toBeVisible()
  if (!(await a.isVisible())) await open()
  await a.getByRole('button', { name: opts.cancel ?? /^Cancelar$/ }).click()
  await expect.soft(a, 'Cancelar nao fechou o AlertDialog').toBeHidden()
  if (opts.leaveOpen) {
    await open()
    await expect(a).toBeVisible()
  }
  return a
}

// ------------------------------------------------------------------ action menus

export async function menuItem(
  page: Page,
  trigger: Locator,
  name: string | RegExp,
): Promise<void> {
  await trigger.click()
  const item = page.getByRole('menuitem', { name }).first()
  await expect(item).toBeVisible()
  await item.click()
}

// ------------------------------------------------------------------ network

/** Waits for the `method` response on `path` (RegExp over the pathname). */
export function waitApi(
  page: Page,
  method: string,
  path: RegExp,
  timeout = 30_000,
): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      r.request().method() === method && path.test(new URL(r.url()).pathname),
    { timeout },
  )
}

/** Counts `method` requests on `path` from now on (double submit, duplicate request). */
export function countRequests(
  page: Page,
  method: string,
  path: RegExp,
): () => number {
  let n = 0
  page.on('request', (r) => {
    if (r.method() === method && path.test(new URL(r.url()).pathname)) n += 1
  })
  return () => n
}

/** Forces a 5xx on an API route ("5xx becomes a toast with Tentar de novo" rule). */
export async function force500(
  page: Page,
  path: RegExp,
  method?: string,
): Promise<void> {
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      if (method && route.request().method() !== method) return route.fallback()
      await route.fulfill({
        status: 500,
        json: {
          message: 'Erro forçado pelo teste',
          status: 500,
          code: 'E2E_FORCED',
        },
      })
    },
  )
}

// ------------------------------------------------------------------ espera do auto-save

/** Record auto-save: blurs and waits for the "Salvo" indicator. */
export async function blurAndWaitSaved(page: Page): Promise<void> {
  await page.keyboard.press('Tab')
  await expect
    .soft(page.getByText(/Salvo/).first())
    .toBeVisible({ timeout: 15_000 })
}

/** Navigates through the sidebar (the route must be opened from the menu, rule 0.12). */
export async function openFromSidebar(
  page: Page,
  name: string | RegExp,
): Promise<void> {
  const sidebar = page.getByTestId('app-sidebar')
  await expect(sidebar).toBeVisible()
  const link = sidebar.getByRole('link', { name }).first()
  if (await link.isVisible().catch(() => false)) {
    await link.click()
    return
  }
  await sidebar.getByRole('button', { name }).first().click()
}

/**
 * Client-side navigation (no SSR): the TanStack router listens to `popstate`.
 * Use it when a full load of the URL measures something else (e.g. the SSR guard without the setup
 * secret, which only exists in sessionStorage).
 */
export async function clientNav(page: Page, path: string): Promise<void> {
  // Hydrated, not just `load`: before the router hydrates, pushState only swaps the URL, without
  // beforeLoad (SETUP-10 navigated 0.1 s after the load with the dev server still compiling).
  await waitHydrated(page)
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  }, path)
  await page
    .waitForURL((u) => u.pathname === path.split('?')[0], { timeout: 15_000 })
    .catch(() => {})
}

/** The answer to "Quanto é A + B?" / "A - B?" read from the challenge text. */
export function captchaAnswer(text: string): number {
  const m = text.match(/(-?\d+)\s*([+-])\s*(-?\d+)/)
  if (!m) throw new Error(`desafio ilegivel: ${text}`)
  if (m[2] === '+') return Number(m[1]) + Number(m[3])
  return Number(m[1]) - Number(m[3])
}

/** The challenge answer read from the PermanentDeleteConfirmDialog captcha label. */
export async function captchaAnswerOf(scope: Locator | Page): Promise<number> {
  const label = scope.locator('label[for="permanent-delete-captcha"]')
  return captchaAnswer((await label.innerText()).trim())
}

/** Solves the PermanentDeleteConfirmDialog challenge. */
export async function solveCaptcha(scope: Locator | Page): Promise<void> {
  const answer = await captchaAnswerOf(scope)
  await scope.locator('#permanent-delete-captcha').fill(String(answer))
}

/** Picks an option in a Base UI Combobox (input + list in a portal). */
export async function comboPick(
  page: Page,
  input: Locator,
  text: string,
  option: string | RegExp = text,
): Promise<void> {
  await input.click()
  await input.fill(text)
  const opt = page.getByRole('option', { name: option }).first()
  await expect(opt).toBeVisible({ timeout: 15_000 })
  await opt.click()
}

/**
 * Opens the list filters panel when `probe` (one of its fields or buttons) is not on
 * screen. The panel remembers whether it is open (localStorage `lowcodejs:filter-sidebar:v1`) and
 * reopens by itself: clicking the trigger while open closed it.
 */
export async function openFilters(page: Page, probe: Locator): Promise<void> {
  if (await probe.isVisible()) return
  await page.getByRole('button', { name: /^Filtros/ }).click()
}

/**
 * Closes with Esc what stayed open (popover, dialog) after a step that should have
 * closed it: the caller already measured that in an `expect.soft`; here it only unblocks the flow.
 */
export async function escapeIfOpen(page: Page, target: Locator): Promise<void> {
  if (await target.isVisible()) await page.keyboard.press('Escape')
}

/**
 * Clicks only if the control is on screen: a UI state step that may already be done
 * (expanding an already open node, canceling a dialog that already closed). Never to skip a
 * check: the caller measures the expected state in an `expect` before.
 */
export async function clickIfVisible(target: Locator): Promise<void> {
  if (await target.isVisible()) await target.click()
}

/**
 * Reopens the dialog the previous step closed (Esc closes the AlertDialog in the
 * Base UI default): the caller already measured the closing in an `expect.soft`, and the next step
 * needs it open. Same workaround as `exerciseAlertDialog`.
 */
export async function reopenIfClosed(
  popup: Locator,
  open: () => Promise<unknown>,
): Promise<void> {
  if (await popup.isVisible()) return
  await open()
  await expect(popup).toBeVisible()
}

/** DataTable row that contains the text. */
export function rowWith(page: Page, text: string | RegExp): Locator {
  return page.getByRole('row').filter({ hasText: text }).first()
}

/** Opens the "Ações" menu of a row and clicks the item. */
export async function rowAction(
  page: Page,
  row: Locator,
  item: string | RegExp,
): Promise<void> {
  // An unrequested confirmation open over the list (reopened by itself): records it and closes it.
  const stray = page.getByRole('alertdialog')
  if (await stray.isVisible().catch(() => false)) {
    const title = await stray
      .getByRole('heading')
      .first()
      .innerText()
      .catch(() => '?')
    expect
      .soft(false, `AlertDialog "${title}" aberto sem ter sido pedido`)
      .toBeTruthy()
    await stray.getByRole('button', { name: /^Cancelar$/ }).click()
  }
  await row.getByRole('button', { name: 'Ações' }).click()
  const mi = page.getByRole('menuitem', { name: item }).first()
  await expect(mi).toBeVisible()
  await mi.click()
}

/** Page, inside the sidebar, by the `sidebar-menu-<title>` data-testid. */
export function sidebarItem(page: Page, title: string): Locator {
  return page.getByTestId(
    `sidebar-menu-${title.toLowerCase().replace(/\s+/g, '-')}`,
  )
}

/** `data-state` of the app sidebar (`expanded` or `collapsed`). */
export function sidebarState(page: Page): Promise<string | null> {
  return page
    .locator('[data-slot="sidebar"]')
    .first()
    .getAttribute('data-state')
}

/**
 * Opens the sidebar if it is collapsed. Opening a list detail (row, "Visualizar",
 * "Novo") collapses the sidebar on purpose (`sidebar.setOpen(false)`), and the state stays in the
 * `sidebar_state` cookie: the next `goto` keeps it closed.
 */
export async function expandSidebar(page: Page): Promise<void> {
  // `_private` is `ssr: 'data-only'`: the sidebar only mounts after hydration, and counting before
  // gave 0 and left without opening (MENU-02 clicked an off-screen item).
  await page
    .locator('[data-slot="sidebar"][data-state]')
    .first()
    .waitFor({ state: 'attached' })
  const collapsed = page.locator(
    '[data-slot="sidebar"][data-state="collapsed"]',
  )
  if (!(await collapsed.count())) return
  await page
    .getByRole('button', { name: 'Alternar menu lateral' })
    .first()
    .click()
  await expect(collapsed).toHaveCount(0)
}

/** Opens a sidebar item; if it sits inside a collapsed group, opens the group first. */
export async function openSidebarItem(
  page: Page,
  title: string,
  parent?: string,
): Promise<void> {
  const item = sidebarItem(page, title).first()
  if (!(await item.isVisible().catch(() => false)) && parent) {
    await sidebarItem(page, parent).first().click()
  }
  await expect(item).toBeVisible()
  await item.click()
}

/** Waits for a download and returns name + content. */
export async function catchDownload(
  page: Page,
  act: () => Promise<unknown>,
): Promise<{ name: string; text: string }> {
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    act(),
  ])
  const path = await dl.path()
  const { readFileSync } = await import('node:fs')
  let text = ''
  if (path) text = readFileSync(path, 'utf8')
  return { name: dl.suggestedFilename(), text }
}

/** First 2xx response of `method` on `path` (with a double submit, the 2nd may arrive first with 409). */
export function waitOk(
  page: Page,
  method: string,
  path: RegExp,
  timeout = 60_000,
): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      r.request().method() === method &&
      path.test(new URL(r.url()).pathname) &&
      r.status() < 300,
    { timeout },
  )
}

/**
 * Shell (layout) GETs repeated within < 1 s on each page load: it is ONE finding (duplicate
 * request in the layout), recorded in the report; here it only avoids masking what each test measures.
 */
export const SHELL_DUPS =
  /\/(extensions\/active|menu|notifications\/(unread-count|paginated\?page=1&perPage=3)|user-group|workspaces|permissions|setting(\/public)?|profile)(\?|$)/

export function allowShellDups(errors: {
  allow: (r: { kind?: 'dup-request'; url?: RegExp }) => void
}): void {
  errors.allow({ kind: 'dup-request', url: SHELL_DUPS })
}

/** Trigger (combobox) of a Select inside the `data-testid` wrapper. */
export const selectTrigger = (wrapper: Locator): Locator =>
  wrapper.locator('[role="combobox"], button').first()

/** Opens the Select and picks the option by name. */
export async function choose(
  page: Page,
  trigger: Locator,
  option: string | RegExp,
): Promise<void> {
  await trigger.click()
  const opt = page.getByRole('option', { name: option }).first()
  await expect(opt).toBeVisible()
  await opt.click()
}

/** Error message (FieldError) inside a wrapper. */
export const fieldError = (page: Page, text: string | RegExp): Locator =>
  page
    .locator('[data-slot="field-error"], [role="alert"]', { hasText: text })
    .first()

/** Waits for a PUT/POST and returns the status. */
export async function statusOf(p: Promise<Response>): Promise<number> {
  return (await p).status()
}

/** Picks an option in a Base UI Combobox by the placeholder. */
export async function pickComboOption(
  page: Page,
  placeholder: string,
  option: string | RegExp,
  query?: string,
): Promise<void> {
  // A field combobox is named by its label (`id` + `FieldLabel`), the placeholder stays as hint.
  const input = page
    .getByRole('combobox', { name: placeholder })
    .or(page.getByPlaceholder(placeholder))
    .first()
  await input.click()
  if (query) await input.fill(query)
  const opt = page.getByRole('option', { name: option }).first()
  await expect(opt).toBeVisible({ timeout: 15_000 })
  await opt.click()
}

/** Reads the clipboard (the context needs `clipboard-read`). */
export async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText())
}

/**
 * `exerciseDialogClose` for a `side="left"` Sheet: the common helper's outside click is at the top
 * left corner (5,5), which lands INSIDE a left sheet. Here the outside click goes to the
 * top right corner of the viewport. Same rule 0.12: Cancel (if any), Esc, outside click.
 */
export async function exerciseLeftSheetClose(
  page: Page,
  open: () => Promise<unknown>,
  name: string | RegExp,
  opts: { cancel?: string | RegExp | null } = {},
): Promise<void> {
  const d = dialog(page, name)
  let cancel
  if (opts.cancel === undefined) cancel = /^Cancelar$/
  else cancel = opts.cancel
  if (cancel) {
    await open()
    await expect(d).toBeVisible()
    await d.getByRole('button', { name: cancel }).first().click()
    await expect.soft(d, 'Cancelar nao fechou').toBeHidden()
  }
  await open()
  await expect(d).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.soft(d, 'Esc nao fechou').toBeHidden()
  if (await d.isVisible()) await page.keyboard.press('Escape')
  await open()
  await expect(d).toBeVisible()
  const vw = page.viewportSize()?.width ?? 375
  await page.mouse.click(vw - 5, 5)
  await expect.soft(d, 'clique fora nao fechou').toBeHidden()
  if (await d.isVisible()) await page.keyboard.press('Escape')
}

// ------------------------------------------------------------------ Narrow viewport / motion

/**
 * No horizontal page scroll at the current viewport (WCAG 1.4.10 Reflow): the
 * critical flows run at 320 px (`frontend.md` §11.2).
 */
export async function expectNoHorizontalScroll(
  page: Page,
  screen: string,
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      { message: `${screen}: horizontal scroll at the current width` },
    )
    .toBeLessThanOrEqual(0)
}

/**
 * The page sees `prefers-reduced-motion: reduce` and the app honors it: the
 * rule in `src/styles.css` collapses every transition to 0.01 ms.
 */
export async function expectReducedMotion(page: Page): Promise<void> {
  const motion = await page.evaluate(() => ({
    media: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    transition: parseFloat(getComputedStyle(document.body).transitionDuration),
  }))
  expect.soft(motion.media, 'prefers-reduced-motion: reduce').toBe(true)
  expect
    .soft(motion.transition, 'transition collapsed by the reduced-motion rule')
    .toBeLessThanOrEqual(0.001)
}

/**
 * The screen finished its first load: no skeleton and no loading spinner left.
 * Replaces `networkidle`, which the doc discourages and which the app's sockets
 * keep from settling (_doc-lib/playwright.md#docs/navigations).
 */
export async function expectScreenSettled(
  page: Page,
  screen: string,
): Promise<void> {
  await expect
    .soft(
      page.locator('[data-slot="skeleton"], [data-slot="spinner"]'),
      `${screen}: ainda carregando`,
    )
    .toHaveCount(0, { timeout: 15_000 })
}

export async function gotoMenus(
  page: Page,
  search: string,
  extra = '',
): Promise<void> {
  await page.goto(`/menus?search=${encodeURIComponent(search)}${extra}`)
  await waitHydrated(page)
  await expect(page.getByTestId('data-table')).toBeVisible({ timeout: 30_000 })
}

/** The JsonBlock text is valid JSON. */
export function parsesAsJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

export async function openCreate(page: Page, slug: string): Promise<Locator> {
  await page.goto(`/tables/${slug}/field/new`)
  await waitHydrated(page)
  const form = page.getByTestId('create-field-form')
  await expect(form).toBeVisible({ timeout: 30_000 })
  return form
}

export async function submit(
  page: Page,
  slug: string,
): Promise<FieldDoc & Record<string, unknown>> {
  const res = waitApi(page, 'POST', new RegExp(`/tables/${slug}/fields$`))
  await page.getByTestId('create-field-submit-btn').click()
  const r = await res
  expect(r.status(), await r.text().catch(() => '')).toBeLessThan(300)
  return typed<FieldDoc & Record<string, unknown>>(await r.json())
}

export const sidebar = (page: Page): Locator => page.getByTestId('app-sidebar')

/**
 * The caller already measured in an `expect.soft` the sidebar state after F5; if collapsed,
 * here it opens it again so the state does not leak to the next test.
 */
export async function reopenSidebar(page: Page): Promise<void> {
  if ((await sidebarState(page)) !== 'collapsed') return
  await page
    .getByRole('button', { name: 'Alternar menu lateral', exact: true })
    .click()
}

/** Reopens the bell popover when the previous step closed it. */
export async function reopenPopover(
  pop: Locator,
  bell: Locator,
): Promise<void> {
  if (await pop.isVisible()) return
  await bell.click()
}

/** A fake notification from `GET /notifications`, `ago` ms before `now`. */
export function fakeNotification(input: {
  now: number
  id: string
  title: string
  ago: number
  read: boolean
  action: unknown
}): Record<string, unknown> {
  const iso = (ms: number): string => new Date(input.now - ms).toISOString()
  let readAt: string | null = null
  if (input.read) readAt = iso(0)
  return {
    _id: input.id,
    userId: 'x',
    type: 'SYSTEM',
    title: input.title,
    body: `Corpo ${input.title}`,
    action: input.action,
    source: null,
    actorUserId: null,
    read: input.read,
    readAt,
    createdAt: iso(input.ago),
    updatedAt: iso(input.ago),
  }
}

/** Fake menus on `GET /menu`: separator without children, external with `javascript:`, safe external and 5 levels. */
export function fakeMenus(): Array<Record<string, unknown>> {
  const base = (
    id: string,
    name: string,
    type: string,
    url: string | null,
    parent: string | null,
    order: number,
  ): Record<string, unknown> => ({
    _id: id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    type,
    url,
    parent,
    order,
    html: null,
    table: null,
    icon: null,
    owner: null,
    isInitial: false,
    extension: null,
    visibility: { kind: 'PUBLIC', group: null },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    trashed: false,
    trashedAt: null,
  })
  const hex = (n: number): string => n.toString(16).padStart(24, 'a')
  const out = [
    base(hex(1), 'E2E Separador', 'SEPARATOR', null, null, 1),
    base(hex(2), 'E2E Externo JS', 'EXTERNAL', 'javascript:alert(1)', null, 2),
    base(hex(3), 'E2E Externo', 'EXTERNAL', 'https://example.com/', null, 3),
    base(hex(4), 'E2E Raiz', 'SEPARATOR', null, null, 4),
  ]
  let parent = hex(4)
  for (let lvl = 1; lvl <= 5; lvl++) {
    const id = hex(10 + lvl)
    out.push(
      base(
        id,
        `E2E Nivel ${lvl}`,
        'PAGE',
        `/pages/e2e-nivel-${lvl}`,
        parent,
        lvl,
      ),
    )
    parent = id
  }
  // An external child in "E2E Nivel 1" for the "parent with url" case.
  return out
}

export const qs = (page: Page): URLSearchParams =>
  new URL(page.url()).searchParams

export async function filterTable(
  api: APIRequestContext,
): Promise<{ t: TableDoc; rows: Array<string>; alvo: string }> {
  const alvo = await getTable(api, 'e2e-alvo')
  const targetName = defined(alvo.fields.find((f) => f.slug === 'nome'))
  const t = await scratch(api, 'Filtro', [
    { name: 'Texto', type: 'TEXT_SHORT', showInFilter: true },
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      showInFilter: true,
      dropdown: [
        { id: 'aberto', label: 'Aberto' },
        { id: 'fechado', label: 'Fechado' },
      ],
    },
    {
      name: 'Tags',
      type: 'DROPDOWN',
      multiple: true,
      showInFilter: true,
      dropdown: [
        { id: 'urgente', label: 'Urgente' },
        { id: 'interno', label: 'Interno' },
        { id: 'cliente', label: 'Cliente' },
      ],
    },
    { name: 'Data', type: 'DATE', format: 'dd/MM/yyyy', showInFilter: true },
    {
      name: 'Categoria',
      type: 'CATEGORY',
      multiple: true,
      showInFilter: true,
      category: [
        {
          id: 'produto',
          label: 'Produto',
          selectable: false,
          children: [{ id: 'software', label: 'Software', children: [] }],
        },
        { id: 'servico', label: 'Serviço', children: [] },
      ],
    },
    { name: 'Responsavel', type: 'USER', showInFilter: true },
    { name: 'Grupos', type: 'USER_GROUP', showInFilter: true },
    {
      name: 'Alvo',
      type: 'RELATIONSHIP',
      showInFilter: true,
      relationship: {
        table: { _id: alvo._id, slug: alvo.slug },
        field: { _id: targetName._id, slug: 'nome' },
        order: 'asc',
      },
    },
  ])
  const s = seed()
  const rows: Array<string> = []
  const alvoRows = defined(s.tables['e2e-alvo']).rows
  for (let i = 1; i <= 3; i++) {
    rows.push(
      (
        await createRow(api, t.slug, {
          nome: alnum(`Filtro${i}`),
          texto: `Alfa${i}`,
          situacao: [['fechado', 'aberto'][i % 2]],
          tags: (i === 1 && ['urgente', 'interno']) || ['cliente'],
          data: `2026-0${i}-15T12:00:00.000Z`,
          categoria: [(i === 1 && 'software') || 'servico'],
          responsavel: [s.users.master],
          grupos: [s.groups.REGISTERED],
          alvo: [alvoRows[i - 1]],
        })
      )._id,
    )
  }
  return { t: await getTable(api, t.slug), rows, alvo: defined(alvoRows[0]) }
}

export const submitFilters = (page: Page): Promise<void> =>
  page.getByTestId('filter-sidebar').getByTestId('filter-submit-btn').click()

export async function openEdit(
  page: Page,
  slug: string,
  id: string,
): Promise<void> {
  await page.goto(`/tables/${slug}/row/${id}/edit`)
  await waitHydrated(page)
  await expect(page.getByTestId('create-row-fields')).toBeVisible({
    timeout: 30_000,
  })
}

export const group = (page: Page, label: string): Locator =>
  page
    .getByTestId('create-row-fields')
    .getByRole('group')
    .filter({
      has: page.locator('[data-slot="field-label"]', { hasText: label }),
    })
    .first()

export const zone = (page: Page, label: string): Locator =>
  group(page, label).getByTestId('file-upload-with-storage')

export const input = (page: Page, label: string): Locator =>
  zone(page, label).getByTestId('file-upload-input')

/** Marks the window: if the page reloads (F5), the mark goes away. */
export async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__e2eNoReload = 1
  })
}

export const stillSameWindow = (page: Page): Promise<boolean> =>
  page.evaluate(() => window.__e2eNoReload === 1)
