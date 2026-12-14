import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

import { API_URL, APP_URL } from './env'
import { typed } from './narrow'

/**
 * Keeps an actor's storageState file usable for a run longer than the access token
 * (TASKS 20.44).
 *
 * The file is written once by auth.setup.ts and every context loads the same copy. The
 * access token lasts 15 min and the refresh token is single-use: once the access expires,
 * the first context renews (the refresh in the file is spent) and the next one presents
 * that same refresh again, minutes later. The API reads it as a leaked copy and revokes the
 * account's whole token family, so from then on every page and helper of that actor gets
 * 401. The app is right to do that; what was wrong is the suite sharing one refresh token.
 *
 * So before a context is born from the file, an access token about to expire is replaced
 * by a fresh sign-in through the API. The old refresh is never presented again, and the
 * file always holds a session with time left.
 */

/** Below this, a context born now could see the access expire mid-test. */
const MIN_LEFT_SECONDS = 5 * 60

type StateCookie = {
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  sameSite: 'Strict' | 'Lax' | 'None'
}

type StateFile = {
  cookies: Array<StateCookie>
  origins: Array<unknown>
}

/** A sign-in that failed is not retried in the same process for this long. */
const FAILED_RETRY_MS = 60_000
const failedAt = new Map<string, number>()

export class FreshState {
  /**
   * Renews `path` in place when its access token is missing or about to expire.
   * Silent when there is nothing to renew: no file yet (before auth.setup), or the
   * credentials are unknown.
   */
  static ensure(
    path: string,
    credentials: { email: string; password: string },
  ): void {
    if (!existsSync(path)) return
    const state = typed<StateFile>(JSON.parse(readFileSync(path, 'utf8')))
    if (FreshState.secondsLeft(state) > MIN_LEFT_SECONDS) return

    const last = failedAt.get(path)
    if (last && Date.now() - last < FAILED_RETRY_MS) return

    const setCookies = FreshState.signIn(credentials)
    if (!setCookies) {
      failedAt.set(path, Date.now())
      return
    }
    const fresh = setCookies.map((h) => FreshState.parseSetCookie(h))
    const names = new Set(fresh.map((c) => c.name))
    state.cookies = [
      ...state.cookies.filter((c) => !names.has(c.name)),
      // `Max-Age=0` is the API clearing a cookie: it leaves the file instead of
      // staying behind already expired.
      ...fresh.filter((c) => c.expires === -1 || c.expires > Date.now() / 1000),
    ]
    writeFileSync(path, JSON.stringify(state, null, 2))
  }

  /** The actor key a state path belongs to (`e2e/.auth/<key>.json`). */
  static keyOf(path: string): string {
    return basename(path, '.json')
  }

  private static secondsLeft(state: StateFile): number {
    const access = state.cookies.find((c) => c.name === 'accessToken')
    if (!access) return 0
    return access.expires - Date.now() / 1000
  }

  /**
   * Sign-in in a child process: `statePath()` is synchronous and called from dozens of
   * places, and a blocking call keeps every one of them unchanged.
   */
  private static signIn(credentials: {
    email: string
    password: string
  }): Array<string> | null {
    const script = `
      const r = await fetch(process.argv[1] + '/authentication/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: process.argv[2] },
        body: process.argv[3],
      })
      process.stdout.write(JSON.stringify({ ok: r.ok, cookies: r.headers.getSetCookie() }))
    `
    const run = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        script,
        API_URL,
        APP_URL,
        JSON.stringify(credentials),
      ],
      { encoding: 'utf8', timeout: 30_000 },
    )
    if (run.status !== 0 || !run.stdout) return null
    const out = typed<{ ok: boolean; cookies: Array<string> }>(
      JSON.parse(run.stdout),
    )
    if (!out.ok || !out.cookies.length) return null
    return out.cookies
  }

  private static parseSetCookie(header: string): StateCookie {
    const [pair = '', ...attrs] = header.split(';').map((p) => p.trim())
    const eq = pair.indexOf('=')
    const cookie: StateCookie = {
      name: pair.slice(0, eq),
      value: pair.slice(eq + 1),
      domain: 'localhost',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    }
    for (const attr of attrs) {
      const [rawKey = '', ...rest] = attr.split('=')
      const key = rawKey.toLowerCase()
      const value = rest.join('=')
      if (key === 'path') cookie.path = value
      if (key === 'max-age') cookie.expires = Date.now() / 1000 + Number(value)
      if (key === 'expires' && cookie.expires === -1)
        cookie.expires = Date.parse(value) / 1000
      if (key === 'httponly') cookie.httpOnly = true
      if (key === 'secure') cookie.secure = true
      if (key === 'samesite') {
        const v = value.toLowerCase()
        if (v === 'strict') cookie.sameSite = 'Strict'
        if (v === 'none') cookie.sameSite = 'None'
      }
    }
    return cookie
  }
}
