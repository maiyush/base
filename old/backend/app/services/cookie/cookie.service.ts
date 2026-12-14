import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { SameSite } from '#core/same-site'
import { Env } from '#start/env'

/** The attributes every application cookie carries. */
export type CookieOptions = {
  readonly path: string
  readonly secure: boolean
  readonly sameSite: 'none' | 'lax'
  readonly httpOnly: boolean
  readonly domain?: string
}

/**
 * Reading and writing HTTP response cookies (floor of `backend.md` §1.1): one
 * place for the attributes (`Secure`, `SameSite`, `Domain`, `httpOnly`) and for
 * reading the raw header, instead of each service building its own.
 */
@Service()
export default class CookieService {
  /** `path`, `secure`, `sameSite`, `httpOnly` and the configured `domain`. */
  options(): CookieOptions {
    const isProduction = Env.isProduction()

    // Outside production there is no `Secure`, and the browser refuses `SameSite=None`
    // without it.
    let sameSite: 'none' | 'lax' = 'lax'
    if (isProduction) {
      sameSite = SameSite.resolve(Env.APP_CLIENT_URL, Env.APP_SERVER_URL)
    }

    let domain: { domain?: string } = {}
    if (Env.COOKIE_DOMAIN) domain = { domain: Env.COOKIE_DOMAIN }

    return {
      path: '/',
      secure: isProduction,
      sameSite,
      // Always. The parameter that allowed turning it off existed for a single cookie, and
      // that cookie no longer needs it.
      httpOnly: true,
      ...domain,
    }
  }

  /** Last value of the cookie in the header; the browser may send it repeated. */
  lastValue(
    cookieHeader: string | undefined,
    name: string,
  ): string | undefined {
    let lastValue: string | undefined
    for (const [key, value] of this.parseHeader(cookieHeader)) {
      if (key === name) lastValue = value
    }
    return lastValue
  }

  /** The request cookie: the last one of the raw header, otherwise the plugin one. */
  read(request: FastifyRequest, name: string): string | undefined {
    return this.lastValue(request.headers.cookie, name) ?? request.cookies[name]
  }

  /** Writes the cookie with the application attributes and `maxAge` in seconds. */
  write(
    response: FastifyReply,
    name: string,
    value: string,
    maxAge: number,
  ): void {
    response.setCookie(name, value, { ...this.options(), maxAge })
  }

  /** Clears the cookie with the same attributes it was written with. */
  clear(response: FastifyReply, name: string): void {
    response.clearCookie(name, this.options())
  }

  private parseHeader(
    cookieHeader: string | undefined,
  ): Array<[string, string]> {
    if (!cookieHeader) return []

    return cookieHeader.split(';').flatMap((part) => {
      const [key, ...rest] = part.trim().split('=')
      if (!key) return []
      return [[key, rest.join('=')]]
    })
  }
}
