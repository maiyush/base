import { Env } from '#start/env'

/** The public addresses of the app (client, server, MCP) and the CORS/CSRF origin allowlist. */
export class Origins {
  /** Exported for testing: the decision lives in it, and it is pure. */
  static readonly matchOrigin = (origin: string, pattern: string): boolean => {
    const wildcard = Origins.parseWildcard(pattern)
    if (wildcard === null) return origin === pattern

    let url: URL
    try {
      url = new URL(origin)
    } catch {
      return false
    }

    // The protocol enters the comparison, and before it did not: `*.domain` matched
    // by hostname and let `http://sub.domain` through where only `https` was
    // intended. A subdomain served in clear text is a trusted origin for the
    // browser and an interception target for whoever is on the path -- and the API sending
    // `Access-Control-Allow-Credentials` to it hands over the session cookie.
    if (url.protocol !== wildcard.protocol) return false

    // An explicit port stays out of the wildcard: `*.domain` matched `sub.domain:8443`,
    // another service on the same host, with a possibly different owner. The scheme's
    // default port arrives empty (`URL` normalizes `:443`); whoever serves on their own
    // port, like dev at `http://app.localhost:5173`, lists the origin in full.
    // https://nodejs.org/docs/latest-v24.x/api/url.html#urlport
    if (url.port !== '') return false

    // `endsWith('.domain')` and not `endsWith('domain')`: without the dot,
    // `evil-domain.com` would match `*.domain.com`. The second condition rejects the
    // bare domain, which only gets in through the fixed list or a literal pattern.
    return (
      url.hostname.endsWith(wildcard.suffix) &&
      url.hostname !== wildcard.suffix.slice(1)
    )
  }

  /**
   * Reads `*.domain` and `https://*.domain`.
   *
   * Without a declared protocol the pattern only holds for `https`. Whoever needs clear
   * text on a subdomain -- an internal environment, for example -- writes
   * `http://*.domain` and takes on the choice in writing, instead of inheriting it from a
   * matcher that ignored the subject.
   */
  private static readonly parseWildcard = (
    pattern: string,
  ): { readonly protocol: string; readonly suffix: string } | null => {
    const separator = pattern.indexOf('://')

    if (separator === -1) {
      if (!pattern.startsWith('*.')) return null
      return { protocol: 'https:', suffix: pattern.slice(1) }
    }

    const host = pattern.slice(separator + 3)
    if (!host.startsWith('*.')) return null

    return {
      protocol: `${pattern.slice(0, separator)}:`,
      suffix: host.slice(1),
    }
  }

  /** Fixed origins, always allowed, not configurable. */
  static readonly fixedOrigins = (): string[] => {
    return [Env.APP_CLIENT_URL, Env.APP_SERVER_URL]
  }

  /**
   * Is an origin allowed?
   *
   * Single source of the two readings of `CORS_ORIGINS`. Before, the kernel had the
   * matcher with wildcard support (`*.domain`) and Socket.IO received the same
   * list as an array of strings, which it compares by exact equality: the wildcard
   * worked over HTTP and failed **silently** on the socket. It failed closed, so it was not
   * a hole -- and it was exactly the kind of divergence that leads a frustrated
   * operator to swap the list for `*`.
   */
  static readonly isAllowedOrigin = (origin: string): boolean => {
    if (Origins.fixedOrigins().includes(origin)) return true
    return Env.CORS_ORIGINS.some((pattern) =>
      Origins.matchOrigin(origin, pattern),
    )
  }

  /**
   * The API's public URL, without a trailing slash. The operator writes `APP_SERVER_URL`
   * with or without the slash; whoever concatenates a path cannot depend on that.
   */
  static readonly serverUrl = (): string => {
    return Env.APP_SERVER_URL.replace(/\/+$/, '')
  }

  /** The frontend's public URL, without a trailing slash. See `serverUrl`. */
  static readonly clientUrl = (): string => {
    return Env.APP_CLIENT_URL.replace(/\/+$/, '')
  }

  /**
   * The address of this installation MCP server: the public API URL plus
   * `/mcp`. The agent credential and the discovery announce it.
   */
  static readonly mcpServerUrl = (): string => {
    return `${Origins.serverUrl()}/mcp`
  }
}
