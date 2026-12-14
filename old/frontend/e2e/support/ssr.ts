import { readFileSync } from 'node:fs'

import { request as pwRequest } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { statePath } from './actors'
import type { ActorKey } from './actors'
import { waitHydrated } from './auth'
import { APP_URL } from './env'
import { typed } from './narrow'

export type StoredCookie = {
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  sameSite: 'Strict' | 'Lax' | 'None'
}

/**
 * The actor's cookies go in the context jar, not in a fixed `cookie` header: `/tables` and `/users`
 * answer 307 to put `perPage`/`order-*` in the URL, with `Set-Cookie` (`activeAccountId`), and the
 * APIRequestContext swaps the fixed header for the jar on the redirect. The next request went out without the token
 * and the sign-in HTML came back (FE-068) -- the browser merges the cookies and does not have this problem.
 */
export function actorCookies(key: ActorKey, ws?: string): Array<StoredCookie> {
  const st = typed<{ cookies: Array<StoredCookie> }>(
    JSON.parse(readFileSync(statePath(key), 'utf8')),
  )
  const cookies = st.cookies.filter(
    (c) => !(ws !== undefined && c.name === 'activeWorkspaceSlug'),
  )
  if (ws === undefined) return cookies
  const base = cookies[0]
  return cookies.concat({
    name: 'activeWorkspaceSlug',
    value: encodeURIComponent(ws),
    domain: base?.domain ?? 'localhost',
    path: '/',
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax',
  })
}

export async function rawHtml(
  path: string,
  key: ActorKey | 'anon',
  ws?: string,
): Promise<{ status: number; html: string }> {
  let cookies: ReturnType<typeof actorCookies> = []
  if (key !== 'anon') cookies = actorCookies(key, ws)
  const ctx = await pwRequest.newContext({
    baseURL: APP_URL,
    storageState: { cookies, origins: [] },
  })
  const res = await ctx.get(path)
  const out = { status: res.status(), html: await res.text() }
  await ctx.dispose()
  return out
}

export const titleOf = (html: string): string =>
  html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''

/** Opens the screen in a clean master context and returns the fetch/xhr GETs until networkidle. */
export async function capture(
  browser: Browser,
  path: string,
): Promise<{ gets: Array<string>; page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ storageState: statePath('master') })
  const p = await ctx.newPage()
  const gets: Array<string> = []
  p.on('request', (r) => {
    if (r.method() === 'GET' && ['fetch', 'xhr'].includes(r.resourceType())) {
      const u = new URL(r.url())
      gets.push(`${u.pathname}${u.search}`)
    }
  })
  await p.goto(path)
  await waitHydrated(p)
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await p.waitForLoadState('networkidle').catch(() => null)
  await p.waitForTimeout(800)
  return { gets, page: p, close: () => ctx.close() }
}

export const metaContent = (
  html: string,
  attr: 'name' | 'property',
  key: string,
): string | null => {
  const re = new RegExp(
    `<meta ${attr}="${key.replace(/[:.]/g, '\\$&')}" content="([^"]*)"`,
  )
  return html.match(re)?.[1] ?? null
}

/**
 * The body of the JSON-LD `<script>` in the SSR HTML. The head scripts carry the CSP nonce
 * (router.tsx `ssr.nonce`), so the tag is not just `<script type="application/ld+json">`; the
 * attributes are matched in any order.
 */
export const jsonLdBlock = (html: string): string =>
  html.match(
    /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1] ?? ''
