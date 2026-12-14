import { ANON, statePath } from './support/actors'
import { seed } from './support/api'
import { waitHydrated } from './support/auth'
import { openFromSidebar } from './support/base-ui'
import { SYSTEM_NAME, WS_A, WS_B } from './support/env'
import { defined } from './support/narrow'
import { capture, rawHtml, titleOf } from './support/ssr'
import { annotateWhen, expect, test } from './support/test'

/**
 * Cross-cutting SSR, network and performance cases (docs/USER-FLOWS.md section 3: X-02, X-03, X-04;
 * MAP 13.4 and 13.9). The raw HTML comes through `request` with the actor's cookies; navigation, through a
 * clean context, recording every fetch/xhr until `networkidle`.
 */

// The `page` of these tests is the master's: the "signed in" part of X-02 and X-03/X-04 open private screens
// through the sidebar. Without this the `page` was born anonymous (the project has no default storageState) and
// navigation landed on sign-in. The anonymous parts use their own context with ANON.
test.use({ storageState: statePath('master') })

// covers: F-SSR-001 F-SSR-003 F-SSR-004 F-SSR-007 F-THEME-002 F-HTTP-014 F-HTTP-026 F-STORE-001 F-HTTP-040
test('X-02 SSR: first load with content/dehydrated state and no hydration warning', async ({
  browser,
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const s = seed()
  // Private routes (ssr data-only): 200, <title> and the dehydrated cache, without the component.
  const priv: Array<{ path: string; title: string; data: string }> = [
    // `/tables` without search goes through the perPage/order-* 307; the seed has 16 tables and its own land on the
    // 2nd page of the default (10, newest first), so the data is read with perPage=50.
    // Tab title comes from tables_page_title ("Tabelas"); the table detail uses the table name (tables/$slug/index.tsx head).
    {
      path: '/tables',
      title: `Tabelas - ${SYSTEM_NAME}`,
      data: '"tables"',
    },
    {
      path: '/tables?perPage=50',
      title: `Tabelas - ${SYSTEM_NAME}`,
      data: 'e2e-todos-campos',
    },
    {
      path: '/tables/e2e-todos-campos',
      title: `E2E Todos Campos - ${SYSTEM_NAME}`,
      data: 'situacao',
    },
    {
      path: '/users',
      title: `Usuários - ${SYSTEM_NAME}`,
      data: 'admin@e2e.local',
    },
    {
      path: '/settings',
      title: `Configurações - ${SYSTEM_NAME}`,
      data: 'STORAGE_DRIVER',
    },
  ]
  for (const p of priv) {
    const { status, html } = await rawHtml(p.path, 'master')
    expect.soft(status, `${p.path} 200`).toBe(200)
    expect.soft(titleOf(html), `${p.path} titulo`).toBe(p.title)
    expect
      .soft(
        html.includes(p.data),
        `${p.path}: dados do loader desidratados no HTML (${p.data})`,
      )
      .toBe(true)
    expect
      .soft(html, `${p.path}: componente nao renderiza no servidor (data-only)`)
      .not.toContain('data-testid="app-sidebar"')
  }
  // F5 with the workspace cookie: data from the right workspace.
  const a = await rawHtml('/tables?perPage=50', 'master', WS_A)
  const b = await rawHtml('/tables?perPage=50', 'master', WS_B)
  expect
    .soft(a.html.includes('e2e-alvo'), 'ambiente A traz as tabelas de A')
    .toBe(true)
  expect
    .soft(
      b.html.includes('e2e-outro-privada'),
      'ambiente B traz as tabelas de B',
    )
    .toBe(true)
  expect
    .soft(
      b.html.includes('e2e-todos-campos'),
      'ambiente B nao traz tabela de A',
    )
    .toBe(false)

  // Anonymous routes that render on the server: the screen title is already in the HTML.
  const login = await rawHtml('/', 'anon')
  const ssrTitle =
    login.html.match(/data-slot="card-title"[^>]*>([^<]*)</)?.[1] ?? ''
  expect.soft(ssrTitle, 'login: titulo do card no HTML do SSR').toBe('Entrar')
  const pub = await rawHtml('/tables/e2e-publica', 'anon')
  expect.soft(pub.status).toBe(200)
  expect.soft(titleOf(pub.html)).toBe(`Tabela - ${SYSTEM_NAME}`)

  // In the browser: no hydration warning and the same text as SSR.
  const anon = await browser.newContext({ storageState: ANON })
  const ap = await anon.newPage()
  const hydration: Array<string> = []
  ap.on('console', (m) => {
    if (/hydrat|did not match|server rendered HTML/i.test(m.text()))
      hydration.push(m.text())
  })
  await ap.goto('/')
  await waitHydrated(ap)
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await ap.waitForLoadState('networkidle').catch(() => null)
  await expect
    .soft(ap.locator('[data-slot="card-title"]').first())
    .toHaveText(ssrTitle)
  await ap.goto('/tables/e2e-publica')
  await waitHydrated(ap)
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await ap.waitForLoadState('networkidle').catch(() => null)
  expect.soft(hydration, 'anonimo: nenhum aviso de hidratacao').toEqual([])
  await anon.close()

  for (const path of [
    '/tables',
    '/tables/e2e-todos-campos',
    '/users',
    '/settings',
    '/tables/e2e-forum',
  ]) {
    await page.goto(path)
    await waitHydrated(page)
    // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
    await page.waitForLoadState('networkidle').catch(() => null)
  }
  // X-Workspace header on the browser request = workspace cookie.
  const req = page.waitForRequest((r) => /\/tables\/paginated/.test(r.url()))
  await openFromSidebar(page, 'Tabelas')
  const sent = await req.catch(() => null)
  expect
    .soft(
      errors.all().filter((e) => e.kind === 'hydration'),
      'logado: nenhum aviso de hidratacao',
    )
    .toEqual([])
  errors.allow({ kind: 'dup-request' })
  expect.soft(errors.unexpected()).toEqual([])
  test.skip(
    sent === null,
    'a lista veio do cache: o navegador nao pediu /tables/paginated',
  )
  expect
    .soft(
      defined(sent).headers()['x-workspace'],
      'X-Workspace = ambiente do cookie',
    )
    .toBe(s.WS_A)
})

// The app liveness probe (src/routes/health-check.ts): no auth, no API call, never cached. It is a server route
// without a screen, and only a real navigation puts it in the route coverage (zz-coverage).
test('X-02b /health-check: 200, {"status":"ok"} and Cache-Control no-store', async ({
  page,
}) => {
  const res = defined(await page.goto('/health-check'))
  expect.soft(res.status()).toBe(200)
  expect.soft(res.headers()['cache-control']).toBe('no-store')
  expect.soft(await res.json()).toEqual({ status: 'ok' })
})

/** `rowsLimit`: rows/paginated GETs accepted on the screen (1 on table screens, which SSR already seeds). */
type Screen = { name: string; path: string; rowsLimit: number }

// covers: F-HTTP-038 F-HTTP-042 F-SSR-002 F-SSR-003
test('X-03 network: no duplicate request when opening the main screens (screen x requests table)', async ({
  browser,
  page,
  errors,
}) => {
  test.setTimeout(420_000)
  const s = seed()
  const row = s.tables['e2e-todos-campos']?.rows[0]
  const screens: Array<Screen> = [
    { name: 'lista de tabelas', path: '/tables', rowsLimit: Infinity },
    ...[
      'e2e-alvo',
      'e2e-galeria',
      'e2e-card',
      'e2e-mosaico',
      'e2e-documento',
      'e2e-kanban',
      'e2e-gantt',
      'e2e-forum',
      'e2e-calendario',
    ].map((slug) => ({
      name: `tabela ${slug}`,
      path: `/tables/${slug}`,
      rowsLimit: 1,
    })),
    ...[row].filter(Boolean).map((id) => ({
      name: 'detalhe de registro',
      path: `/tables/e2e-todos-campos/row/${id}`,
      rowsLimit: 1,
    })),
    { name: 'usuarios', path: '/users', rowsLimit: Infinity },
    { name: 'menus', path: '/menus', rowsLimit: Infinity },
    { name: 'configuracoes', path: '/settings', rowsLimit: Infinity },
    { name: 'perfil', path: '/profile', rowsLimit: Infinity },
  ]
  const table: Array<string> = [
    '| Tela | GET fetch/xhr | Duplicadas | rows/paginated | accounts/profile no cliente |',
    '|---|---|---|---|---|',
  ]
  for (const sc of screens) {
    const { gets, close } = await capture(browser, sc.path)
    const counts = new Map<string, number>()
    for (const g of gets) counts.set(g, (counts.get(g) ?? 0) + 1)
    const dups = [...counts.entries()]
      .filter(([, n]) => n > 1)
      .map(([u, n]) => `${u} x${n}`)
    const rowsPag = gets.filter((g) => /\/rows\/paginated/.test(g)).length
    const sess = gets.filter((g) =>
      /^\/(authentication\/accounts|profile)(\?|$)/.test(g),
    ).length
    table.push(
      `| ${sc.name} | ${gets.length} | ${dups.join('<br>') || '-'} | ${rowsPag} | ${sess} |`,
    )
    expect.soft(dups, `${sc.name}: GET identico repetido`).toEqual([])
    expect
      .soft(
        rowsPag,
        `${sc.name}: GET rows/paginated no maximo ${sc.rowsLimit} (SSR ja semeia)`,
      )
      .toBeLessThanOrEqual(sc.rowsLimit)
    expect
      .soft(
        sess,
        `${sc.name}: /authentication/accounts e /profile nao repetem apos o SSR`,
      )
      .toBe(0)
    await close()
  }
  await test.info().attach('x03-rede.md', {
    body: table.join('\n'),
    contentType: 'text/markdown',
  })

  // Client navigation within staleTime (60 s) does not refetch the query; hover preloads (intent).
  await page.goto('/tables')
  await waitHydrated(page)
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  const after: Array<string> = []
  page.on('request', (r) => {
    if (r.method() === 'GET' && ['fetch', 'xhr'].includes(r.resourceType()))
      after.push(new URL(r.url()).pathname)
  })
  const usersLink = page
    .getByTestId('app-sidebar')
    .getByRole('link', { name: /^Usuários$/ })
  // The preload is the event itself: wait for it, and treat its absence as the measurement.
  const preload = page
    .waitForRequest((r) => new URL(r.url()).pathname === '/users/paginated', {
      timeout: 3_000,
    })
    .then(
      () => true,
      () => false,
    )
  await usersLink.hover()
  const preloaded = await preload
  test.info().annotations.push({
    type: 'medida',
    description: `preload no hover de "Usuários": ${(preloaded && 'sim') || 'nao'}`,
  })
  await usersLink.click()
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  await openFromSidebar(page, 'Tabelas')
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  const tablesAgain = after.filter((p) => p === '/tables/paginated').length
  expect
    .soft(
      tablesAgain,
      'voltar a /tables em < 60 s nao refaz GET /tables/paginated',
    )
    .toBe(0)
  errors.allow({ kind: 'dup-request' })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SSR-005
test('X-04 performance (smoke): other views chunks do not download on LIST; times and weight measured', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const scripts: Array<string> = []
  let requests = 0
  let bytes = 0
  page.on('response', (r) => {
    requests += 1
    if (r.request().resourceType() === 'script')
      scripts.push(new URL(r.url()).pathname)
  })
  page.on('requestfinished', async (req) => {
    const sz = await req.sizes().catch(() => null)
    if (sz) bytes += sz.responseBodySize + sz.responseHeadersSize
  })
  const t0 = Date.now()
  await page.goto('/tables/e2e-todos-campos')
  await waitHydrated(page)
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  const firstLoad = Date.now() - t0
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  const others = [
    'table-kanban-view',
    'table-forum-view',
    'table-calendar-view',
    'table-gantt-view',
    'table-document-view',
    'table-grid-view',
    'table-card-view',
    'table-mosaic-view',
  ]
  // The *-skeleton.tsx files are the Suspense fallback and enter the static import on purpose
  // (table-views/index.ts only re-exports the skeletons); what must not download is the view (React.lazy).
  for (const v of others)
    expect
      .soft(
        scripts.filter((s) => s.includes(v) && !s.includes('-skeleton')),
        `chunk de ${v} nao baixa na LIST`,
      )
      .toEqual([])
  const heavy = scripts.filter((s) =>
    /bpmn|dmn-js|monaco|@tiptap|prosemirror/i.test(s),
  )
  annotateWhen(heavy.length > 0, {
    type: 'achado-media',
    description: `X-04: modulos pesados baixados na LIST: ${[...new Set(heavy.map((h) => h.split('/').slice(-2).join('/')))].slice(0, 10).join(', ')}`,
  })

  // Client navigation: /tables -> row -> table-list-view visible.
  await page.goto('/tables?name=E2E%20Todos%20Campos')
  await waitHydrated(page)
  // eslint-disable-next-line playwright/no-networkidle -- lets late requests and console messages land before they are counted; no single event marks the end
  await page.waitForLoadState('networkidle').catch(() => null)
  const t1 = Date.now()
  // On the name: with `?name=` the filter panel opens and narrows the table, and the row
  // center lands on another control of the row (slug, "Copiar link"), which does not navigate.
  await page
    .getByTestId('tables-table')
    .getByRole('row')
    .filter({ hasText: 'E2E Todos Campos' })
    .first()
    .getByText('E2E Todos Campos', { exact: true })
    .click()
  await expect(page.getByTestId('table-list-view')).toBeVisible({
    timeout: 30_000,
  })
  const clientNav = Date.now() - t1
  const m = {
    primeiraCargaMs: firstLoad,
    navegacaoClienteMs: clientNav,
    requisicoes: requests,
    bytes,
    scripts: scripts.length,
  }
  await test.info().attach('x04-medidas.json', {
    body: JSON.stringify(m, null, 2),
    contentType: 'application/json',
  })
  test
    .info()
    .annotations.push({ type: 'medida', description: JSON.stringify(m) })
  annotateWhen(clientNav > 5000, {
    type: 'achado-media',
    description: `X-04: table-list-view levou ${clientNav} ms em navegacao cliente (> 5 s)`,
  })
  // Smoke: with the dev server warm, client navigation fits in 30 s (loose assertion).
  expect(clientNav).toBeLessThan(30_000)
  errors.allow({ kind: 'dup-request' })
  expect.soft(errors.unexpected()).toEqual([])
})
