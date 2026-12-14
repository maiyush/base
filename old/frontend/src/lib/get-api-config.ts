import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'

/**
 * A host that can become the public address: name or IP, with an optional port.
 *
 * The header belongs to the client, not the server. A `Host:` with `"`, `/`, space or
 * `?` made the value leave the host position and become a path, query or attribute;
 * the result feeds `og:url`, which is a `<meta>` attribute. The strict form
 * is what separates "the proxy said which domain it is" from "the client wrote whatever
 * it wanted". A rejected host falls back to the default, as if the header did not exist.
 */
const SAFE_HOST = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/i

export function safeForwardedHost(host: string | undefined): string | null {
  if (host === undefined) return null
  const trimmed = host.trim()
  if (!SAFE_HOST.test(trimmed)) return null

  // `..` in a host is not a host: it is what traverses a path when someone
  // concatenates the URL later.
  if (trimmed.includes('..')) return null

  const [, port] = trimmed.split(':')
  if (port !== undefined && Number(port) > 65535) return null

  return trimmed
}

/**
 * `SERVER_URL` has no `VITE_` prefix on purpose (it never enters the bundle),
 * and so the client only reaches it through a server function. That is the only reason
 * this file exists: a public variable (`VITE_*`) is read from `Env` directly.
 *
 * Without `SERVER_URL`, the address comes from the request itself (`host` and
 * `x-forwarded-proto`, which the Coolify proxy sends): it is the `og:url` and the
 * `canonical` of every shared link, and `http://localhost:5173` in a
 * published environment was what the WhatsApp preview showed.
 *
 * **Always prefer `SERVER_URL`.** The headers path accepts what the
 * client sent: the shape is validated, but a well-formed and wrong host still
 * passes. With a shared cache in front, that is cache poisoning: the
 * response to a forged request serves someone else.
 */
export const getAppBaseUrl = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { Env } = await import('#/env')
    if (Env.SERVER_URL) return Env.SERVER_URL

    try {
      const host =
        safeForwardedHost(getRequestHeader('x-forwarded-host')) ??
        safeForwardedHost(getRequestHeader('host'))
      if (host) {
        let proto = getRequestHeader('x-forwarded-proto')
        // The protocol also comes from the client: only the two values that exist.
        if (proto !== 'http' && proto !== 'https') proto = undefined
        if (!proto && /^(localhost|127\.)/.test(host)) proto = 'http'
        if (!proto) proto = 'https'
        return `${proto}://${host}`
      }
    } catch {
      // Outside a request cycle (test, script): the default stays.
    }

    return 'http://localhost:5173'
  },
)
