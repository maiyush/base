/**
 * The rest of the path, reduced to a path of the origin itself.
 *
 * The splat comes from the pasted URL and is concatenated as `/${rest}`. With `rest`
 * starting with a slash the result is `//evil.example`, which the browser resolves
 * as an absolute URL of another host -- an open redirect with this
 * installation brand on the link. The backslash falls into the same case: the browser normalizes it to `/`
 * before resolving. Control characters and spaces too (F9): the URL parser discards
 * TAB, LF and CR at any position, so `/\t/evil.example` resolves as
 * `//evil.example`. The cut goes up to the first character that is none of the three.
 */
export function normalizeSplatPath(splat: string | undefined): string {
  const chars = Array.from(splat ?? '')
  const start = chars.findIndex(
    (char) => char.charCodeAt(0) > 0x20 && char !== '/' && char !== '\\',
  )
  if (start === -1) return ''
  return chars.slice(start).join('')
}

const RESERVED_ROW_SEGMENTS = new Set([
  'row',
  'detail',
  'edit',
  'field',
  'methods',
])

/** The create form under `row/`, which is not a record. */
const ROW_CREATE_SEGMENTS = new Set(['new', 'create'])

/**
 * What the link points to, when it points to a record: `tables/<slug>/row/<id>`,
 * the old `tables/<slug>/row` with `?_id=`, or `tables/<slug>/<rowSlug>`.
 * Any other path has no title to give.
 */
export function parseSharedRowPath(
  rest: string,
  id: string | undefined,
): { tableSlug: string; rowId?: string; rowSlug?: string } | null {
  const parts = rest.split('/').filter(Boolean)
  if (parts[0] !== 'tables' || !parts[1]) return null

  const tableSlug = parts[1]
  const third = parts[2]

  if (third === 'row' && parts.length === 3 && id) {
    return { tableSlug, rowId: id }
  }
  const fourth = parts[3]
  if (
    third === 'row' &&
    parts.length === 4 &&
    fourth &&
    !ROW_CREATE_SEGMENTS.has(fourth)
  ) {
    return { tableSlug, rowId: fourth }
  }
  if (third && parts.length === 3 && !RESERVED_ROW_SEGMENTS.has(third)) {
    return { tableSlug, rowSlug: third }
  }
  return null
}
