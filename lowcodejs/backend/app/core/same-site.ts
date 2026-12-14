/**
 * The `sameSite` of the session cookie, decided from the app and API URLs
 * (`backend.md` §4.10, `architecture.md` §3). A rule with no I/O: it lives in
 * `core/`, and the `CookieService` reads it.
 */
export class SameSite {
  /**
   * `Lax` when the app and the API are on the same site; `none` only when they are not.
   *
   * `SameSite=None` sends the session cookie on **every** cross-site request, and
   * the only CSRF barrier left is the kernel `Origin` check — which
   * only reaches simple content-types and lets through whoever does not send the header. There was
   * a reason for the fixed `none` in production: it supports deploys with API and app on
   * different sites. But the normal case, `api.x.org` with `app.x.org`, is the same
   * site and does not need it.
   *
   * "Same site" here is "same parent domain": everything after the first label.
   * It is not the public suffix list — `api.x.com.br` and `app.y.com.br` would fall
   * as equal. The error of this approximation is always on the tight side (`lax`
   * where `none` was needed), and then the session simply does not come up: a loud
   * failure, not a silent hole. Whoever is in that layout configures
   * `COOKIE_DOMAIN` and solves it.
   */
  static resolve(clientUrl: string, serverUrl: string): 'lax' | 'none' {
    const client = SameSite.hostnameOf(clientUrl)
    const server = SameSite.hostnameOf(serverUrl)

    if (!client || !server) return 'none'
    if (client === server) return 'lax'

    const parent = SameSite.parentDomain(client)
    if (parent && parent === SameSite.parentDomain(server)) return 'lax'

    return 'none'
  }

  private static hostnameOf(url: string): string | null {
    try {
      return new URL(url).hostname.toLowerCase()
    } catch {
      // Legitimate: a string that is not a URL has no hostname.
      return null
    }
  }

  /** Everything after the first label; `''` when there is nothing to remove. */
  private static parentDomain(hostname: string): string {
    const labels = hostname.split('.')
    if (labels.length < 3) return ''
    return labels.slice(1).join('.')
  }
}
