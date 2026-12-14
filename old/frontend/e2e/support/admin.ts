import type {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
} from '@playwright/test'

import { statePath } from './actors'
import type { ActorKey } from './actors'
import { apiAs, master, ok, seed } from './api'
import { uiLogin } from './auth'
import { openSidebarItem, sidebarItem } from './base-ui'
import { PASSWORD, WS_A, resetRateLimit, uniq } from './env'
import { actorContext } from './session'
import { expect, test } from './test'
import { ymd } from './views'

/**
 * Administration helpers (workspaces, users, groups, menus, profile, settings,
 * notifications, history, dashboard). Everything that creates state returns the id for the
 * test `finally` to undo.
 */

/** API as the actor, in the given workspace (default: ambiente-e2e). */
export function api(
  key: ActorKey = 'master',
  ws: string = WS_A,
): Promise<APIRequestContext> {
  return apiAs(statePath(key), ws)
}

export type TempUser = {
  _id: string
  name: string
  email: string
  password: string
}

/** Disposable user (installation Registrado group), member of the `ws` workspace. */
export async function createTempUser(
  a: APIRequestContext,
  prefix = 'e2e-b',
  extra: Record<string, unknown> = {},
): Promise<TempUser> {
  const tag = uniq('')
  const name = `E2E ${prefix} ${tag}`
  const email = `${prefix}-${tag}@e2e-b.local`
  const res = await a.post('/users', {
    data: {
      name,
      email,
      password: PASSWORD,
      group: seed().groups.REGISTERED,
      ...extra,
    },
  })
  const body = await ok<{ _id: string }>(res)
  return { _id: body._id, name, email, password: PASSWORD }
}

/** Trash + permanent deletion, without failing if it no longer exists. */
export async function destroyUser(
  a: APIRequestContext,
  id: string,
): Promise<void> {
  await a.patch(`/users/${id}/archive`).catch(() => null)
  await a.delete(`/users/${id}`).catch(() => null)
}

export async function permissionIds(
  a: APIRequestContext,
  slugs: Array<string>,
): Promise<Array<string>> {
  const perms = await ok<Array<{ _id: string; slug: string }>>(
    await a.get('/permissions'),
  )
  return slugs
    .map((s) => perms.find((p) => p.slug === s)?._id ?? '')
    .filter(Boolean)
}

export async function createTempGroup(
  a: APIRequestContext,
  name: string,
  perms: Array<string> = ['VIEW_TABLE'],
  extra: Record<string, unknown> = {},
): Promise<{ _id: string; slug: string; name: string }> {
  const permissions = await permissionIds(a, perms)
  return ok(
    await a.post('/user-group', {
      data: { name, description: null, permissions, encompasses: [], ...extra },
    }),
  )
}

export async function destroyGroup(
  a: APIRequestContext,
  id: string,
): Promise<void> {
  await a.patch(`/user-group/${id}/archive`).catch(() => null)
  await a.delete(`/user-group/${id}`).catch(() => null)
}

export type MenuDoc = {
  _id: string
  name: string
  slug: string
  type: string
  order?: number
  parent?: unknown
  isInitial?: boolean
  trashed?: boolean
}

export async function createTempMenu(
  a: APIRequestContext,
  data: Record<string, unknown>,
): Promise<MenuDoc> {
  return ok(
    await a.post('/menu', {
      data: {
        type: 'PAGE',
        html: '<p>Conteudo E2E</p>',
        parent: null,
        table: null,
        url: null,
        icon: null,
        order: 999,
        isInitial: false,
        extension: null,
        visibility: { kind: 'PUBLIC', group: null },
        ...data,
      },
    }),
  )
}

export async function destroyMenu(
  a: APIRequestContext,
  id: string,
): Promise<void> {
  await a.patch(`/menu/${id}/archive`).catch(() => null)
  await a.delete('/menu/bulk-delete', { data: { ids: [id] } }).catch(() => null)
}

export async function allMenus(a: APIRequestContext): Promise<Array<MenuDoc>> {
  const res = await ok<Array<MenuDoc> | { data: Array<MenuDoc> }>(
    await a.get('/menu'),
  )
  if (Array.isArray(res)) return res
  return res.data
}

export type WorkspaceDoc = {
  _id: string
  name: string
  slug: string
  isDefault: boolean
  description?: string | null
}

export async function createTempWorkspace(
  a: APIRequestContext,
  prefix = 'e2e-b',
  extra: Record<string, unknown> = {},
): Promise<WorkspaceDoc> {
  const tag = uniq('')
  return ok(
    await a.post('/workspaces', {
      data: {
        name: `E2E ${prefix} ${tag}`,
        slug: `${prefix}-${tag}`,
        ...extra,
      },
      timeout: 120_000,
    }),
  )
}

/** Archives (the slug stays taken; the data stays on the server). Never the default one. */
export async function archiveWorkspace(
  a: APIRequestContext,
  id: string,
): Promise<void> {
  await a.patch(`/workspaces/${id}/archive`).catch(() => null)
}

export async function notifyUser(
  a: APIRequestContext,
  board: { slug: string; titleSlug: string; userSlug: string },
  userId: string,
  title: string,
): Promise<string> {
  const t = await ok<{
    fields: Array<{
      slug: string
      type: string
      native?: boolean
      required?: boolean
      dropdown?: Array<{ id: string }>
    }>
  }>(await a.get(`/tables/${board.slug}`))
  const data: Record<string, unknown> = { [board.titleSlug]: title }
  for (const f of t.fields) {
    if (f.native || !f.required || data[f.slug]) continue
    if (f.type === 'DROPDOWN' && f.dropdown?.[0])
      data[f.slug] = [f.dropdown[0].id]
  }
  const row = await ok<{ _id: string }>(
    await a.post(`/tables/${board.slug}/rows`, { data }),
  )
  await ok(
    await a.put(`/tables/${board.slug}/rows/${row._id}`, {
      data: { ...data, [board.userSlug]: [userId] },
    }),
  )
  return row._id
}

/** REGISTERED group of the default workspace (for bindings). */
export async function groupsBySlug(
  a: APIRequestContext,
): Promise<Record<string, string>> {
  type Group = { _id: string; slug: string }
  const body = await ok<Array<Group> | { data: Array<Group> }>(
    await a.get('/user-group'),
  )
  let list: Array<Group>
  if (Array.isArray(body)) list = body
  else list = body.data
  return Object.fromEntries(list.map((g) => [g.slug, g._id]))
}

export type Disposable = {
  userId: string
  groupId: string | null
  email: string
  password: string
  state: Awaited<ReturnType<BrowserContext['storageState']>>
  cleanup: () => Promise<void>
}

/**
 * Disposable user in the default workspace with REGISTERED + a custom group with the given
 * capabilities (slugs from /permissions). Returns the storageState ready for `browser.newContext`.
 */
export async function disposableUser(
  capabilities: Array<string>,
): Promise<Disposable> {
  const { signIn } = await import('./api')
  const s = seed()
  const a = await master()
  let groupId: string | null = null
  if (capabilities.length) {
    const perms = await ok<Array<{ _id: string; slug: string }>>(
      await a.get('/permissions'),
    )
    const P = Object.fromEntries(perms.map((p) => [p.slug, p._id]))
    const g = await ok<{ _id: string }>(
      await a.post('/user-group', {
        data: {
          name: uniq('E2E Grupo C '),
          description: 'descartavel lote C',
          permissions: capabilities.map((c) => P[c]).filter(Boolean),
        },
      }),
    )
    groupId = g._id
  }
  const email = `${uniq('c-')}@e2e.local`
  const u = await ok<{ _id: string }>(
    await a.post('/users', {
      data: {
        name: uniq('Usuario C '),
        email,
        password: PASSWORD,
        group: s.groups.REGISTERED,
      },
    }),
  )
  if (groupId) {
    await ok(
      await a.put(`/workspaces/${s.WS_A_ID}/members/${u._id}`, {
        data: { groups: [s.groups.REGISTERED, groupId] },
      }),
    )
  }
  const ctx = await signIn(email, PASSWORD, WS_A)
  const st = await ctx.storageState()
  await ctx.dispose()
  const cookies = [
    ...st.cookies.filter((c) => c.name !== 'activeWorkspaceSlug'),
    {
      name: 'activeWorkspaceSlug',
      value: WS_A,
      domain: 'localhost',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    },
  ]
  return {
    userId: u._id,
    groupId,
    email,
    password: PASSWORD,
    state: { cookies, origins: [] },
    cleanup: async (): Promise<void> => {
      await a.patch(`/users/${u._id}/archive`).catch(() => null)
      await a.delete(`/users/${u._id}`).catch(() => null)
      if (groupId) {
        await a.patch(`/user-group/${groupId}/archive`).catch(() => null)
        await a.delete(`/user-group/${groupId}`).catch(() => null)
      }
    },
  }
}

export type ErrorLog = {
  _id: string
  url: string
  statusCode: number
  resolved?: boolean
  errors?: unknown
}

export async function makeError(
  masterApi: APIRequestContext,
  tag: string,
): Promise<ErrorLog> {
  await masterApi.get(`/pages/e2e-errlog-${tag}`)
  for (let i = 0; i < 10; i++) {
    const list = await ok<{ data: Array<ErrorLog> }>(
      await masterApi.get('/error-logs/paginated', {
        params: { page: 1, perPage: 50, 'order-created-at': 'desc' },
      }),
    )
    const hit = list.data.find((e) => e.url.includes(tag))
    if (hit) return hit
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('erro gerado nao apareceu no historico')
}

export async function openErrors(page: Page): Promise<void> {
  await page.goto('/tables')
  await openSidebarItem(page, 'Erros do sistema', 'Histórico')
  await expect(page).toHaveURL(/\/error-logs/)
  await expect(page.getByTestId('error-logs-page')).toBeVisible()
}

/** Disposable user that, in the workspace, has REGISTERED + the given group. */
export async function memberWithGroup(
  masterApi: APIRequestContext,
  groupId: string,
  prefix: string,
): Promise<TempUser> {
  const u = await createTempUser(masterApi, prefix)
  await ok(
    await masterApi.put(`/workspaces/${seed().WS_A_ID}/members/${u._id}`, {
      data: { groups: [seed().groups.REGISTERED, groupId] },
    }),
  )
  return u
}

export async function loginAs(
  browser: Browser,
  u: TempUser,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const c = await actorContext(browser, 'anon')
  resetRateLimit()
  await uiLogin(c.page, u.email, u.password)
  return { page: c.page, close: () => c.context.close() }
}

export async function gotoGroupsSearch(
  page: Page,
  search: string,
  extra = '',
): Promise<void> {
  await page.goto(`/groups?search=${encodeURIComponent(search)}${extra}`)
  await expect(page.getByTestId('data-table')).toBeVisible()
}

/**
 * ddmmyyyy of today in the browser's time zone (`timezoneId` in playwright.config.ts),
 * not the Node one: between 21h and midnight in Sao Paulo the UTC date is already the
 * next day, and the date filter left out everything created "today" (LOG-01, ERRLOG-01).
 */
export function todayDigits(d = new Date()): string {
  const [y, m, day] = ymd(0, d).split('-')
  return `${day}${m}${y}`
}

export async function openLogs(page: Page): Promise<void> {
  await page.goto('/tables')
  await openSidebarItem(page, 'Ações dos usuários', 'Histórico')
  await expect(page).toHaveURL(/\/logs/)
  await expect(page.getByTestId('history-page')).toBeVisible()
}

export function filterField(page: Page, label: string): Locator {
  return page
    .getByTestId('filter-sidebar')
    .locator('[data-slot="field"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first()
}

/**
 * The bell's name: "Notificações", or "Notificações: N não lidas" while it has
 * unread ones (the badge number is in the name, WCAG 2.5.3).
 */
export const BELL_NAME = /^Notificações(: \S+ não lidas)?$/

export const bell = (page: Page): Locator =>
  page.getByRole('button', { name: BELL_NAME })

export const badge = (page: Page): Locator =>
  bell(page).locator('[data-slot="badge"]')

/**
 * The caller already recorded in an `expect.soft` the rejection of the equal passwords with a trailing
 * space; here it only resubmits without the space so the rest of the flow continues.
 */
export async function resubmitOnMismatch(
  mismatch: Locator,
  resubmit: () => Promise<void>,
): Promise<void> {
  if (await mismatch.isVisible()) await resubmit()
}

/**
 * The password change may already have dropped the session (noted as a finding); otherwise,
 * signs out with the sidebar button.
 */
export async function signOutUnlessDropped(
  page: Page,
  signIn: Locator,
): Promise<void> {
  if (await signIn.isVisible()) {
    test.info().annotations.push({
      type: 'achado',
      description: 'trocar a senha derruba a sessao e cai no login sem aviso',
    })
    return
  }
  await page.getByTestId('sidebar-logout-btn').click()
  await page.getByTestId('sidebar-logout-confirm').click()
}

export async function openProfile(page: Page): Promise<void> {
  await sidebarItem(page, 'Perfil').first().click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByTestId('profile-page')).toBeVisible()
}
