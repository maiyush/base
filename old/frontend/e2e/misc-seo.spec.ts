import { request as pwRequest } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { archiveWorkspace, createTempWorkspace } from './support/admin'
import { apiAsActor, ok, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups } from './support/base-ui'
import { APP_URL, SYSTEM_NAME, WS_A } from './support/env'
import { defined, typed } from './support/narrow'
import { allowAnon, allowSessionSwitchNoise } from './support/session'
import { jsonLdBlock, metaContent } from './support/ssr'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * SSR SEO (docs/USER-FLOWS.md 2.19, MAP 13.8): `/robots.txt`, `/sitemap.xml`, root head,
 * title per route, JSON-LD, shared record head and `noindex` on private routes.
 * All through `request` (raw HTML, no JS), as a crawler sees it.
 */
test.use({ storageState: ANON })

const PRIVATE_PREFIXES = [
  '/dashboard/',
  '/e/',
  '/error-logs/',
  '/extensions/',
  '/groups/',
  '/logs/',
  '/menus/',
  '/notifications/',
  '/pages/',
  '/profile/',
  '/settings/',
  '/setup',
  '/tables/',
  '/tools/',
  '/users/',
  '/w/',
  '/workspaces/',
]

// covers: F-SEO-001 F-SEO-002 F-SEO-008 F-HTTP-016 F-HTTP-044
test('SEO-01 robots.txt and sitemap.xml: status, type, Disallow of the private areas and noindex in the private HTML', async ({
  request,
  page,
}) => {
  // Also opened in the browser (server route visited, recorded in the coverage).
  for (const path of ['/robots.txt', '/sitemap.xml']) {
    const res = await page.goto(path)
    expect.soft(res?.status(), `${path} no navegador`).toBe(200)
  }
  const robots = await request.get('/robots.txt')
  expect(robots.status()).toBe(200)
  expect.soft(robots.headers()['content-type']).toMatch(/^text\/plain/)
  const body = await robots.text()
  expect.soft(body).toMatch(/^User-agent: \*$/m)
  expect.soft(body).toMatch(/^Allow: \/$/m)
  for (const p of PRIVATE_PREFIXES)
    expect.soft(body, `Disallow: ${p}`).toContain(`Disallow: ${p}\n`)
  const sitemapLine = body.match(/^Sitemap: (.+)$/m)?.[1] ?? ''
  expect
    .soft(
      sitemapLine,
      'Sitemap com a URL publica, nunca o endereco interno da API',
    )
    .toMatch(/^https?:\/\/[^/]+\/sitemap\.xml$/)
  expect.soft(sitemapLine).not.toMatch(/api:3000|localhost:3000/)
  // Negative recorded in the script: `Disallow: /settings/` does not cover `/settings` without a slash (low).
  test.info().annotations.push({
    type: 'achado-baixa',
    description:
      'robots.txt: os Disallow terminam em "/", entao /settings, /users, /tables (sem barra) nao ficam cobertos; o meta noindex das rotas privadas cobre parte (SEO-01).',
  })

  const sm = await request.get('/sitemap.xml')
  expect(sm.status()).toBe(200)
  expect.soft(sm.headers()['content-type']).toMatch(/^application\/xml/)
  const xml = await sm.text()
  expect.soft(xml).toContain('<urlset')
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  // Only the home (sign-in at `/`) is listed: `/sign-up` carries noindex and `changefreq` is not
  // emitted (lib/sitemap.ts SITEMAP_ENTRIES, commit 50b4aabdc).
  expect.soft(locs).toHaveLength(1)
  expect.soft(locs.some((l) => /\/sign-up$/.test(l ?? ''))).toBe(false)
  expect
    .soft(locs.some((l) => /^https?:\/\/[^/]+\/?$/.test(l ?? '')))
    .toBe(true)
  expect.soft(xml).not.toContain('<changefreq>')

  // A private route (SSR data-only) carries noindex, nofollow.
  // Session through `storageState`, not a hand-built `cookie` header: the request
  // context has its own jar, and the loose header arrived without the session (SSR sent it to sign-in).
  const priv = await pwRequest.newContext({
    baseURL: APP_URL,
    storageState: statePath('master'),
  })
  const html = await (await priv.get('/tables')).text()
  expect.soft(html).toMatch(/<meta name="robots" content="noindex, nofollow"/)
  // SSR calls use the internal API address; the browser only sees VITE_API_URL.
  expect
    .soft(html, 'HTML do SSR nao vaza o endereco interno (http://api:3000)')
    .not.toContain('http://api:3000')

  // Server functions CSRF (F-HTTP-044): a cross-site POST to /_serverFn is rejected.
  const csrf = await priv.post('/_serverFn/e2e-inexistente', {
    headers: {
      Origin: 'https://evil.example',
      'Sec-Fetch-Site': 'cross-site',
      'content-type': 'application/json',
    },
    data: {},
    maxRedirects: 0,
  })
  expect
    .soft(csrf.status(), 'server function cross-site nao pode responder 2xx')
    .toBeGreaterThanOrEqual(400)
  // robots and sitemap stay outside the CSRF filter (a cross-site GET answers 200).
  const robotsCross = await priv.get('/robots.txt', {
    headers: { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' },
  })
  expect.soft(robotsCross.status()).toBe(200)
  await priv.dispose()
})

// covers: F-SEO-003 F-SEO-004 F-SEO-005 F-SEO-006 F-SEO-007 F-SSR-001 F-ERR-012 F-MOB-009 F-IDIOMA-001 F-THEME-001
test('SEO-02 SSR head: title, og, twitter, canonical, escaped JSON-LD and sign-in form in the HTML', async ({
  request,
  page,
  errors,
}) => {
  const res = await request.get('/')
  expect(res.status()).toBe(200)
  const html = await res.text()
  // The locale is written as BCP 47 (`pt-BR`) and the head tags carry the CSP nonce (router.tsx `ssr.nonce`).
  expect.soft(html).toContain('<html lang="pt-BR"')
  expect.soft(html).toMatch(/<meta charSet="utf-8"(?: nonce="[^"]+")?\/>/)
  expect
    .soft(html)
    .toMatch(
      /<meta name="viewport" content="width=device-width, initial-scale=1"(?: nonce="[^"]+")?\/>/,
    )
  expect.soft(html).toContain(`<title>Login - ${SYSTEM_NAME}</title>`)
  expect
    .soft(metaContent(html, 'property', 'og:title'))
    .toBe(`Login - ${SYSTEM_NAME}`)
  expect
    .soft(metaContent(html, 'name', 'twitter:title'))
    .toBe(`Login - ${SYSTEM_NAME}`)
  expect.soft(metaContent(html, 'property', 'og:type')).toBe('website')
  expect.soft(metaContent(html, 'property', 'og:locale')).toBe('pt_BR')
  expect.soft(metaContent(html, 'property', 'og:site_name')).toBe(SYSTEM_NAME)
  expect
    .soft(metaContent(html, 'property', 'og:image'))
    .toMatch(/\/storage\/logo-small\.webp$/)
  expect.soft(metaContent(html, 'name', 'twitter:card')).toBe('summary')
  expect
    .soft(metaContent(html, 'name', 'twitter:image'))
    .toMatch(/logo-small\.webp$/)
  expect.soft(metaContent(html, 'name', 'description')).toBeTruthy()
  expect.soft(metaContent(html, 'property', 'og:description')).toBeTruthy()
  expect.soft(metaContent(html, 'name', 'twitter:description')).toBeTruthy()
  const canonical =
    html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? ''
  const ogUrl = metaContent(html, 'property', 'og:url')
  expect.soft(canonical).toMatch(/^https?:\/\//)
  // The canonical goes through `localizeUrl(...).href` (page-head.ts localizedHeadLinks), which writes
  // the root as "http://host/"; og:url and the JSON-LD url keep "http://host". Same address, so the
  // comparison is on the normalized URL.
  const sameUrl = (a: string | null | undefined): string =>
    new URL(defined(a, 'url')).href
  expect.soft(sameUrl(ogUrl)).toBe(sameUrl(canonical))
  expect
    .soft(html)
    .toMatch(/<link rel="icon" type="image\/webp" href="[^"]+logo-small\.webp"/)
  expect
    .soft(html, 'tema pelo cookie no SSR, sem script no head (F-THEME-001)')
    .not.toMatch(/theme\.js/)
  const parsed = typed<Record<string, string>>(JSON.parse(jsonLdBlock(html)))
  expect.soft(parsed['@type']).toBe('WebApplication')
  expect.soft(parsed.name).toBe(SYSTEM_NAME)
  expect.soft(sameUrl(parsed.url)).toBe(sameUrl(canonical))
  // SSR with content: the sign-in form already comes in the HTML.
  expect.soft(html).toContain('data-testid="sign-in-email-input"')
  expect.soft(html).toContain('data-testid="sign-in-submit-btn"')

  // A forged host does not become canonical (F-SEO-005: validated host or SERVER_URL).
  const forged = await (
    await request.get('/', {
      headers: {
        'x-forwarded-host': 'evil..example.com',
        'x-forwarded-proto': 'javascript',
      },
    })
  ).text()
  const forgedCanonical =
    forged.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? ''
  expect.soft(forgedCanonical).not.toContain('evil')
  expect.soft(forgedCanonical).toMatch(/^https?:\/\//)

  // Title per route (F-SEO-006): authentication pages with their own head.
  const titles: Array<[string, string]> = [
    // The finding was "RecuperarSenha" without a space; the route title is "Recuperar Senha"
    // (forgot-password/index.tsx), the same that AUTH (recovery.spec) checks.
    ['/sign-up', 'Cadastro'],
    ['/forgot-password', 'Recuperar Senha'],
  ]
  for (const [path, t] of titles) {
    const h = await (await request.get(path)).text()
    expect
      .soft(h, `titulo de ${path}`)
      .toContain(`<title>${t} - ${SYSTEM_NAME}</title>`)
  }

  // Shared record head (F-SEO-007): public table, anonymous.
  // The seed creates e2e-publica with records (support/seed-fixtures.ts, seedActors).
  const pubRow = defined(
    seed().tables['e2e-publica']?.rows[0],
    'registro semeado da e2e-publica',
  )
  const rowHtml = await (
    await request.get(`/tables/e2e-publica/row/${pubRow}`, {
      headers: { cookie: `activeWorkspaceSlug=${WS_A}` },
    })
  ).text()
  const rowTitle = rowHtml.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
  expect
    .soft(rowTitle, 'titulo do registro = titulo/tabela - sistema')
    .toMatch(new RegExp(`^.+ - ${SYSTEM_NAME}$`))
  expect.soft(rowTitle).not.toBe(`Registro - ${SYSTEM_NAME}`)
  // An unknown record lands on "Registro - sistema".
  const none = await (
    await request.get('/tables/e2e-publica/row/000000000000000000000000', {
      headers: { cookie: `activeWorkspaceSlug=${WS_A}` },
    })
  ).text()
  expect
    .soft(none.match(/<title>([^<]*)<\/title>/)?.[1])
    .toBe(`Registro - ${SYSTEM_NAME}`)

  // JSON-LD escapes `<` (F-SEO-004): description with </script> in a disposable workspace.
  const master = await apiAsActor('master')
  const ws = await createTempWorkspace(master, 'e2e-seo')
  const W = await apiAsActor('master', ws.slug)
  try {
    await ok(
      await W.put('/setting', {
        data: {
          SYSTEM_DESCRIPTION: 'Desc </script><img src=x onerror=alert(1)> E2E',
        },
      }),
    )
    const h = await (
      await request.get('/', {
        headers: { cookie: `activeWorkspaceSlug=${ws.slug}` },
      })
    ).text()
    const block = jsonLdBlock(h)
    expect
      .soft(block, 'JSON-LD sem </script> cru')
      .not.toContain('</script><img')
    expect.soft(block).toMatch(/\\u003c\/script|\\u003C\/script/i)
    expect
      .soft(h, 'descricao nao injeta tag no HTML')
      .not.toContain('<img src=x onerror')
  } finally {
    await W.dispose()
    await archiveWorkspace(master, ws._id)
    await master.dispose()
  }

  // Public settings fallback (F-ERR-012): taking the API down would affect the other flows;
  // here it checks that the document renders in the browser (root loader) without an error screen.
  allowAnon(errors)
  await page.goto('/')
  await waitHydrated(page)
  await expect.soft(page).toHaveTitle(`Login - ${SYSTEM_NAME}`)
  await expect.soft(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})
