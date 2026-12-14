import type { Page } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { BELL_NAME } from './support/admin'
import {
  apiAsActor,
  createField,
  createRow,
  createTable,
  getTable,
  ok,
  putTable,
  seed,
} from './support/api'
import { waitHydrated } from './support/auth'
import { clientNav, dialog, openFromSidebar } from './support/base-ui'
import { API_URL, APP_URL, SYSTEM_NAME, WS_A, WS_B, uniq } from './support/env'
import { defined, typed } from './support/narrow'
import {
  allowAnon,
  allowSessionNoise,
  cookie,
  expandHistory,
  mockSetupIncomplete,
  searchInput,
  sidebarGo,
  title,
  trackApi,
} from './support/session'
import { expect, test } from './support/test'

/**
 * Routes (docs/TEST-PLAN.md section 1, F-RT-*): guards, redirects, tab titles, 404,
 * error, pending, SEO and entry by workspace. Each area is opened from the menu by whoever has access and by
 * URL by whoever does not. The flows the script covers (AUTH-*) live in the other specs of this folder.
 */

const PUB3 = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

/** The bar search in an area: present in lists, absent elsewhere. */
const SEARCH_EXPECTATION = {
  true: (page: Page, name: string): Promise<void> =>
    expect.soft(searchInput(page), `${name} mostra a busca`).toBeVisible(),
  false: (page: Page, name: string): Promise<void> =>
    expect.soft(searchInput(page), `${name} esconde a busca`).toHaveCount(0),
} satisfies Record<`${boolean}`, (page: Page, name: string) => Promise<void>>

test.describe('routes as master', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-RT-001 F-RT-003 F-RT-021 F-RT-022 F-RT-023 F-RT-026 F-RT-029 F-RT-033 F-RT-035 F-RT-037 F-RT-038
  // covers: F-RT-040 F-RT-041 F-RT-042 F-RT-075 F-RT-077 F-RT-078 F-RT-084 F-RT-085 F-RT-102
  test('RT-01 master opens each area from the side menu (title, perPage, search, noindex)', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    await page.goto('/tables')
    await expect(page.getByTestId('private-layout')).toBeVisible()
    await expect.soft(page).toHaveURL(/\/tables\?.*order-created-at=desc/)
    await expect
      .soft(page, 'perPage do Setting (10) injetado em /tables')
      .toHaveURL(/perPage=10/)
    await expect
      .soft(page, '/tables com head proprio')
      .toHaveTitle(title('Tabelas'))
    await expect
      .soft(page.locator('meta[name="robots"]'))
      .toHaveAttribute('content', 'noindex, nofollow')
    await expect.soft(searchInput(page), '/tables mostra a busca').toBeVisible()

    // The tab title is the area name; the search only shows in lists.
    const areas: Array<[string, RegExp, boolean]> = [
      ['Configurações', /\/settings$/, false],
      ['Menus', /\/menus\?perPage=10$/, true],
      ['Grupos', /\/groups\?perPage=10$/, true],
      ['Usuários', /\/users\?perPage=10$/, true],
      ['Ferramentas', /\/tools$/, false],
      ['Extensões', /\/extensions$/, false],
      ['Ambientes', /\/workspaces$/, true],
      ['Perfil', /\/profile$/, false],
    ]
    for (const [name, url, search] of areas) {
      await sidebarGo(page, name, url)
      await expect.soft(page, `titulo de ${name}`).toHaveTitle(title(name))
      await SEARCH_EXPECTATION[`${search}`](page, name)
    }
    // Back to Tables (the title was already checked on entry).
    await sidebarGo(page, 'Tabelas', /\/tables\?/)
    await SEARCH_EXPECTATION.true(page, 'Tabelas')

    // Histórico (submenu, privileged only).
    await openFromSidebar(page, /^Histórico$/)
    await page
      .getByTestId('app-sidebar')
      .getByRole('link', { name: 'Ações dos usuários' })
      .click()
    await expect(page).toHaveURL(/\/logs\?perPage=10$/)
    await expect.soft(page).toHaveTitle(title('Histórico de ações'))
    const sidebar = page.getByTestId('app-sidebar')
    await expandHistory(
      page,
      sidebar.getByRole('link', { name: 'Erros do sistema' }),
    )
    await sidebar.getByRole('link', { name: 'Erros do sistema' }).click()
    await expect(page).toHaveURL(/\/error-logs\?perPage=10$/)
    await expect.soft(page).toHaveTitle(title('Histórico de erros'))

    // Extension module (Repository).
    await sidebar.getByRole('link', { name: 'Repositório' }).click()
    await expect(page).toHaveURL(/\/e\/core\/repository$/)
    await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
    errors.allow({ kind: 'requestfailed' }) // the remote catalog may not answer without internet
    errors.allow({ kind: 'toast-error' })
    errors.allow({ kind: 'http', url: /repository|catalog/ })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-024 F-RT-025 F-RT-027 F-RT-028 F-RT-034 F-RT-036 F-RT-086 F-RT-087 F-RT-088 F-RT-089
  test('RT-04 details: user, group, log, error; 404 by id; search params coercion', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    const s = seed()
    const missing = '0123456789abcdef01234567'

    await page.goto('/users?page=1&perPage=5')
    await expect.soft(page, 'page=1 some da URL').not.toHaveURL(/page=1\b(?!0)/)
    await expect
      .soft(page, 'perPage explicito nao reentra no override')
      .toHaveURL(/perPage=5/)
    await page.goto('/users?page=abc')
    await expect.soft(page, 'page invalido cai fora').not.toHaveURL(/page=abc/)
    // A value outside asc|desc should be dropped; today it goes to the server (500) and becomes an error screen.
    errors.allow({ kind: 'http', status: 500, url: /\/users\/paginated/ })
    errors.allow({ kind: 'error-screen', text: /Algo deu errado/ })
    errors.allow({
      kind: 'console',
      text: /status of 500|Error in route match|%o/,
    })
    await page.goto('/users?order-name=sideways')
    await expect
      .soft(page, 'order-* so asc|desc')
      .not.toHaveURL(/order-name=sideways/)

    // Creation from the list (push).
    await page.goto('/users')
    await page
      .getByRole('link', { name: /Novo usuário|Criar usuário|Novo/ })
      .first()
      .click()
      .catch(async () => page.goto('/users/new'))
    await expect.soft(page).toHaveURL(/\/users\/new$/)
    await expect.soft(page, '/users/new sem head').toHaveTitle(SYSTEM_NAME)

    // Old URLs (bookmarks, links): creation and editing got their own URL.
    await page.goto('/users/create')
    await expect.soft(page).toHaveURL(/\/users\/new$/)
    await page.goto(`/users/${s.users.registered}?mode=edit`)
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/users/${s.users.registered}/edit$`))

    await page.goto(`/users/${s.users.registered}?mode=foo`)
    await expect(page).toHaveURL(new RegExp(`/users/${s.users.registered}$`))
    await expect
      .soft(page.getByText('registered@e2e.local').first())
      .toBeVisible()
    await page.goto(`/users/${missing}`)
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()

    await page.goto('/groups/new')
    await expect.soft(page).toHaveURL(/\/groups\/new$/)
    await page.goto('/groups/create')
    await expect.soft(page).toHaveURL(/\/groups\/new$/)
    // Old `?mode=edit` goes to `/edit`; a system group does not edit and goes back
    // to the detail.
    await page.goto(`/groups/${s.groups.REGISTERED}?mode=edit`)
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/groups/${s.groups.REGISTERED}$`))
    await page.goto(`/groups/${missing}`)
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()

    // The detail of an existing log and error is RT-04 detail, below.
    await page.goto(`/logs/${missing}`)
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
    await page.goto(`/error-logs/${missing}`)
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
    await expect.soft(page.getByText('Página não encontrada')).toBeVisible()
    await expect
      .soft(
        page.getByText(
          'O recurso que você procura não existe ou foi removido.',
        ),
      )
      .toBeVisible()
    await page.getByRole('link', { name: 'Voltar ao início' }).click()
    await expect.soft(page).toHaveURL(/\/tables/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // One test per history (playwright.dev/docs/test-parameterize): the detail only
  // exists with a recorded entry.
  for (const [path, head] of [
    ['logs', 'Detalhes do log'],
    ['error-logs', 'Detalhes do erro'],
  ] as const) {
    test(`RT-04 existing /${path} detail has its own title`, async ({
      page,
      errors,
    }) => {
      allowSessionNoise(errors)
      const api = await apiAsActor('master')
      const first = await ok<{ data: Array<{ _id: string }> }>(
        await api.get(`/${path}/paginated`, {
          params: { page: 1, perPage: 1 },
        }),
      )
      await api.dispose()
      const id = first.data[0]?._id
      test.skip(!id, `nenhum registro em /${path} nesta instalacao`)
      await page.goto(`/${path}/${id ?? ''}`)
      await expect.soft(page).toHaveTitle(title(head))
      await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    })
  }

  // covers: F-RT-030 F-RT-031 F-RT-032 F-RT-094
  test('RT-05 menu and page (menu MASTER only); /w/ link with the same cookie navigates without reload', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    const api = await apiAsActor('master')
    const name = `Pagina ${uniq()}`
    const body = `Conteudo ${uniq()}`
    // Visible only to the MASTER group: does not show in the other actors' sidebar.
    const menu = await ok<{ _id: string }>(
      await api.post('/menu', {
        data: {
          name,
          type: 'PAGE',
          html: `<p>${body}</p>`,
          visibility: { kind: 'GROUP', group: seed().groups.MASTER },
        },
      }),
    )
    try {
      await page.goto('/menus')
      await searchInput(page).fill(name)
      await page.keyboard.press('Enter')
      await expect
        .soft(page.getByRole('main').getByText(name).first())
        .toBeVisible()
      await page.goto('/menus/new')
      await expect.soft(page).toHaveURL(/\/menus\/new$/)
      await expect
        .soft(page, '/menus/new com head proprio')
        .toHaveTitle(new RegExp(`^Novo menu - ${SYSTEM_NAME}$`))
      // URLs antigas (favoritos, links) seguem valendo.
      await page.goto('/menus/create')
      await expect.soft(page).toHaveURL(/\/menus\/new$/)
      await page.goto(`/menus/${menu._id}?mode=edit`)
      await expect.soft(page).toHaveURL(new RegExp(`/menus/${menu._id}/edit$`))
      await page.goto(`/menus/${menu._id}`)
      await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
      await expect
        .soft(page.getByRole('main').getByText(name).first())
        .toBeVisible()
      await page.goto('/menus/0123456789abcdef01234567')
      await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()

      // Page from the side menu.
      await page.goto('/tables')
      await page.getByTestId('app-sidebar').getByRole('link', { name }).click()
      await expect(page).toHaveURL(/\/pages\//)
      await expect.soft(page.getByText(body)).toBeVisible()
      await expect
        .soft(page, '/pages com o nome da pagina')
        .toHaveTitle(title(name))
      await page.goto('/pages/nao-existe-e2e')
      await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()

      // Cookie already equal to the link's: router navigation (no document reload).
      await page.goto('/tables')
      await waitHydrated(page)
      let docLoads = 0
      page.on('load', () => {
        docLoads += 1
      })
      await clientNav(page, `/w/${WS_A}/profile`)
      await expect(page).toHaveURL(/localhost:\d+\/profile$/)
      expect.soft(docLoads, 'cookie igual: sem recarga completa').toBe(0)
    } finally {
      await api.delete(`/menu/${menu._id}`).catch(() => null)
      await api
        .patch(`/menu/${menu._id}/archive`)
        .then(() => api.delete(`/menu/${menu._id}`))
        .catch(() => null)
      await api.dispose()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-092 F-RT-093 F-RT-095 F-RT-096 F-RT-101
  test('RT-06 /w/ entry: another workspace, unknown workspace, splat with slash, record preview', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    await page.goto('/tables')
    await page.goto(`/w/${WS_B}/tables`)
    await page.waitForURL(/localhost:\d+\/tables/, { timeout: 30_000 })
    await page.waitForLoadState('load')
    expect.soft(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(WS_B)
    await expect.soft(page.getByText('E2E Outro Privada').first()).toBeVisible()

    await page.goto('/w/ambiente-que-nao-existe/tables')
    await page.waitForURL(/localhost:\d+\/tables/, { timeout: 30_000 })
    expect
      .soft(
        await cookie(page.context(), 'activeWorkspaceSlug'),
        'ambiente inexistente nao troca o cookie',
      )
      .toBe(WS_B)

    // With the e2e-outro workspace active the system name stays the installation's.
    const htmlB = await (await page.request.get('/tables')).text()
    expect
      .soft(
        htmlB.match(/<title>([^<]*)<\/title>/)?.[1],
        'SSR com ambiente e2e-outro ativo usa o fallback "LowCodeJs" (/setting/public escopado por X-Workspace)',
      )
      .toBe(title('Tabelas'))
    await page.goto(`/w/${WS_A}//evil.example`)
    // Anchor: the /w/ entry is done once the URL leaves /w/ (to the app or, if broken, elsewhere).
    // Inside the origin the leftover splat is just an unknown route: 404 screen.
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    errors.allow({ kind: 'http', status: 404, url: /evil\.example/ })
    await page.waitForURL((u) => !u.pathname.startsWith('/w/'), {
      timeout: 30_000,
    })
    expect
      .soft(new URL(page.url()).host, 'splat com barra nao pode sair da origem')
      .toBe('localhost:5173')

    // Restores the default workspace only in this context (the entry reloads with location.replace).
    // `commit`: the /w/ entry swaps the document with location.replace before `load`.
    await page.goto(`/w/${WS_A}/tables`, { waitUntil: 'commit' })
    await page.waitForURL(/localhost:\d+\/tables/, { timeout: 30_000 })
    await page.waitForLoadState('load')
    expect.soft(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(WS_A)
    // SSR preview: the record link <title> comes from the record.
    const row = defined(defined(seed().tables['e2e-publica']).rows[0])
    const htmlRow = await (
      await page.request.get(`/w/${WS_A}/tables/e2e-publica/row/${row}`)
    ).text()
    expect
      .soft(
        htmlRow.match(/<title>([^<]*)<\/title>/)?.[1],
        'titulo do link de registro',
      )
      .toBe(title('E2E Publica 1'))
    const htmlTable = await (
      await page.request.get(`/w/${WS_A}/tables/e2e-publica`)
    ).text()
    expect
      .soft(
        htmlTable.match(/<title>([^<]*)<\/title>/)?.[1],
        'link sem registro usa o titulo da raiz',
      )
      .toBe(SYSTEM_NAME)
    const htmlNoId = await (
      await page.request.get('/tables/e2e-publica/row')
    ).text()
    expect
      .soft(htmlNoId.match(/<title>([^<]*)<\/title>/)?.[1])
      .toBe(title('Registro'))
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-048 F-RT-049 F-RT-050 F-RT-051 F-RT-052 F-RT-053 F-RT-054 F-RT-098 F-RT-099 F-RT-100 F-RT-111
  // covers: F-CELL-012 F-ROW-022
  test('RT-07 table subroutes: list, record, friendly URL, detail, fields, methods', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'http', status: 404, url: /by-slug|rows\/preview/ })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    const api = await apiAsActor('master')
    const t = await createTable(api, `E2E Rotas ${uniq()}`)
    try {
      await createField(api, t.slug, {
        name: 'Curtir',
        type: 'REACTION',
        permissions: PUB3,
      })
      let doc = await getTable(api, t.slug)
      const nameValue = defined(doc.fields.find((f) => f.slug === 'nome'))
      await putTable(api, t.slug, { rowSlugFieldId: nameValue._id })
      const rowSlug = `alfa-${uniq()}`.toLowerCase()
      const row = await createRow(api, t.slug, { nome: rowSlug })
      doc = await getTable(api, t.slug)

      const rowsReq = trackApi(
        page,
        new RegExp(`/tables/${t.slug}/rows/paginated$`),
      )
      await page.goto('/tables')
      await searchInput(page).fill(t.name)
      await page.keyboard.press('Enter')
      await page
        .getByRole('link', { name: t.name })
        .first()
        .click()
        .catch(() => page.goto(`/tables/${t.slug}`))
      await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}`))
      await expect(page.getByText(rowSlug).first()).toBeVisible()
      await expect.soft(page).toHaveTitle(title(t.name))
      expect
        .soft(rowsReq, 'uma GET rows/paginated por abertura')
        .toHaveLength(1)
      await expect.soft(searchInput(page)).toBeVisible()

      // Reaction in the cell (example from section 0 of the map).
      const react = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          /\/reaction$/.test(new URL(r.url()).pathname),
      )
      await page
        .getByTestId('reaction-cell')
        .first()
        .getByRole('button')
        .first()
        .click()
      expect.soft((await react).status()).toBeLessThan(300)
      await expect
        .soft(
          page.getByTestId('reaction-cell').first(),
          'contagem atualiza sem F5',
        )
        .toContainText('1')

      // URL amigavel -> /row/<id> (replace).
      await page.goto(`/tables/${t.slug}/${rowSlug}`)
      await expect(page).toHaveURL(
        new RegExp(`/tables/${t.slug}/row/${row._id}$`),
      )
      await expect.soft(page.getByTestId('row-detail-page')).toBeVisible()
      await expect.soft(page).toHaveTitle(title(rowSlug))
      await expect
        .soft(searchInput(page), '/row esconde a busca')
        .toHaveCount(0)
      // Old record URLs (e-mail links, menus, bookmarks) redirect
      // to the new ones, with the other search params.
      await page.goto(`/tables/${t.slug}/row?_id=${row._id}&mode=edit`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/row/${row._id}/edit$`))
      await page.goto(`/tables/${t.slug}/row?_id=${row._id}&mode=view`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/row/${row._id}$`))
      await page.goto(`/tables/${t.slug}/row?_id=${row._id}`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/row/${row._id}$`))
      await page.goto(`/tables/${t.slug}/row/create?category=x`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/row/new\\?category=x$`))
      await page.goto(`/tables/${t.slug}/row`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/row/new$`))
      await page.goto(`/tables/${t.slug}/nao-existe-slug`)
      await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
      await expect.soft(page.getByText('Algo deu errado')).toHaveCount(0)
      // `detail` is a static route: it never becomes a record slug.
      await page.goto(`/tables/${t.slug}/detail`)
      await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
      await expect.soft(searchInput(page)).toHaveCount(0)
      // Table editing got its own URL, static as well.
      await page.goto(`/tables/${t.slug}/edit`)
      await expect.soft(page.getByTestId('table-update-form')).toBeVisible()
      await expect.soft(searchInput(page)).toHaveCount(0)
      // Old URL (bookmarks): blank creation lives at /tables/new/blank.
      await page.goto('/tables/create')
      await expect.soft(page).toHaveURL(/\/tables\/new\/blank$/)
      await page.goto(`/tables/${t.slug}/methods`)
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}/methods$`))
      // Old new-field URL redirects to /field/new, with the search.
      await page.goto(`/tables/${t.slug}/field/create?field-type=TEXT_SHORT`)
      await expect.soft(page).toHaveURL(/field\/new\?field-type=TEXT_SHORT$/)
      await page.goto(`/tables/${t.slug}/field/${nameValue._id}`)
      await expect.soft(page).toHaveURL(new RegExp(`/field/${nameValue._id}$`))
      await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)

      // Dynamic filter: a key outside the slug format leaves the validated search (dynamicFilters,
      // lib/list-search.ts:158) and does not reach the API. The typed URL is not rewritten, and the map
      // (F-RT, line 620) talks about the search, not the address bar.
      const filteredReq = page.waitForRequest((r) =>
        r.url().includes(`/tables/${t.slug}/rows/paginated`),
      )
      await page.goto(`/tables/${t.slug}?nome=${rowSlug}&%24where=1`)
      const rowsUrl = (await filteredReq).url()
      expect
        .soft(
          rowsUrl,
          '$where chega a API: o validateSearch nao remove chave, o TanStack espalha o search cru do pai (tables/$slug/index.tsx:41)',
        )
        .not.toMatch(/%24where|\$where/)
      expect
        .soft(rowsUrl, 'filtro valido chega a API')
        .toContain(`nome=${rowSlug}`)

      // Cancel on the new record form (example from section 0).
      await page.goto(`/tables/${t.slug}`)
      await page.getByRole('link', { name: 'Registro', exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/row`))
      // With nothing typed there is no draft: Cancel goes straight back, without the discard
      // dialog (the same that rows-create's ROW-01 checks).
      await page.getByRole('button', { name: 'Cancelar' }).click()
      await expect
        .soft(page)
        .toHaveURL(new RegExp(`/tables/${t.slug}(\\?.*)?$`))
    } finally {
      await api.patch(`/tables/${t.slug}/archive`).catch(() => null)
      await api.delete(`/tables/${t.slug}`).catch(() => null)
      await api.dispose()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-039 F-RT-107
  test('RT-08 tool and module: existing opens, unknown is 404', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })
    await page.goto('/tools')
    await page.getByText('Clonar Tabela').first().click()
    await expect(page).toHaveURL(/\/tools\/core\/clone-table/)
    await expect.soft(page).toHaveTitle(title('Clonar Tabela'))
    await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
    await page.goto('/tools/core/nao-existe')
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
    await page.goto('/e/core/nao-existe')
    await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
    await page.goto('/e/core/welcome')
    // The tab carries the module name.
    await expect.soft(page).toHaveTitle(title('Boas-vindas'))
    await expect.soft(page.getByTestId('route-not-found-page')).toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-073 F-RT-076 F-RT-090 F-RT-091 F-RT-105
  test('RT-09 route error, retry, pending and preload on hover', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'error-screen', text: /Algo deu errado/ })
    // The forced 500 below reaches the route error boundary: in dev React and the router
    // log the caught error to the console.
    errors.allow({
      kind: 'console',
      text: /The above error occurred|Error in route match|HTTPError: x/,
    })
    await page.goto('/tables')
    await waitHydrated(page)

    // Preload by intent: hovering the link already loads the loader.
    // Hovering the link should preload /user-group/paginated.
    const pre = page.waitForRequest(
      (r) => /\/user-group\/paginated/.test(r.url()),
      { timeout: 10_000 },
    )
    await page
      .getByTestId('app-sidebar')
      .getByRole('link', { name: /^Grupos$/ })
      .hover()
    await pre

    // Pending: a slow loader shows "Carregando…". The `/extensions/active` of the /tools loader
    // is already in the cache (the side menu uses the same query), so the pending is measured on the
    // /tools/$package/$id loader (`GET /extensions`, not cached until here).
    await page
      .getByTestId('app-sidebar')
      .getByRole('link', { name: /^Ferramentas$/ })
      .click()
    await expect(page).toHaveURL(/\/tools$/)
    await page.route(
      (u) => u.pathname === '/extensions',
      async (r) => {
        await new Promise((res) => setTimeout(res, 2500))
        await r.fallback()
      },
    )
    await page
      .locator(
        '[data-testid^="tool-card-"]:not([data-testid="tool-card-schema-import"])',
      )
      .first()
      .click()
    await expect
      .soft(
        page.locator('[data-slot="route-pending"]'),
        'rota filha sem pendingComponent nao mostra RoutePending (router.tsx sem defaultPendingComponent)',
      )
      .toBeVisible()
    await expect
      .soft(page.locator('[data-slot="route-pending"]'))
      .toContainText('Carregando…')
    await expect(page).toHaveURL(/\/tools\/[^/]+\/[^/]+$/)
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // 5xx error in the loader: generic RouteError; "Tentar Novamente" retries without F5.
    await page.goto('/tables')
    await waitHydrated(page)
    await page.route(
      (u) => u.pathname === '/tables/e2e-alvo',
      (r) =>
        r.fulfill({
          status: 500,
          json: { message: 'x', status: 500, code: 'E2E_FORCED' },
        }),
    )
    await clientNav(page, '/tables/e2e-alvo')
    await expect(page.getByTestId('route-error-page')).toBeVisible({
      timeout: 20_000,
    })
    await expect.soft(page.getByText('Algo deu errado')).toBeVisible()
    await expect
      .soft(
        page.getByText(
          'Esta tela não conseguiu carregar. Tentar de novo costuma bastar.',
        ),
      )
      .toBeVisible()
    await expect
      .soft(page.getByTestId('app-sidebar'), 'erro que nao e 401 nao desloga')
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await page
      .getByTestId('route-error-page')
      .getByRole('button', { name: 'Tentar novamente' })
      .click()
    await expect
      .soft(page.getByTestId('route-error-page'))
      .toHaveCount(0, { timeout: 20_000 })
    await expect.soft(page.getByText('Alvo 1').first()).toBeVisible()

    // Guard with an error that is not 401 (unknown cookie workspace): error screen, without signing out.
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'http', status: 403 })
    await page.context().addCookies([
      {
        name: 'activeWorkspaceSlug',
        value: 'ambiente-fantasma',
        domain: 'localhost',
        path: '/',
      },
    ])
    await page.goto('/profile')
    await page.waitForLoadState('load')
    const onLogin = await page.getByTestId('sign-in-page').isVisible()
    test.info().annotations.push({
      type: 'RT-09',
      description: `cookie de ambiente inexistente: ${(onLogin && 'foi para o login') || page.url()}`,
    })
    // eslint-disable-next-line playwright/prefer-web-first-assertions -- the snapshot feeds the annotation and the branch below; a retrying assertion would not
    expect.soft(onLogin, 'erro de ambiente nao pode deslogar').toBe(false)
    await page.context().addCookies([
      {
        name: 'activeWorkspaceSlug',
        value: WS_A,
        domain: 'localhost',
        path: '/',
      },
    ])
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-RT-103 F-RT-104 F-RT-106 F-RT-108 F-RT-109
  test('RT-10 document: root head, lang, theme, toaster and scroll', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    const res = await page.request.get('/tables')
    const html = await res.text()
    // BCP 47 keeps the region in upper case (`pt-BR`).
    expect.soft(html).toMatch(/<html[^>]*lang="pt-BR"/)
    // The theme comes from the `theme` cookie, already in the server HTML
    // (DECISIONS #46): no `theme.js` script before paint any more.
    await page
      .context()
      .addCookies([{ name: 'theme', value: 'dark', url: APP_URL }])
    const dark = await (await page.request.get('/tables')).text()
    expect.soft(dark).toMatch(/<html[^>]*class="dark"/)
    await page.context().clearCookies({ name: 'theme' })
    const pub = typed<{ SYSTEM_DESCRIPTION: string }>(
      await (await page.request.get(`${API_URL}/setting/public`)).json(),
    )
    await page.goto('/')
    const head = page.locator('head')
    await expect
      .soft(head.locator('meta[property="og:type"]'))
      .toHaveAttribute('content', 'website')
    await expect
      .soft(head.locator('meta[property="og:locale"]'))
      .toHaveAttribute('content', 'pt_BR')
    await expect
      .soft(head.locator('meta[property="og:site_name"]'))
      .toHaveAttribute('content', SYSTEM_NAME)
    await expect
      .soft(head.locator('meta[name="twitter:card"]'))
      .toHaveAttribute('content', 'summary')
    await expect
      .soft(head.locator('meta[name="description"]').first())
      .toHaveAttribute('content', pub.SYSTEM_DESCRIPTION)
    await expect
      .soft(head.locator('link[rel="canonical"]'))
      .toHaveAttribute('href', /^http/)
    await expect
      .soft(head.locator('link[rel="icon"]'))
      .toHaveAttribute('href', /logo-small\.webp/)
    const ld = await head
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()
    expect.soft(ld ?? '').toContain('WebApplication')
    // Toaster mounted once at the root (the public route shows toasts too).
    await expect
      .soft(page.locator('section[aria-label^="Notifications"]'))
      .toHaveCount(1)
    // The system name comes from the API (without the "LowCodeJs" fallback): the /setting/public failure cannot be forced from here (server fn).
    await expect.soft(page).not.toHaveTitle(/LowCodeJs/)

    // Scroll restored on going back.
    await page.goto('/tables/e2e-todos-campos?perPage=50')
    await expect(page.getByText('Registro01').first()).toBeVisible({
      timeout: 30_000,
    })
    const scroller = page
      .locator(
        '[data-slot="table-container"], [data-slot="list-shell-body"], main',
      )
      .first()
    await scroller.evaluate((el) => {
      el.scrollTop = 400
      window.scrollTo(0, 400)
    })
    const before = await scroller.evaluate(
      (el) => el.scrollTop + window.scrollY,
    )
    await page
      .getByTestId('app-sidebar')
      .getByRole('link', { name: /^Perfil$/ })
      .click()
    await expect(page).toHaveURL(/\/profile$/)
    await page.goBack()
    await expect(page.getByText('Registro01').first()).toBeVisible()
    const after = await scroller.evaluate((el) => el.scrollTop + window.scrollY)
    test.info().annotations.push({
      type: 'RT-10',
      description: `rolagem antes=${before} depois de voltar=${after}`,
    })
    expect.soft(after, 'rolagem restaurada ao voltar').toBe(before)
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('routes as registered', () => {
  test.use({ storageState: statePath('registered') })

  // covers: F-RT-019 F-RT-020 F-RT-024 F-RT-025 F-RT-027 F-RT-028 F-RT-030 F-RT-031 F-RT-034 F-RT-036 F-RT-039
  // covers: F-RT-043 F-RT-044 F-RT-045 F-RT-046 F-RT-047 F-RT-079 F-RT-080 F-RT-081 F-RT-082 F-RT-083 F-RT-110
  test('RT-02 registered: areas disappear from the menu and the typed URL redirects', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    errors.allow({ kind: 'error-screen', text: /Acesso negado/ })
    const s = seed()
    await page.goto('/tables')
    const sidebar = page.getByTestId('app-sidebar')
    await expect(sidebar).toBeVisible()
    await expect
      .soft(sidebar.getByRole('link', { name: /^Tabelas$/ }))
      .toBeVisible()
    await expect
      .soft(sidebar.getByRole('link', { name: /^Perfil$/ }))
      .toBeVisible()
    for (const hidden of [
      'Configurações',
      'Menus',
      'Grupos',
      'Usuários',
      'Ferramentas',
      'Extensões',
      'Ambientes',
      'Histórico',
    ])
      await expect
        .soft(
          sidebar.getByText(hidden, { exact: true }),
          `${hidden} no menu do registered`,
        )
        .toHaveCount(0)

    const toTables = [
      '/settings',
      '/users',
      '/users/new',
      `/users/${s.users.admin}`,
      '/groups',
      '/groups/new',
      `/groups/${s.groups.REGISTERED}`,
      '/menus',
      '/menus/new',
      '/menus/0123456789abcdef01234567',
      '/tools',
      '/extensions',
      '/tools/core/clone-table',
      '/logs',
      '/logs/0123456789abcdef01234567',
      '/error-logs',
      '/error-logs/0123456789abcdef01234567',
      '/tables/import-file',
      '/tables/schema-import',
      '/tables/e2e-alvo/detail',
      '/tables/e2e-alvo/methods',
      '/tables/e2e-alvo/field/new',
    ]
    // A new tab per URL: the Vite dev server serves 300-600 modules per full load, and 20 loads
    // in a row on the same tab exhaust Chromium (net::ERR_INSUFFICIENT_RESOURCES).
    for (const path of toTables) {
      const tab = await page.context().newPage()
      try {
        await tab.goto(path)
        await expect
          .soft(tab, `${path} deveria redirecionar para /tables`)
          .toHaveURL(/localhost:\d+\/tables(\?.*)?$/)
      } finally {
        await tab.close()
      }
    }
    await page.goto('/workspaces')
    await expect
      .soft(
        page,
        '/workspaces sem MANAGE_WORKSPACE vai para / e dai a rota inicial',
      )
      .toHaveURL(/\/tables/)

    // Creating tables follows the same rule as the areas above: without
    // CREATE_TABLE the guard (`requireCreateTable`, `lib/menu/require-area.ts`)
    // sends to the home route instead of drawing a denied page.
    for (const path of ['/tables/new', '/tables/new/blank', '/tables/clone']) {
      await page.goto(path)
      await expect
        .soft(page, `${path} sem CREATE_TABLE vai para a rota inicial`)
        .toHaveURL(/\/tables(\?.*)?$/)
    }

    // /dashboard leads to the apps/dashboard module (FE-034), which the manifest only shows to MASTER and
    // ADMINISTRATOR. The registered user does not see it and goes to the home route, like the other denied
    // areas above (RT-02 decision), instead of landing on the "not found" with a "Módulo" tab.
    await page.goto('/dashboard')
    await expect
      .soft(page, '/dashboard sem o modulo visivel vai para a rota inicial')
      .toHaveURL(/\/tables(\?.*)?$/)
    await expect.soft(page).not.toHaveTitle(/Módulo/)
    // The calendar specs add this actor to events of `e2e-calendario` without access to the
    // table: the notification link preload is answered 403.
    errors.allow({
      kind: 'http',
      status: 403,
      url: /\/tables\/e2e-calendario$/,
    })
    await page.getByRole('button', { name: BELL_NAME }).click()
    await page.getByRole('link', { name: 'Ver todas' }).click()
    await expect(page).toHaveURL(/\/notifications/)
    await expect.soft(page).toHaveTitle(title('Notificações'))
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('routes as admin', () => {
  test.use({ storageState: statePath('admin') })

  // covers: F-RT-079 F-RT-081
  test('RT-03 admin: users and history yes, settings and groups no', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    await page.goto('/tables')
    const sidebar = page.getByTestId('app-sidebar')
    await expect(sidebar).toBeVisible()
    await expect
      .soft(sidebar.getByRole('link', { name: /^Usuários$/ }))
      .toBeVisible()
    await expect
      .soft(sidebar.getByText('Configurações', { exact: true }))
      .toHaveCount(0)
    await page.goto('/logs')
    await expect.soft(page, 'ADMINISTRATOR e privilegiado').toHaveURL(/\/logs/)
    await page.goto('/settings')
    await expect.soft(page).toHaveURL(/\/tables/)
    await page.goto('/groups')
    await expect.soft(page).toHaveURL(/\/tables/)
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('public routes, setup and SEO (anonymous)', () => {
  test.use({ storageState: ANON })

  // covers: F-RT-056 F-RT-057
  test('RT-11 robots.txt and sitemap.xml', async ({ page, errors }) => {
    allowSessionNoise(errors)
    const robots = await page.request.get('/robots.txt')
    expect(robots.status()).toBe(200)
    expect.soft(robots.headers()['content-type']).toContain('text/plain')
    const r = await robots.text()
    expect.soft(r).toContain('User-agent: *')
    expect.soft(r).toContain('Allow: /')
    for (const p of [
      '/dashboard/',
      '/tables/',
      '/w/',
      '/setup',
      '/users/',
      '/settings/',
    ])
      expect.soft(r).toContain(`Disallow: ${p}`)
    expect.soft(r).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/)
    const sm = await page.request.get('/sitemap.xml')
    expect(sm.status()).toBe(200)
    expect.soft(sm.headers()['content-type']).toContain('application/xml')
    const x = await sm.text()
    expect
      .soft(x)
      .toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    // Only the canonical home page: `/sign-up` carries `noindex` and stays out
    // (`src/lib/sitemap.ts`, `SITEMAP_ENTRIES`).
    expect.soft(x.match(/<loc>/g) ?? []).toHaveLength(1)
    expect.soft(x).toMatch(/<loc>https?:\/\/[^<]+\/<\/loc>/)
    expect.soft(x).not.toContain('/sign-up')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-AUTH-002 F-RT-004 F-RT-011 F-RT-012 F-RT-013 F-RT-014 F-RT-015 F-RT-016 F-RT-017 F-RT-018
  // covers: F-RT-063 F-RT-064 F-RT-065 F-RT-066 F-RT-067 F-RT-068 F-RT-069
  test('RT-12 setup guards (status simulated as not completed on client navigations)', async ({
    page,
    errors,
  }) => {
    allowSessionNoise(errors)
    allowAnon(errors)
    errors.allow({ kind: 'http', status: 404 })
    errors.allow({ kind: 'http', status: 401 })
    errors.allow({ kind: 'http', status: 403 })
    errors.allow({ kind: 'error-screen', text: /Página não encontrada/ })

    // Setup completed (real): /setup/* goes back to /.
    await page.goto('/setup/admin')
    await expect.soft(page).toHaveURL(/localhost:\d+\/$/)
    await expect(page.getByTestId('sign-in-page')).toBeVisible()
    await waitHydrated(page)

    // Without a secret: the gate shows in place of the step.
    await mockSetupIncomplete(page, 'email')
    // A completed status stays fresh for 1 s in the public guard (AUTH-04,
    // `_authentication/layout.tsx`): navigating right after `/` read the
    // cache and never saw the mock. Retried until the status is read again.
    await expect(async () => {
      await clientNav(page, '/sign-up')
      await expect(
        page,
        'rota publica com setup incompleto vai ao wizard',
      ).toHaveURL(/\/setup\/email/, { timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    await expect.soft(page.getByText('Segredo de instalação')).toBeVisible()
    await expect
      .soft(page.getByRole('navigation', { name: 'Progresso do setup' }))
      .toHaveCount(0)

    // With a secret (fake: no step is submitted), each step opens with its title.
    await page.evaluate(() =>
      window.sessionStorage.setItem('lcjs:setup-secret', 'segredo-falso-e2e'),
    )
    await page.reload()
    await waitHydrated(page)
    await mockSetupIncomplete(page, 'email')
    const steps: Array<[string, string]> = [
      ['admin', 'Administrador'],
      ['name', 'Identidade'],
      ['database', 'Banco de dados'],
      ['storage', 'Armazenamento'],
      ['logos', 'Logos'],
      ['upload', 'Upload'],
      ['paging', 'Paginação'],
      ['email', 'Email'],
    ]
    // Same 1 s freshness of the completed status after the reload: retry until it is read again.
    await expect(async () => {
      await clientNav(page, '/sign-up')
      await expect(page).toHaveURL(/\/setup\/email/, { timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    for (const [step, label] of steps) {
      await clientNav(page, `/setup/${step}`)
      await expect
        .soft(page, `etapa ${step}`)
        .toHaveURL(new RegExp(`/setup/${step}`))
      await expect.soft(page).toHaveTitle(title(`Setup - ${label}`))
      await expect
        .soft(page.getByRole('navigation', { name: 'Progresso do setup' }))
        .toBeVisible()
    }

    // A later step opens "Etapa nao disponivel"; /setup goes to the current step.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await mockSetupIncomplete(page, 'name')
    // The /setup layout keeps the status fresh for 1 s (`staleTime`): retry until the new mocked
    // step ("name") is read and the later step is blocked.
    await expect(async () => {
      await clientNav(page, '/setup/paging')
      await expect(page).toHaveURL(/\/setup\/name\?blocked=paging/, {
        timeout: 1_500,
      })
    }).toPass()
    await expect.soft(dialog(page, 'Etapa não disponível')).toBeVisible()
    await page.keyboard.press('Escape')
    await clientNav(page, '/setup/admin')
    await expect
      .soft(page, 'etapa anterior e permitida')
      .toHaveURL(/\/setup\/admin$/)
    await clientNav(page, '/setup')
    await expect.soft(page).toHaveURL(/\/setup\/name/)
    await clientNav(page, '/setup/xyz')
    await expect
      .soft(
        page.getByTestId('route-not-found-page'),
        'etapa desconhecida cai no 404',
      )
      .toBeVisible()

    // Private route with incomplete setup: wizard before the session.
    await clientNav(page, '/tables')
    await expect
      .soft(page, 'rota privada com setup incompleto vai ao wizard')
      .toHaveURL(/\/setup\/name/)
    await page.evaluate(() =>
      window.sessionStorage.removeItem('lcjs:setup-secret'),
    )
    expect.soft(errors.unexpected()).toEqual([])
  })
})
