import { RichText } from '@lowcodejs/shared'

export type SitemapEntry = Readonly<{
  /** Path from the site root, starting with `/`. */
  path: string
  /** Last change of the page (ISO 8601), only when a real date is known. */
  lastmod?: string
}>

/**
 * The pages a crawler may index: canonical, public and without `noindex`.
 * Only the home page (the sign-in at `/`); `/sign-up` is a form and carries
 * `noindex` (`robotsMeta` in `lib/page-head.ts`), and the shared record pages
 * are reached by their links, not enumerated here.
 */
export const SITEMAP_ENTRIES: ReadonlyArray<SitemapEntry> = [{ path: '/' }]

/** How long a cache may keep `robots.txt` and the sitemap. */
export const SEO_FILE_CACHE_CONTROL = 'public, max-age=3600'

/** The `sitemap.xml` body for the site at `appUrl`. */
export function buildSitemapXml(
  appUrl: string,
  entries: ReadonlyArray<SitemapEntry>,
): string {
  const base = appUrl.replace(/\/+$/, '')
  const urls = entries.map((entry) => {
    const lines = [
      `    <loc>${RichText.escapeAttribute(base + entry.path)}</loc>`,
    ]
    if (entry.lastmod)
      lines.push(
        `    <lastmod>${RichText.escapeAttribute(entry.lastmod)}</lastmod>`,
      )
    return ['  <url>', ...lines, '  </url>'].join('\n')
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/**
 * The `robots.txt` body. Outside production nothing is indexed (`Disallow:
 * /`), so a dev or preview server never competes with the real site. In
 * production the private prefixes are closed and the rest stays open.
 */
export function buildRobotsTxt(input: {
  readonly appUrl: string
  readonly production: boolean
  readonly privatePrefixes: ReadonlyArray<string>
}): string {
  const base = input.appUrl.replace(/\/+$/, '')
  if (!input.production) return 'User-agent: *\nDisallow: /\n'
  const disallow = input.privatePrefixes.map((prefix) => `Disallow: ${prefix}`)
  return [
    'User-agent: *',
    'Allow: /',
    ...disallow,
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n')
}
