import type { Merge, RowRawFilters } from '@lowcodejs/shared'

import { FIELD_SLUG_MAX_LENGTH, FIELD_SLUG_PATTERN } from './field-slug'

/**
 * The list filters that live in the URL.
 *
 * In the URL, and not in `useState`, because that is what survives F5 and the shared
 * link; the table on page 2 with a filter applied has to come back
 * the same.
 *
 * **By hand, and not with a Zod schema**: TanStack Router's `validateSearch`
 * is **synchronous** and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`). It is the same
 * reason the backend `start/env.ts` does not use a schema either.
 *
 * It lives outside `routes/` so it can be tested without the tree generator
 * treating the test file as a route.
 *
 * The sort column is **not** checked against a list here: each
 * list accepts its own, the backend validator closes the list, and
 * repeating the lists on the client would guarantee they diverge. An
 * invalid column comes back 400 pointing at the field.
 */

/** The sort direction, mirroring the backend `SORT_DIRECTION`. */
const SORT_DIRECTIONS: Record<string, 'asc' | 'desc' | undefined> = {
  asc: 'asc',
  desc: 'desc',
}

/**
 * Page: a positive integer, or nothing.
 *
 * Returns `undefined` when the key did not come, and **not** 1. That is what keeps
 * every filter optional in the output, and with all optional the router
 * waives `search` on a navigation that filters nothing. The floor of 1 belongs to the
 * consumer (`search.page ?? 1`), as in simple-hub.
 */
export function page(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return 1

  return parsed
}

/** Items per page: absent means "use the installation default". */
export function perPage(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return undefined

  return parsed
}

/**
 * The URL scalar value as text.
 *
 * The router `decode` converts `?statuses=404` to a number and `?resolved=true`
 * to a boolean before `validateSearch`. Since `stringifySearch` stopped
 * putting JSON quotes on those values, rejecting what is not a `string` erased the
 * filter on the way back of the navigation itself (status 404, "Ver resolvidos").
 */
function scalar(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return String(value)

  return undefined
}

/**
 * The raw text a search key holds, as the URL already validated it; any other
 * shape (number, list, absent) is `undefined`. The filter panel reads the
 * dynamic keys through this.
 */
export function rawText(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  return undefined
}

/** Free search text. The cap follows the backend `search()`. */
export function text(value: unknown, maxLength = 255): string | undefined {
  const raw = scalar(value)
  if (raw === undefined) return undefined

  const cleaned = raw.trim()
  if (cleaned === '') return undefined

  return cleaned.slice(0, maxLength)
}

/**
 * `?flag=true|false` as a boolean.
 *
 * The query string carries text; the boolean `true` shows up when the router itself
 * rewrites the URL from state. Both are accepted.
 */
export function flag(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false

  return undefined
}

/** One of a closed list, or nothing. */
export function choice<TOption extends string>(
  value: unknown,
  options: ReadonlyArray<TOption>,
): TOption | undefined {
  const raw = scalar(value)
  if (raw === undefined) return undefined

  return options.find((option) => option === raw)
}

/** Comma-separated list (`?statuses=ACTIVE,INACTIVE`). */
export function list(value: unknown): string | undefined {
  return text(value, 2048)
}

// No `search`: the records screen (the only consumer of `dynamicFilters`)
// has no global search, and a field with slug `search` is a filter like any other.
const KNOWN_SEARCH_KEYS = new Set(['page', 'perPage', 'trashed', 'favorites'])

/**
 * The `order-<column>` keys of a list.
 *
 * lowcodejs sorts with one param per column, not with the
 * `sort`+`direction` pair. The backend closes the column list; here only the
 * **direction** is checked, which is what the table reads to draw the arrow.
 */
export function sortDirections(
  params: Record<string, unknown>,
): Record<string, 'asc' | 'desc'> {
  const orders: Record<string, 'asc' | 'desc'> = {}

  for (const [key, value] of Object.entries(params)) {
    if (!key.startsWith('order-')) continue
    if (typeof value !== 'string') continue

    const direction = SORT_DIRECTIONS[value]
    if (direction) orders[key] = direction
  }

  return orders
}

/** Only the `order-*` keys of `keys`: what the list knows how to sort. */
export function pickSortDirections(
  params: Record<string, unknown>,
  keys: ReadonlyArray<string>,
): Record<string, 'asc' | 'desc'> {
  const all = sortDirections(params)
  const picked: Record<string, 'asc' | 'desc'> = {}
  for (const key of keys) {
    const direction = all[key]
    if (direction) picked[key] = direction
  }
  return picked
}

/**
 * The `?date-range-initial=&date-range-final=` date filter as the range
 * the API reads: from the start of the first day to the end of the last, in the local time zone.
 */
export function dateRangeFilter(
  initial: string | undefined,
  final: string | undefined,
): { 'date-from'?: string; 'date-to'?: string } {
  const range: { 'date-from'?: string; 'date-to'?: string } = {}
  if (initial)
    range['date-from'] = new Date(`${initial}T00:00:00`).toISOString()
  if (final) range['date-to'] = new Date(`${final}T23:59:59.999`).toISOString()
  return range
}

/** The browser time zone: it decides where "today" starts on the server. */
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * The longest accepted filter name: the field slug plus the range suffix.
 *
 * The date field generates `<slug>-initial` and `<slug>-final`, and both match
 * `FIELD_SLUG_PATTERN` itself (they are one more hyphen-separated segment).
 */
const FILTER_KEY_MAX_LENGTH = FIELD_SLUG_MAX_LENGTH + '-initial'.length

/**
 * Does the key have a field slug shape?
 *
 * Without this, **any** `?key=value` pair in the URL became a filter and went on to
 * the API: pasting a link was enough to probe the backend filter surface
 * with `__proto__`, `$where` or a subdocument path. The legitimate key is
 * the slug of a configured field, and the slug already has a closed shape.
 *
 * The check is of **shape**, not existence: the router `validateSearch`
 * is synchronous and runs before the table arrives, so the real field list
 * is not available here. The backend checks existence.
 */
function isFilterKey(key: string): boolean {
  if (key.length > FILTER_KEY_MAX_LENGTH) return false
  return FIELD_SLUG_PATTERN.test(key)
}

/**
 * The filter keys the screen builds at runtime.
 *
 * In a low-code table the filter is a user-configured field, so the
 * key is its slug (`?tipo=<id>`, `?data-de-inicio-initial=<date>`) and cannot
 * be declared in full in `validateSearch`. Since the
 * `validateSearch` return **is** the search object, what does not come back from here is erased from the
 * URL; that was what Zod's `.catchall()` covered before the hand-written validator.
 *
 * The known ones stay out because each has its own checker: `page` and
 * `perPage` are numbers, `trashed` is a boolean and `order-*` is a direction.
 */
export function dynamicFilters(
  params: Record<string, unknown>,
): Record<string, string> {
  const filters: Record<string, string> = {}

  for (const [key, value] of Object.entries(params)) {
    if (KNOWN_SEARCH_KEYS.has(key)) continue
    if (key.startsWith('order-')) continue
    if (!isFilterKey(key)) continue

    // The router converts `?inteiro=6` to a number: it goes back to text, or the
    // numeric field filter pasted in the URL vanished.
    let raw = value
    if (typeof value === 'number' && Number.isFinite(value)) {
      raw = String(value)
    }
    if (typeof raw !== 'string') continue

    // A cleared filter leaves the URL instead of becoming an empty key.
    const cleaned = text(raw, 2048)
    if (!cleaned) continue

    filters[key] = cleaned
  }

  return filters
}

/**
 * The two indexes every list screen needs in `validateSearch`: the
 * filter screens read the key at runtime, and the order columns are narrower
 * than the general index, which is what the query payload expects. It was
 * what Zod's `.catchall()` gave, and the nine list routes repeated it in
 * full, with the comment along.
 */
export type SearchIndexes = {
  [key: string]: string | number | boolean | undefined
  [order: `order-${string}`]: 'asc' | 'desc' | undefined
}

/**
 * The `validateSearch` type of a list route: the indexes above plus the
 * fields **that** screen accepts.
 *
 */
export type RouteSearch<TFields> = Merge<SearchIndexes, TFields>

export type ListSearch = {
  page?: number
  perPage?: number
  search?: string
  trashed?: boolean
}

/**
 * The four filters every list has.
 *
 * Whoever needs more adds to the object this function returns; that is what
 * keeps each route declaring only what it accepts, instead of a global set
 * that would promise filters half the screens do not know.
 */
export function listSearch(params: Record<string, unknown>): ListSearch {
  return {
    page: page(params.page),
    perPage: perPage(params.perPage),
    search: text(params.search),
    trashed: flag(params.trashed),
  }
}

/**
 * The query string, ignoring what was not filled in.
 *
 * Drops by **falsiness** and not by `!== undefined`: the value may arrive
 * `null` (the filter exists in the URL and is cleared) or `''`, and `String(null)` would become
 * the text "null" in the filter. But a number passes even when zero: `min=0` is the
 * most restrictive range of all, and the truthiness test alone would turn it
 * into "no floor".
 * A boolean passes even when `false`, for the same reason: `resolved=false` is the
 * "Em aberto" list, and without it the API lists everything (ERRLOG-01).
 *
 * It lives here, and not in the transport: `http.ts` answers for how the request goes out
 * and how the error comes back; what each endpoint's path and query are is a matter for the
 * contract layer and for whoever builds list URLs.
 */
export function search(params: RowRawFilters): string {
  const entries = Object.entries(params).filter(
    ([, value]) =>
      typeof value === 'number' || typeof value === 'boolean' || Boolean(value),
  )

  if (entries.length === 0) return ''

  return '?'.concat(
    new URLSearchParams(
      entries.map(([key, value]) => [key, String(value)]),
    ).toString(),
  )
}

type SearchScalar = string | number | boolean | undefined

/** The validated search of a list with the extra filters `TExtras`. */
type ListSearchOf<TExtras> = RouteSearch<Merge<ListSearch, Partial<TExtras>>>

/** The text keys of `keys` plus what `parse` reads. */
type ExtraSearch<TKeys extends ReadonlyArray<string>, TParsed> = Merge<
  Partial<Record<TKeys[number], string>>,
  Partial<TParsed>
>

/** The declared text keys, read by `text()`. */
function textsOf<const TKeys extends ReadonlyArray<string>>(
  keys: TKeys,
  params: Record<string, unknown>,
): Partial<Record<TKeys[number], string>> {
  const texts: Partial<Record<TKeys[number], string>> = {}
  keys.forEach((key: TKeys[number]) => {
    texts[key] = text(params[key])
  })
  return texts
}

/**
 * The `validateSearch` of a list (`_standards/frontend.md` §2.1): the text keys
 * **that** screen accepts go in `keys` (`as const`, so the type
 * knows each name), and what needs another read (`choice`, `list`) goes in
 * `parse`.
 */
export function withExtra<
  const TKeys extends ReadonlyArray<string>,
  TParsed extends Record<string, SearchScalar> = Record<never, never>,
>(
  keys: TKeys,
  parse?: (params: Record<string, unknown>) => TParsed,
): (
  params: Record<string, unknown>,
) => ListSearchOf<ExtraSearch<TKeys, TParsed>> {
  return listValidateSearch((params): ExtraSearch<TKeys, TParsed> => {
    let parsed: Partial<TParsed> = {}
    if (parse) parsed = parse(params)
    return { ...textsOf(keys, params), ...parsed }
  })
}

/**
 * The factory of a list `validateSearch`: the four filters every
 * screen has, plus the ones **that** screen declares, plus the `order-*` keys.
 *
 * It lives here, and not in each route, for the same reason as the helpers above: it can be
 * tested without the tree generator treating the test file as a route.
 * The **input** is partial and the output is complete; without that the router would
 * start requiring `search` on every navigation to the route.
 */
function listValidateSearch<
  TExtras extends Record<string, string | number | boolean | undefined>,
>(extras: (params: Record<string, unknown>) => TExtras) {
  // The input is `Record<string, unknown>` (what the router delivers), not
  // `RowRawFilters`: a pre-built function does not get the bivariance an
  // inline lambda would, so the type has to really match.
  //
  // `Partial` over the extras: `text()` returns `string | undefined`, but the
  // inferred key would be born required, and `navigate({ to })` without `search`
  // would start being rejected across the app.
  return (params: Record<string, unknown>): ListSearchOf<TExtras> => {
    const output: ListSearchOf<TExtras> = {
      ...listSearch(params),
      ...extras(params),
      ...sortDirections(params),
    }
    dropUnknownKeys(params, output)
    return output
  }
}

/**
 * Erases from the search what the checker rejected.
 *
 * TanStack Router builds the route search as `{ ...raw, ...validated }`:
 * a key `validateSearch` simply does not return keeps the raw
 * URL value. That is how `?$where=1` and `?order-name=sideways` reached the
 * loader and the API (the second became a 500 on SSR). Returning the key with
 * `undefined` makes the validated value win the merge.
 */
export function dropUnknownKeys(
  params: Record<string, unknown>,
  output: Record<string, unknown>,
): void {
  for (const key of Object.keys(params)) {
    if (!(key in output)) output[key] = undefined
  }
}

/**
 * The query as it arrived, only with the values a list understands. It serves as the
 * `validateSearch` of a generic route (the tools one) that does not know the
 * filters of whoever lives in it: the tool coerces the rest with `withExtra`.
 */
export function rawFilters(params: Record<string, unknown>): RowRawFilters {
  const filters: RowRawFilters = {}
  for (const [key, value] of Object.entries(params)) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      filters[key] = value
    }
  }
  return filters
}

/**
 * The records list query, kept for the record "Voltar".
 *
 * The record opens with only the `_id` in the URL; without this "Voltar" went to the raw
 * `/tables/<slug>`, and the list reopened on page 1 without the filters the
 * person left from. `sessionStorage` and not route state: the record also opens
 * from a direct link, and then there is nowhere to go back to; it falls on the clean list.
 *
 * Every read and write in `try`: blocked storage (private tab,
 * browser policy) only loses the convenience.
 */
function storageKey(slug: string): string {
  return 'table-list-search:'.concat(slug)
}

export function rememberListSearch(slug: string, searchStr: string): void {
  try {
    window.sessionStorage.setItem(storageKey(slug), searchStr)
  } catch {
    // Without storage, "Voltar" falls on the clean list.
  }
}

/** The list address with the query the person left from. */
export function listHref(slug: string): string {
  const base = '/tables/'.concat(encodeURIComponent(slug))
  try {
    const saved = window.sessionStorage.getItem(storageKey(slug)) ?? ''
    if (saved.startsWith('?')) return base.concat(saved)
  } catch {
    // Idem.
  }
  return base
}

/**
 * The URL search with **one** order: removes every previous `order-*` and writes the
 * new one. Sorting another column added keys to the URL, the API sorted by the
 * first, and the column chosen last seemed to sort nothing.
 */
export function withSingleOrder(
  state: RowRawFilters,
  orderKey: string,
  direction: 'asc' | 'desc',
): RowRawFilters {
  const next: RowRawFilters = {}
  for (const [key, value] of Object.entries(state)) {
    if (key.startsWith('order-')) continue
    next[key] = value
  }
  next[orderKey] = direction
  // New order, another first page: staying on page N showed an arbitrary
  // slice of the result.
  next.page = 1
  return next
}
