import type { Browser, BrowserContext, Locator, Page } from '@playwright/test'

import { stateOf } from './actors'
import type { ActorKey } from './actors'
import { allMenus } from './admin'
import { apiAsActor } from './api'
import { waitHydrated } from './auth'
import { expectScreenSettled } from './base-ui'
import { WS_A } from './env'
import { defined } from './narrow'
import { attachCollector, test } from './test'
import type { ErrorAllow } from './test'

/**
 * Permission matrix helpers (docs/TEST-PLAN.md section 14): actors, opening the screen as
 * an actor and classifying the result by the matrix code.
 */
export type Who = ActorKey | 'anon'
export type Code = 'V' | 'O' | 'R/' | 'R/t' | 'AN' | 'NF' | 'blocked'

export function allowPermissionNoise(errors: ErrorAllow): void {
  errors.allow({ kind: 'http', status: 401 })
  errors.allow({ kind: 'http', status: 403 })
  errors.allow({ kind: 'http', status: 404 })
  errors.allow({
    kind: 'error-screen',
    text: /Acesso negado|Página não encontrada|Houve um problema/,
  })
  errors.allow({ kind: 'toast-error' })
  errors.allow({ kind: 'dup-request' })
  errors.allow({
    kind: 'console',
    text: /Base UI: A component that acts as a button|WebSocket|401|403|404/,
  })
  errors.allow({
    kind: 'requestfailed',
    url: /repository|catalog|api\.net\.lowcodejs/,
  })
}

/** Actor context with the error collector and the coverage recorder on (like the `page` fixture). */
export async function open(
  browser: Browser,
  who: Who,
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ storageState: stateOf(who) })
  const page = await ctx.newPage()
  allowPermissionNoise(await attachCollector(page, test.info()))
  return { ctx, page }
}

export const shown = async (l: Locator): Promise<boolean> =>
  (await l.count()) > 0 &&
  (await l
    .first()
    .isVisible()
    .catch(() => false))

/** Classifies the route outcome at the current instant. */
export async function classify(page: Page, target: string): Promise<Code> {
  const now = new URL(page.url()).pathname.replace(/\/$/, '')
  if (await shown(page.getByTestId('sign-in-page'))) return 'R/'
  if (await shown(page.getByTestId('access-denied-page'))) return 'AN'
  if (await shown(page.getByTestId('route-not-found-page'))) return 'NF'
  if (now === target || now.startsWith(`${target}/`)) return 'V'
  if (now === '/tables' || now === '') return 'R/t'
  return 'blocked'
}

/**
 * Opens the URL and classifies the route outcome. The URL matches the target before the content settles
 * (redirect in a client effect, like `/w/$workspace/$`; 404/Acesso negado after the query):
 * only the outcome that stays stable for 1.5 s counts (15 s cap).
 */
export async function routeOutcome(page: Page, path: string): Promise<Code> {
  await page.goto(path).catch(() => null)
  await waitHydrated(page)
  await expectScreenSettled(page, path)
  const target = defined(path.split('?')[0]).replace(/\/$/, '')
  let last = await classify(page, target)
  let since = Date.now()
  const deadline = since + 15_000
  while (Date.now() < deadline && Date.now() - since < 1_500) {
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(250)
    const cur = await classify(page, target)
    if (cur !== last) {
      last = cur
      since = Date.now()
    }
  }
  return last
}

/** Records the draft POSTs on e2e-alvo made from then on (the list grows by itself). */
export function countDraftPosts(page: Page): Array<string> {
  const posts: Array<string> = []
  page.on('request', (r) => {
    if (
      r.method() === 'POST' &&
      /\/tables\/e2e-alvo\/rows$/.test(new URL(r.url()).pathname)
    )
      posts.push(r.url())
  })
  return posts
}

/** Table URL for the actor: anonymous has no workspace cookie and enters through the /w prefix. */
export function tablePath(who: Who, slug: string): string {
  // Without the /w prefix the anonymous request lands on the installation (404).
  if (who === 'anon') return `/w/${WS_A}/tables/${slug}`
  return `/tables/${slug}`
}

/** What mounted first: the table screen, the sign-in or neither within 30 s. */
export async function tableOrLogin(page: Page): Promise<string> {
  return Promise.race([
    page
      .getByTestId('table-detail-page')
      .waitFor({ timeout: 30_000 })
      .then(() => 'table'),
    page
      .getByTestId('sign-in-page')
      .waitFor({ timeout: 30_000 })
      .then(() => 'login'),
  ]).catch(() => 'none')
}

export const PRIVILEGED: Array<Who> = ['admin', 'master']

export const ACTORS: Array<Who> = [
  'anon',
  'registered',
  'manager',
  'admin',
  'master',
  'custom',
]

let menuId = ''

/** Id of a menu for the /menus/:id routes, fetched once per worker ('' without a menu). */
export async function ensureMenuId(): Promise<string> {
  if (menuId) return menuId
  const api = await apiAsActor('master')
  menuId = (await allMenus(api).catch(() => []))[0]?._id ?? ''
  await api.dispose()
  return menuId
}

/** The id `ensureMenuId` already fetched ('' before it, or without a menu). */
export function cachedMenuId(): string {
  return menuId
}

// ------------------------------------------------------------------ 14.2.2 area routes
export type RouteCase = {
  id: string
  path: string | (() => string)
  expect: Partial<Record<Who, Code>>
}

export const all = (
  code: Code,
  over: Partial<Record<Who, Code>> = {},
): Partial<Record<Who, Code>> => ({
  anon: 'R/',
  registered: code,
  manager: code,
  admin: code,
  master: code,
  custom: code,
  ...over,
})

/** Case path: fixed, or computed on the fly (the menu id only exists after ensureMenuId). */
export function pathOf(c: RouteCase): string {
  if (typeof c.path === 'function') return c.path()
  return c.path
}

/** An inactive module/tool becomes NF: accepted in place of V (depends on what is enabled). */
export function outcomeMatches(exp: Code, got: Code, path: string): boolean {
  if (got === exp) return true
  return exp === 'V' && got === 'NF' && /^\/(e|tools)\//.test(path)
}

// ------------------------------------------------------------------ 14.9 area screens
export type AreaCase = {
  id: string
  path: string
  loc: (p: Page) => Locator
  on: Array<Who>
}

export const AREA: Array<AreaCase> = [
  {
    id: 'F-PERM-173',
    path: '/users',
    loc: (p) => p.getByTestId('create-user-btn'),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-174',
    path: '/users',
    loc: (p) => p.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-175',
    path: '/users',
    loc: (p) => p.getByTestId('export-users-csv-btn'),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-176',
    path: '/users?trashed=true',
    loc: (p) => p.getByTestId('empty-trash-users-btn'),
    on: ['master'],
  },
  // The users and menus lists say "Selecionar todos" (user-columns.tsx, menu-columns.tsx).
  {
    id: 'F-PERM-177',
    path: '/users',
    loc: (p) => p.getByRole('checkbox', { name: 'Selecionar todos' }),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-182',
    path: '/groups',
    loc: (p) => p.getByTestId('create-group-btn'),
    on: ['master'],
  },
  {
    id: 'F-PERM-183',
    path: '/groups',
    loc: (p) => p.getByTestId('export-groups-csv-btn'),
    on: ['master'],
  },
  {
    id: 'F-PERM-184',
    path: '/groups?trashed=true',
    loc: (p) => p.getByTestId('empty-trash-groups-btn'),
    on: ['master'],
  },
  {
    id: 'F-PERM-189',
    path: '/menus',
    loc: (p) => p.getByTestId('create-menu-btn'),
    on: ['admin', 'master', 'custom'],
  },
  {
    id: 'F-PERM-189',
    path: '/menus',
    loc: (p) => p.getByTestId('reorder-menus-btn'),
    on: ['admin', 'master', 'custom'],
  },
  {
    id: 'F-PERM-190',
    path: '/menus',
    loc: (p) => p.getByTestId('export-menus-csv-btn'),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-191',
    path: '/menus?trashed=true',
    loc: (p) => p.getByTestId('empty-trash-menus-btn'),
    on: ['master'],
  },
  {
    id: 'F-PERM-192',
    path: '/menus',
    loc: (p) => p.getByRole('checkbox', { name: 'Selecionar todos' }),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-196',
    path: '/extensions',
    loc: (p) => p.getByTestId('extensions-search-input'),
    on: ['master'],
  },
  {
    id: 'F-PERM-200',
    path: '/workspaces',
    loc: (p) => p.getByTestId('workspace-create-trigger'),
    on: ['master'],
  },
  {
    id: 'F-PERM-200',
    path: '/workspaces',
    loc: (p) => p.getByTestId('workspace-import-trigger'),
    on: ['master'],
  },
  {
    id: 'F-PERM-203',
    path: '/logs',
    loc: (p) =>
      p.getByTestId('history-csv-btn').or(p.getByTestId('history-csv')),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-203',
    path: '/error-logs',
    loc: (p) =>
      p.getByTestId('error-logs-csv-btn').or(p.getByTestId('error-logs-csv')),
    on: ['admin', 'master'],
  },
]

/**
 * Opens each AREA screen once and measures its actions for the actor. A blocked route counts as a missing
 * action (whoever should see it fails). The action may depend on a query that arrives after the route: whoever
 * should see it gets time for it to show.
 */
export async function areaActions(
  page: Page,
  who: Who,
): Promise<
  Array<{ seen: boolean; shouldSee: boolean; message: string; line: string }>
> {
  const out: Array<{
    seen: boolean
    shouldSee: boolean
    message: string
    line: string
  }> = []
  for (const path of [...new Set(AREA.map((c) => c.path))]) {
    const route = await routeOutcome(page, path)
    for (const c of AREA.filter((a) => a.path === path)) {
      const shouldSee = c.on.includes(who)
      if (route !== 'V') {
        out.push({
          seen: false,
          shouldSee,
          message: `${c.id} ${c.path}: rota barrada para ${who} mas a acao deveria existir`,
          line: `${c.id} ${c.path}: rota barrada (${route})`,
        })
        continue
      }
      if (shouldSee)
        await c
          .loc(page)
          .first()
          .waitFor({ state: 'visible', timeout: 10_000 })
          .catch(() => null)
      const seen = await shown(c.loc(page))
      out.push({
        seen,
        shouldSee,
        message: `${c.id} ${c.path} (${who})`,
        line: `${c.id} ${c.path}: ${(seen && 'V') || 'O'}`,
      })
    }
  }
  return out
}
