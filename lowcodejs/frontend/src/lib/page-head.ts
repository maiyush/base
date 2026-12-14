import { apiOriginsOf } from '#/lib/content-security-policy'
import { isRecord } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'
import {
  baseLocale,
  getLocale,
  locales,
  localizeUrl,
} from '#/paraglide/runtime.js'
import type { Locale } from '#/paraglide/runtime.js'

type MetaTag = Record<string, string>
type HeadResult = { meta: Array<MetaTag> }
type HeadMatch = {
  loaderData?: unknown
  status?: string
  _notFound?: boolean
}
type HeadContext = { matches: Array<HeadMatch> }

/**
 * Did the navigation land on a "not found"? The router marks the route that threw
 * `notFound()` with `status: 'notFound'`, and the root with `_notFound` when it is
 * the one drawing the screen (a URL that matches no route). Without this the title
 * followed the route's ("Tabela"), or the system name, with the 404 screen.
 */
export function isNotFoundHead(matches: Array<HeadMatch>): boolean {
  return matches.some(
    (match) => match.status === 'notFound' || match._notFound === true,
  )
}

/**
 * A route `head` from an already resolved title.
 *
 * Separate from `createRouteHead` for the route whose title comes from `loaderData`
 * (the shared record): there the `head` is hand-written and calls this with the
 * record title.
 */
export function buildRouteHead(
  { matches }: HeadContext,
  options: {
    title: string
    description?: string
    /**
     * It goes before the system description: `"Tarefas · Plataforma Oficial"`.
     * It is what the shared link card shows below the title.
     */
    subtitle?: string
  },
): HeadResult {
  // The root `loaderData` arrives `unknown`: only the text it actually has.
  const root = matches[0]?.loaderData
  const systemName = rootText(root, 'systemName') || 'LowCodeJs'
  let title = options.title
  if (isNotFoundHead(matches)) title = m.common_not_found_title()
  const fullTitle = `${title} - ${systemName}`
  let desc = options.description
  if (options.subtitle) {
    const systemDescription =
      rootText(root, 'systemDescription') ||
      m.layout_page_head_default_description()
    desc = `${options.subtitle} · ${systemDescription}`
  }

  const meta: Array<MetaTag> = [{ title: fullTitle }]

  if (desc) {
    meta.push(
      { name: 'description', content: desc },
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: desc },
      { name: 'twitter:title', content: fullTitle },
      { name: 'twitter:description', content: desc },
    )
  } else {
    meta.push(
      { property: 'og:title', content: fullTitle },
      { name: 'twitter:title', content: fullTitle },
    )
  }

  return { meta }
}

/**
 * The text of `key` in the root `loaderData`, if it is text. The `head` of a
 * route receives the matches untyped (see `canonicalUrl`), so this file is the
 * boundary that reads them (`typescript.md` §2.1).
 */
export function rootText(
  loaderData: unknown,
  key: 'systemName' | 'systemDescription' | 'appUrl',
): string | undefined {
  if (!isRecord(loaderData)) return undefined
  const value = loaderData[key]
  if (typeof value !== 'string') return undefined
  return value
}

export function createRouteHead(options: {
  title: () => string
  description?: () => string
}): (ctx: HeadContext) => HeadResult {
  // The text is read at head time, in the request language (`i18n.md` §2).
  return (ctx): HeadResult =>
    buildRouteHead(ctx, {
      title: options.title(),
      description: options.description?.(),
    })
}

/**
 * `preconnect` to the API origin, which also serves the media
 * (`/storage/...`): the first request skips DNS, TCP and TLS. Nothing when the
 * address is malformed or is the page's own origin, which is already open.
 *
 * Without `crossorigin`: the API is called with credentials and images load
 * without CORS, and both use the credentialed connection pool.
 */
export function preconnectLinks(
  apiBaseUrl: string,
  appUrl: string,
): Array<{ rel: 'preconnect'; href: string }> {
  const [apiOrigin] = apiOriginsOf(apiBaseUrl)
  if (!apiOrigin) return []
  const [appOrigin] = apiOriginsOf(appUrl)
  if (apiOrigin === appOrigin) return []
  return [{ rel: 'preconnect', href: apiOrigin }]
}

/**
 * Query parameters that name the page instead of filtering it: the page
 * number of a list and the `_id` of the record a shared link opens
 * (`/tables/<slug>/row?_id=`). Filter and order never reach the canonical.
 */
const CANONICAL_PARAMS = ['_id', 'page'] as const

/**
 * The absolute canonical URL of the page the leaf match draws: the path
 * without trailing slash plus only the parameters of `CANONICAL_PARAMS`.
 * Nothing without the site address (the head cannot invent a host).
 */
// `leaf` is `unknown` on purpose: typing it as the router match makes the
// root `head` depend on every route's search type, and TypeScript resolves
// that cycle by turning the search of the whole tree into `unknown`.
export function canonicalUrl(
  appUrl: string,
  leaf: unknown,
): string | undefined {
  if (!appUrl || !isRecord(leaf) || typeof leaf.pathname !== 'string')
    return undefined
  const base = appUrl.replace(/\/+$/, '')
  let path = leaf.pathname.replace(/\/+$/, '')
  if (!path) path = '/'
  const params = new URLSearchParams()
  if (isRecord(leaf.search)) {
    for (const key of CANONICAL_PARAMS) {
      const value = leaf.search[key]
      if (typeof value === 'string' && value) params.set(key, value)
      if (typeof value === 'number' && value > 1) params.set(key, String(value))
    }
  }
  const query = params.toString()
  if (!query) return base + path
  return `${base}${path}?${query}`
}

/**
 * The `og:locale` of each language: Open Graph wants `language_TERRITORY`, and
 * pt-BR keeps the `pt_BR` every page published before the other languages.
 */
const OPEN_GRAPH_LOCALE = {
  'pt-BR': 'pt_BR',
  es: 'es_ES',
  en: 'en_US',
} as const satisfies Record<Locale, string>

/** The `og:locale` of the page, in the current language by default. */
export function openGraphLocale(locale: Locale = getLocale()): string {
  return OPEN_GRAPH_LOCALE[locale]
}

export type LocalizedHeadLink = Readonly<{
  rel: 'canonical' | 'alternate'
  href: string
  hrefLang?: string
}>

/**
 * The canonical of the page in the current language plus the reciprocal
 * `hreflang` of every language and `x-default` (the pt-BR address), all from
 * the same unprefixed canonical. `localizeUrl` takes and returns an absolute
 * URL, hence the `.href` (_standards/frontend.md §9.7;
 * _doc-lib/paraglide.md#/i18n-routing, https://paraglidejs.com/i18n-routing).
 * In pt-BR the canonical is the address it always was. Nothing without a
 * canonical: a 404 or an installation without its own address has none.
 */
export function localizedHeadLinks(
  canonical: string | undefined,
  locale: Locale = getLocale(),
): Array<LocalizedHeadLink> {
  if (!canonical) return []
  const links: Array<LocalizedHeadLink> = [
    { rel: 'canonical', href: localizeUrl(canonical, { locale }).href },
  ]
  for (const each of locales) {
    links.push({
      rel: 'alternate',
      hrefLang: each,
      href: localizeUrl(canonical, { locale: each }).href,
    })
  }
  links.push({
    rel: 'alternate',
    hrefLang: 'x-default',
    href: localizeUrl(canonical, { locale: baseLocale }).href,
  })
  return links
}

/** Route groups whose pages are forms, not content: never indexed. */
const NOINDEX_ROUTE_PREFIXES = ['/_authentication', '/setup'] as const

/**
 * The sign-in at `/` is the home page of every installation, under each
 * client's own domain, and search engines list it today: hiding it would take
 * the installation out of the results. It stays indexable.
 */
const INDEXABLE_ROUTE_IDS: ReadonlySet<string> = new Set([
  '/_authentication/_sign-in/',
])

/**
 * `robots: noindex, nofollow` for the sign-up and recovery forms,
 * the setup wizard, the "not found" screen, and every page of a build that is
 * not production (a dev or preview server never competes with the real
 * site). Every other page keeps the crawler default.
 */
export function robotsMeta(
  routeIds: ReadonlyArray<string>,
  notFound: boolean,
  production: boolean,
): Array<MetaTag> {
  const indexable = routeIds.some((routeId) => INDEXABLE_ROUTE_IDS.has(routeId))
  const formPage =
    !indexable &&
    routeIds.some((routeId) =>
      NOINDEX_ROUTE_PREFIXES.some((prefix) => routeId.startsWith(prefix)),
    )
  if (production && !formPage && !notFound) return []
  return [{ name: 'robots', content: 'noindex, nofollow' }]
}

export type BreadcrumbItem = Readonly<{ name: string; url: string }>

/**
 * The `BreadcrumbList` JSON-LD of a detail page, ready for `head().scripts`.
 * `<` is escaped: names come from user data, and a `</script>` in one would
 * close the tag.
 */
export function breadcrumbJsonLd(items: ReadonlyArray<BreadcrumbItem>): {
  type: 'application/ld+json'
  children: string
} {
  return {
    type: 'application/ld+json',
    children: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: item.url,
      })),
    }).replaceAll('<', '\\u003c'),
  }
}
