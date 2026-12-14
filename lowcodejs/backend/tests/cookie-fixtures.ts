/**
 * Response cookies in the session specs. `mergeSetCookies` lived copied in the
 * session specs (sign-in, sign-out, switch-account, profile/show) and
 * `normalizeSetCookie` in others, besides auth.helper.
 */

/** `set-cookie` comes as a string when there is a single cookie. */
export function normalizeSetCookie(
  setCookie: string | string[] | undefined,
): string[] {
  if (Array.isArray(setCookie)) return setCookie
  if (setCookie) return [setCookie]
  return []
}

/**
 * Joins the `Set-Cookie`s of several responses into a `Cookie` header string,
 * like the browser: the later value of a name beats the earlier one, and the cleared
 * cookie (empty value, `Max-Age=0`) goes away.
 *
 * The sign-in spec's copy kept the empty cookie; none of its cases
 * depended on that.
 */
export function mergeSetCookies(
  setCookieArrays: ReadonlyArray<string | string[] | undefined>,
): string {
  const cookieMap = new Map<string, string>()

  for (const setCookies of setCookieArrays) {
    for (const header of normalizeSetCookie(setCookies)) {
      // The first segment of a Set-Cookie is always "name=value".
      const [nameValue = ''] = header.split(';')
      const firstSegment = nameValue.trim()
      const separator = firstSegment.indexOf('=')
      if (separator === -1) continue

      const name = firstSegment.slice(0, separator).trim()
      const value = firstSegment.slice(separator + 1).trim()
      if (!name) continue

      if (value === '') cookieMap.delete(name)
      else cookieMap.set(name, value)
    }
  }

  return Array.from(cookieMap.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
}

/** The value of a cookie inside a `Set-Cookie` list. */
export function cookieValue(
  headers: ReadonlyArray<string>,
  name: string,
): string {
  const header = headers.find((item) => item.startsWith(`${name}=`)) ?? ''
  const [nameValue = ''] = header.split(';')
  return nameValue.slice(name.length + 1)
}
