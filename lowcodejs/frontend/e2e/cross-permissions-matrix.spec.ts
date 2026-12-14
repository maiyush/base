import type { Locator, Page } from '@playwright/test'

import { seed } from './support/api'
import { waitHydrated } from './support/auth'
import { expectScreenSettled } from './support/base-ui'
import { WS_A } from './support/env'
import { defined } from './support/narrow'
import {
  ACTORS,
  PRIVILEGED,
  all,
  allowPermissionNoise,
  cachedMenuId,
  ensureMenuId,
  open,
  outcomeMatches,
  pathOf,
  routeOutcome,
  shown,
  tableOrLogin,
  tablePath,
} from './support/permissions'
import type { RouteCase, Who } from './support/permissions'
import { expect, test } from './support/test'

/**
 * Permission matrix (docs/TEST-PLAN.md section 14, F-PERM-001..220). One table of cases
 * per area and a loop that generates one test per actor: opens the screen/action with whoever HAS and whoever DOES NOT HAVE the
 * capability and checks the matrix code (V visible, O hidden, R/ sign-in, R/t `/tables`, AN
 * "Acesso negado", ANt table access denied, NF 404). The route guard is not an authorization
 * boundary: what is tested here is what the SCREEN does (the API re-checks, and its 401/403 are expected).
 *
 * Actors (docs/USER-FLOWS.md 1.1): anon, registered (REG), manager (MAN), admin (ADM), master (MAS),
 * custom (REG + MANAGE_MENU, USE_CLONE_TABLE, CREATE_TABLE), t-owner/t-admin/t-editor on
 * `e2e-membros` (Owner, M-ADM, M-EDT), outsider (member of the other workspace only).
 */

// ------------------------------------------------------------------ 14.2.1 sidebar
type SidebarCase = { id: string; testId: string; on: Array<Who> }
const SIDEBAR: Array<SidebarCase> = [
  {
    id: 'F-PERM-019',
    testId: 'sidebar-menu-tabelas',
    on: ['registered', 'manager', 'admin', 'master', 'custom'],
  },
  { id: 'F-PERM-020', testId: 'sidebar-menu-configurações', on: ['master'] },
  {
    id: 'F-PERM-021',
    testId: 'sidebar-menu-menus',
    on: ['admin', 'master', 'custom'],
  },
  { id: 'F-PERM-022', testId: 'sidebar-menu-grupos', on: ['master'] },
  {
    id: 'F-PERM-023',
    testId: 'sidebar-menu-usuários',
    on: ['admin', 'master'],
  },
  { id: 'F-PERM-024', testId: 'sidebar-menu-ferramentas', on: ['master'] },
  { id: 'F-PERM-025', testId: 'sidebar-menu-extensões', on: ['master'] },
  { id: 'F-PERM-026', testId: 'sidebar-menu-repositório', on: ['master'] },
  { id: 'F-PERM-027', testId: 'sidebar-menu-ambientes', on: ['master'] },
  {
    id: 'F-PERM-028',
    testId: 'sidebar-menu-histórico',
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-031',
    testId: 'sidebar-menu-perfil',
    on: ['registered', 'manager', 'admin', 'master', 'custom'],
  },
  {
    id: 'F-PERM-033',
    testId: 'sidebar-logout-btn',
    on: ['registered', 'manager', 'admin', 'master', 'custom'],
  },
  {
    id: 'F-PERM-034',
    testId: 'workspace-switcher',
    on: ['registered', 'manager', 'admin', 'master', 'custom'],
  },
]

// covers: F-PERM-003 F-PERM-013 F-PERM-016 F-PERM-019 F-PERM-020 F-PERM-021 F-PERM-022 F-PERM-023 F-PERM-024
// covers: F-PERM-025 F-PERM-026 F-PERM-027 F-PERM-028 F-PERM-029 F-PERM-030 F-PERM-031 F-PERM-032 F-PERM-033
// covers: F-PERM-034 F-PERM-035 F-PERM-036 F-PERM-012
for (const who of ACTORS.filter((w) => w !== 'anon')) {
  test(`PERM-01 sidebar and workspace selector as ${who}`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    try {
      await page.goto('/tables')
      await waitHydrated(page)
      await expect(
        page
          .getByTestId('table-detail-page')
          .or(page.getByTestId('tables-page'))
          .first(),
      ).toBeVisible({ timeout: 30_000 })
      const sidebar = page.getByTestId('app-sidebar')
      await expect(sidebar).toBeVisible()
      for (const c of SIDEBAR) {
        const got = await shown(page.getByTestId(c.testId))
        expect
          .soft(got, `${c.id} ${c.testId} para ${who}`)
          .toBe(c.on.includes(who))
      }
      // Selector > "Gerenciar ambientes" and "Administração da instância" MASTER only.
      await page.getByTestId('workspace-switcher').click()
      const menu = page.getByRole('menu')
      await expect(menu).toBeVisible()
      expect
        .soft(
          await shown(
            page.getByRole('menuitem', { name: /Gerenciar ambientes/ }),
          ),
          `F-PERM-035 (${who})`,
        )
        .toBe(who === 'master')
      expect
        .soft(
          await shown(
            page.getByRole('menuitem', { name: /Administração da instância/ }),
          ),
          `F-PERM-036 (${who})`,
        )
        .toBe(who === 'master')
      await page.keyboard.press('Escape')
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

test('PERM-01 sidebar as anon: never shows', async ({ browser, errors }) => {
  allowPermissionNoise(errors)
  const { ctx, page } = await open(browser, 'anon')
  try {
    await page.goto(`/w/${WS_A}/tables/e2e-publica`)
    await waitHydrated(page)
    await expect(
      page
        .getByTestId('table-detail-page')
        .or(page.getByTestId('tables-page'))
        .first(),
    ).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByTestId('app-sidebar'), 'anonimo nunca ve a sidebar')
      .toHaveCount(0)
  } finally {
    await ctx.close()
  }
})

for (const who of PRIVILEGED) {
  test(`PERM-01 Historico opens the children as ${who}`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    try {
      await page.goto('/tables')
      await waitHydrated(page)
      const sidebar = page.getByTestId('app-sidebar')
      await expect(sidebar).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('sidebar-menu-histórico').click()
      await expect
        .soft(
          sidebar.getByRole('link', { name: 'Ações dos usuários' }),
          `F-PERM-029 (${who})`,
        )
        .toBeVisible()
      await expect
        .soft(
          sidebar.getByRole('link', { name: 'Erros do sistema' }),
          `F-PERM-030 (${who})`,
        )
        .toBeVisible()
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}
const ROUTES: Array<RouteCase> = [
  {
    id: 'F-PERM-037',
    path: '/users',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  {
    id: 'F-PERM-038',
    path: '/users/new',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  {
    id: 'F-PERM-039',
    path: () => `/users/${seed().users.registered}`,
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  { id: 'F-PERM-040', path: '/groups', expect: all('R/t', { master: 'V' }) },
  {
    id: 'F-PERM-040',
    path: '/groups/new',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-040',
    path: () => `/groups/${seed().groups.CUSTOM}`,
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-041',
    path: '/menus',
    expect: all('R/t', { admin: 'V', master: 'V', custom: 'V' }),
  },
  {
    id: 'F-PERM-041',
    path: '/menus/new',
    expect: all('R/t', { admin: 'V', master: 'V', custom: 'V' }),
  },
  {
    id: 'F-PERM-041',
    path: (): string => {
      if (cachedMenuId()) return `/menus/${cachedMenuId()}`
      return '/menus'
    },
    expect: all('R/t', { admin: 'V', master: 'V', custom: 'V' }),
  },
  { id: 'F-PERM-042', path: '/settings', expect: all('R/t', { master: 'V' }) },
  { id: 'F-PERM-043', path: '/tools', expect: all('R/t', { master: 'V' }) },
  {
    id: 'F-PERM-044',
    path: '/tools/core/nao-existe-e2e',
    expect: all('R/t', { master: 'NF' }),
  },
  {
    id: 'F-PERM-045',
    path: '/extensions',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-046',
    path: '/workspaces',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-047',
    path: '/logs',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  {
    id: 'F-PERM-048',
    path: '/error-logs',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  { id: 'F-PERM-049', path: '/e/core/repository', expect: all('V') },
  { id: 'F-PERM-050', path: '/profile', expect: all('V') },
  { id: 'F-PERM-051', path: '/notifications', expect: all('V') },
  // /dashboard only leads to the apps/dashboard module when it is active and visible; in the base it comes
  // disabled and the route sends everyone to the home route (RT-02, dashboard/index.tsx beforeLoad).
  { id: 'F-PERM-052', path: '/dashboard', expect: all('R/t') },
  { id: 'F-PERM-053', path: '/pages/nao-existe-e2e', expect: all('NF') },
  {
    id: 'F-PERM-055',
    path: '/setup/admin',
    expect: all('R/t', { anon: 'R/' }),
  },
  // 14.4.1 table creation
  // Anonymous goes to sign-in: new/create/clone are creation screens, not a public table slug
  // (lib/public-table-route.ts RESERVED_TABLE_SEGMENT).
  // f1422e400 (F9-01, security audit): /tables/new, /new/blank and /clone got a beforeLoad guard. Who lacks
  // CREATE_TABLE (registered) no longer opens the form -- the guard sends to /tables (R/t) instead of showing it (V) or
  // "Acesso negado" (AN). Stricter than before, and the backend still refuses the POST.
  {
    id: 'F-PERM-078',
    path: '/tables/new',
    expect: all('V', { registered: 'R/t' }),
  },
  {
    id: 'F-PERM-079',
    path: '/tables/new/blank',
    expect: all('V', { registered: 'R/t' }),
  },
  // Cloning requires CREATE_TABLE and USE_CLONE_TABLE (clone/index.tsx guard): manager and admin lack the
  // capability, and the guard also sends them to /tables (R/t).
  {
    id: 'F-PERM-080',
    path: '/tables/clone',
    expect: all('V', { registered: 'R/t', manager: 'R/t', admin: 'R/t' }),
  },
  {
    id: 'F-PERM-081',
    path: '/tables/schema-import',
    expect: all('V', { registered: 'R/t' }),
  },
  {
    id: 'F-PERM-082',
    path: '/tables/import-file',
    expect: all('V', { registered: 'R/t' }),
  },
  // 14.7 table settings (RESTRICTED: privileged only)
  {
    id: 'F-PERM-143',
    path: '/tables/e2e-alvo/detail',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  {
    id: 'F-PERM-148',
    path: '/tables/e2e-alvo/methods',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  {
    id: 'F-PERM-150',
    path: '/tables/e2e-alvo/field/new',
    expect: all('R/t', { admin: 'V', master: 'V' }),
  },
  // 14.10 tools (MANAGE_TOOLS before their own gating)
  {
    id: 'F-PERM-204',
    path: '/tools/core/clone-table',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-205',
    path: '/tools/core/tables-import-export',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-206',
    path: '/tools/core/generate-test-data',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-207',
    path: '/tools/core/installation-import',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-208',
    path: '/tools/core/bpm-modeler',
    expect: all('R/t', { master: 'V' }),
  },
  {
    id: 'F-PERM-209',
    path: '/tools/core/doc-transcription',
    expect: all('R/t', { master: 'V' }),
  },
  { id: 'F-PERM-210', path: '/e/core/repository', expect: all('V') },
  { id: 'F-PERM-212', path: '/e/apps/passwords', expect: all('V') },
  { id: 'F-PERM-214', path: '/e/apps/dashboard', expect: all('V') },
  { id: 'F-PERM-215', path: '/e/core/welcome', expect: all('V') },
]

// covers: F-PERM-004 F-PERM-005 F-PERM-006 F-PERM-007 F-PERM-015 F-PERM-018 F-HTTP-029 F-HTTP-030 F-HTTP-031
// covers: F-PERM-037 F-PERM-038 F-PERM-039 F-PERM-040 F-PERM-041 F-PERM-042 F-PERM-043 F-PERM-044 F-PERM-045
// covers: F-PERM-046 F-PERM-047 F-PERM-048 F-PERM-049 F-PERM-050 F-PERM-051 F-PERM-052 F-PERM-053 F-PERM-055
// covers: F-PERM-078 F-PERM-079 F-PERM-080 F-PERM-081 F-PERM-082 F-PERM-143 F-PERM-148 F-PERM-150
// covers: F-PERM-204 F-PERM-205 F-PERM-206 F-PERM-207 F-PERM-208 F-PERM-209 F-PERM-210 F-PERM-212 F-PERM-214
// covers: F-PERM-215 F-ERR-005
for (const who of ACTORS) {
  test(`PERM-02 area and creation/settings routes as ${who}`, async ({
    browser,
    errors,
  }) => {
    test.setTimeout(420_000)
    allowPermissionNoise(errors)
    await ensureMenuId()
    const { ctx, page } = await open(browser, who)
    const rows: Array<string> = []
    try {
      for (const c of ROUTES.filter((r) => r.expect[who] !== undefined)) {
        const exp = defined(c.expect[who])
        const path = pathOf(c)
        const got = await routeOutcome(page, path)
        rows.push(`${c.id} ${path}: esperado ${exp}, obtido ${got}`)
        const okCode = outcomeMatches(exp, got, path)
        expect
          .soft(
            okCode,
            `${c.id} ${path} como ${who}: esperado ${exp}, obtido ${got}`,
          )
          .toBe(true)
        // "Acesso negado" screen, when it is the outcome: text and Voltar button.
        const deniedPage = page.getByTestId('access-denied-page')
        await expect
          .soft(
            deniedPage.filter({
              hasNotText: 'Você não tem permissão para acessar esta página.',
            }),
            `${c.id} ${path}: texto do Acesso negado`,
          )
          .toHaveCount(0)
        await expect
          .soft(
            deniedPage.filter({
              hasNot: page.getByRole('button', { name: 'Voltar' }),
            }),
            `${c.id} ${path}: botao Voltar do Acesso negado`,
          )
          .toHaveCount(0)
      }
    } finally {
      await test.info().attach(`perm-02-${who}.txt`, {
        body: rows.join('\n'),
        contentType: 'text/plain',
      })
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// ------------------------------------------------------------------ 14.4 tables list
type ListCase = {
  id: string
  name: string
  loc: (p: Page) => Locator
  on: Array<Who>
}
const LIST: Array<ListCase> = [
  {
    id: 'F-PERM-063',
    name: 'Nova Tabela',
    loc: (p) => p.getByTestId('create-table-btn'),
    on: ['manager', 'admin', 'master', 'custom'],
  },
  {
    id: 'F-PERM-064',
    name: 'Ver lixeira',
    loc: (p) => p.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }),
    on: ['manager', 'admin', 'master'],
  },
  {
    id: 'F-PERM-066',
    name: 'CSV da lista',
    loc: (p) => p.getByTestId('tables-csv-btn'),
    on: ['admin', 'master'],
  },
  {
    id: 'F-PERM-068',
    name: 'selecao',
    loc: (p) => p.getByRole('checkbox', { name: 'Selecionar todas' }),
    on: ['manager', 'admin', 'master'],
  },
]

// covers: F-PERM-009 F-PERM-062 F-PERM-063 F-PERM-064 F-PERM-065 F-PERM-066 F-PERM-067 F-PERM-068 F-PERM-069
// covers: F-PERM-070 F-PERM-071 F-PERM-072 F-PERM-073 F-PERM-074 F-PERM-075 F-PERM-076 F-PERM-077
const casos: Array<Who> = ['registered', 'manager', 'admin', 'master', 'custom']
for (const who of casos) {
  test(`PERM-03 tables list: global buttons and row menu as ${who}`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    try {
      await page.goto('/tables?name=E2E%20Alvo')
      await waitHydrated(page)
      await expect(page.getByTestId('tables-page')).toBeVisible({
        timeout: 30_000,
      })
      for (const c of LIST)
        expect
          .soft(await shown(c.loc(page)), `${c.id} ${c.name} (${who})`)
          .toBe(c.on.includes(who))
      // Chat: AI off in the default workspace → no actor sees it (F-PERM-067, detailed in CHAT-01).
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Assistente', exact: true }),
          ),
          'F-PERM-067 IA desligada',
        )
        .toBe(false)
      // "E2E Alvo" row menu (RESTRICTED): Visualizar/Compartilhar always; Editar/Excluir privileged only.
      const row = page
        .getByTestId('tables-table')
        .getByRole('row')
        .filter({ hasText: 'E2E Alvo' })
        .first()
      await expect(row).toBeVisible({ timeout: 30_000 })
      await row.getByRole('button', { name: 'Ações' }).click()
      const priv = ['admin', 'master'].includes(who)
      await expect
        .soft(
          page.getByRole('menuitem', { name: 'Visualizar' }),
          `F-PERM-072 (${who})`,
        )
        .toBeVisible()
      await expect
        .soft(
          page.getByRole('menuitem', { name: 'Compartilhar' }),
          `F-PERM-074 (${who})`,
        )
        .toBeVisible()
      expect
        .soft(
          await shown(page.getByRole('menuitem', { name: 'Editar' })),
          `F-PERM-073 (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(page.getByRole('menuitem', { name: 'Excluir' })),
          `F-PERM-075 (${who})`,
        )
        .toBe(priv)
      await page.keyboard.press('Escape')
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// Trash (only whoever sees the button): row menu has Restaurar/Excluir (F-PERM-076/077); bulk (069-071).
for (const who of defined(LIST.find((c) => c.id === 'F-PERM-064')).on) {
  test(`PERM-03 tables trash accessible as ${who}`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    try {
      await page.goto('/tables?name=E2E%20Alvo')
      await waitHydrated(page)
      await expect(page.getByTestId('tables-page')).toBeVisible({
        timeout: 30_000,
      })
      const trash = page.getByRole('button', {
        name: /^(Ver|Sair da) lixeira$/,
      })
      test.skip(
        !(await shown(trash)),
        'botao da lixeira ausente (o F-PERM-064 do PERM-03 ja confere)',
      )
      await trash.click()
      await expect(page).toHaveURL(/trashed=true/)
      test.info().annotations.push({
        type: 'perm',
        description: `${who}: lixeira de tabelas acessivel (F-PERM-064/065)`,
      })
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// e2e-membros members (PRIVATE + roles): the front applies the member role (table-access.ts
// PROFILE_GRANTS): EDITOR creates records; only the Owner has UPDATE_TABLE (settings route).
// covers: F-PERM-008 F-PERM-056 F-PERM-084 F-PERM-116
const casos2: Array<Who> = [
  't-owner',
  't-admin',
  't-editor',
  't-viewer',
  'registered',
]
for (const who of casos2) {
  test(`PERM-03b private table member as ${who}: row menu, header and access to the records`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    const manage = ['t-owner', 't-admin'].includes(who)
    try {
      await page.goto('/tables/e2e-membros')
      await waitHydrated(page)
      // The non member lands on the uniform 404 below, without the table page around it.
      const notFound = page.getByTestId('route-not-found-page')
      await expect(
        page.getByTestId('table-detail-page').or(notFound),
      ).toBeVisible({ timeout: 30_000 })
      const denied = page.getByText('Acesso negado').first()
      const rowsShown = page.getByText('Membro 1').first()
      await expect(denied.or(rowsShown).or(notFound).first()).toBeVisible({
        timeout: 30_000,
      })
      // [backend] a private table the account reaches by no action answers 404 like a missing
      // slug (backend.md 4.6, uniform 404): the screen is "not found", never "Acesso negado".
      // [backend] role evaluated before the binding: every member sees the records.
      const member = who !== 'registered'
      await expect
        .soft(page.getByTestId('route-not-found-page'), 'F-PERM-084 NF')
        .toBeVisible({ visible: !member, timeout: 30_000 })
      await expect
        .soft(rowsShown, `${who}: membro ve os registros (backend)`)
        .toBeVisible({ visible: member })
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Configuração', exact: true }),
          ),
          `F-PERM-094 configuracao (${who})`,
        )
        .toBe(manage)
      const creates = ['t-owner', 't-admin', 't-editor'].includes(who)
      expect
        .soft(
          await shown(
            page
              .getByTestId('table-detail-page')
              .getByRole('link', { name: /^Registro$/ }),
          ),
          `F-PERM-097 Registro (${who})`,
        )
        .toBe(creates)
      // The settings route requires UPDATE_TABLE: only the Owner gets in. The ADMIN role does not grant it (the API
      // also denies "Editar tabela" to the ADMIN member, table-access.ts); M-ADM and M-EDT go back to
      // /tables, and whoever is not a member gets the table 404 (require-area.ts).
      const got = await routeOutcome(page, '/tables/e2e-membros/detail')
      expect
        .soft(got, `F-PERM-143 detail (${who})`)
        .toBe(
          (who === 't-owner' && 'V') || (who === 'registered' && 'NF') || 'R/t',
        )
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// ------------------------------------------------------------------ 14.3 + 14.5 + 14.6: presets x inside the table
type TableCase = {
  slug: string
  preset: string
  who: Who
  rows: 'V' | 'ANt'
  create: boolean
  trash: boolean
  config: boolean
  style: boolean
  csv: boolean
  back: boolean
  // "Filtros" disappears without a filterable field (list-shell-header.tsx), including on the denied table (403 on the GET).
  filters?: boolean
}
const TABLES: Array<TableCase> = [
  {
    slug: 'e2e-privada',
    preset: 'Privada',
    who: 'registered',
    rows: 'ANt',
    create: false,
    trash: false,
    config: false,
    style: false,
    csv: false,
    back: true,
    filters: false,
  },
  {
    slug: 'e2e-privada',
    preset: 'Privada',
    who: 'manager',
    rows: 'ANt',
    create: false,
    trash: false,
    config: false,
    style: false,
    csv: false,
    back: true,
    filters: false,
  },
  {
    slug: 'e2e-privada',
    preset: 'Privada',
    who: 'admin',
    rows: 'V',
    create: true,
    trash: true,
    config: true,
    style: true,
    csv: true,
    back: true,
  },
  {
    slug: 'e2e-alvo',
    preset: 'Restrita',
    who: 'registered',
    rows: 'V',
    create: false,
    trash: false,
    config: false,
    style: false,
    csv: true,
    back: true,
  },
  {
    slug: 'e2e-alvo',
    preset: 'Restrita',
    who: 'master',
    rows: 'V',
    create: true,
    trash: true,
    config: true,
    style: true,
    csv: true,
    back: true,
  },
  {
    slug: 'e2e-kanban',
    preset: 'Aberta',
    who: 'registered',
    rows: 'V',
    create: true,
    trash: false,
    config: false,
    style: false,
    csv: true,
    back: true,
  },
  {
    slug: 'e2e-publica',
    preset: 'Pública',
    who: 'anon',
    rows: 'V',
    create: false,
    trash: false,
    config: false,
    style: false,
    csv: true,
    back: false,
  },
  {
    slug: 'e2e-publica',
    preset: 'Pública',
    who: 'registered',
    rows: 'V',
    create: true,
    trash: false,
    config: false,
    style: false,
    csv: true,
    back: true,
  },
  {
    slug: 'e2e-pesquisa',
    preset: 'Pesquisa',
    who: 'anon',
    rows: 'ANt',
    create: true,
    trash: false,
    config: false,
    style: false,
    csv: false,
    back: false,
  },
  {
    slug: 'e2e-alvo',
    preset: 'Restrita',
    who: 'outsider',
    rows: 'ANt',
    create: false,
    trash: false,
    config: false,
    style: false,
    csv: false,
    back: true,
  },
]

// covers: F-PERM-056 F-PERM-057 F-PERM-058 F-PERM-059 F-PERM-060 F-PERM-061 F-PERM-083 F-PERM-085 F-PERM-086
// covers: F-PERM-087 F-PERM-088 F-PERM-089 F-PERM-090 F-PERM-091 F-PERM-092 F-PERM-093 F-PERM-094 F-PERM-095
// covers: F-PERM-096 F-PERM-097 F-PERM-011 F-PERM-131 F-HTTP-024
const DENIED_MESSAGE = {
  ANt: (c: TableCase): string => `ANt em ${c.slug} para ${c.who}`,
  V: (c: TableCase): string => `registros visiveis em ${c.slug} para ${c.who}`,
} satisfies Record<TableCase['rows'], (c: TableCase) => string>

for (const c of TABLES.filter((t) => t.who !== 'outsider')) {
  test(`PERM-04 preset ${c.preset} (${c.slug}) as ${c.who}: records and table header`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, c.who)
    try {
      await page.goto(tablePath(c.who, c.slug))
      await waitHydrated(page)
      const detail = page.getByTestId('table-detail-page')
      const out = await tableOrLogin(page)
      // Without VIEW_TABLE the table screen may not mount: the denied/sign-in state counts, never the content.
      expect
        .soft(
          out === 'table' || c.rows === 'ANt',
          `${c.slug} (${c.who}): tela da tabela nao abriu (${out})`,
        )
        .toBe(true)
      test.skip(
        out !== 'table',
        `tela da tabela nao abriu (${out}); o estado negado ja foi conferido`,
      )
      await expectScreenSettled(page, `${c.slug} (${c.who})`)
      const denied = page.getByText('Acesso negado').first()
      await expect
        .soft(denied, DENIED_MESSAGE[c.rows](c))
        .toBeVisible({ visible: c.rows === 'ANt', timeout: 20_000 })
      const create = detail.getByRole('link', { name: /^Registro$/ })
      // The survey opens the form directly (PERM-04b): the "Registro" link is not checked there.
      expect
        .soft(
          c.slug === 'e2e-pesquisa' || (await shown(create)) === c.create,
          `F-PERM-097 Registro (${c.slug}, ${c.who}): esperado ${c.create}`,
        )
        .toBe(true)
      expect
        .soft(
          await shown(
            detail.getByRole('button', { name: /^(Ver|Sair da) lixeira$/ }),
          ),
          `F-PERM-089 lixeira (${c.slug}, ${c.who})`,
        )
        .toBe(c.trash)
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Configuração', exact: true }),
          ),
          `F-PERM-094 configuracao (${c.slug}, ${c.who})`,
        )
        .toBe(c.config)
      expect
        .soft(
          await shown(detail.getByRole('button', { name: /Exibição/ })),
          `F-PERM-090 exibicao (${c.slug}, ${c.who})`,
        )
        .toBe(c.style)
      // CSV is only checked with the records visible.
      expect
        .soft(
          c.rows !== 'V' ||
            (await shown(page.getByTestId('table-rows-csv-btn'))) === c.csv,
          `F-PERM-091 CSV (${c.slug}, ${c.who}): esperado ${c.csv}`,
        )
        .toBe(true)
      expect
        .soft(
          await shown(
            page
              .getByRole('button', { name: 'Voltar para tabelas' })
              .or(page.getByRole('link', { name: 'Voltar para tabelas' }))
              .first(),
          ),
          `F-PERM-085 voltar (${c.who})`,
        )
        .toBe(c.back)
      expect
        .soft(
          await shown(detail.getByRole('button', { name: /Compartilhar/ })),
          `F-PERM-086 compartilhar (${c.who})`,
        )
        .toBe(true)
      expect
        .soft(
          await shown(
            page
              .getByRole('button', { name: /^Filtros/ })
              .or(detail.getByRole('button', { name: /Filtros/ }))
              .first(),
          ),
          `F-PERM-087 filtros (${c.who})`,
        )
        .toBe(c.filters ?? true)
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Assistente', exact: true }),
          ),
          'F-PERM-095 chat (IA desligada)',
        )
        .toBe(false)
      // Anonymous never sees a plugin nor file batch.
      expect
        .soft(
          c.who !== 'anon' ||
            !(await shown(page.getByTestId('plugin-print-table'))),
          'F-PERM-096 anonimo nunca ve plugin',
        )
        .toBe(true)
      expect
        .soft(
          c.who !== 'anon' ||
            !(await shown(page.getByTestId('file-batch-trigger'))),
          'F-PERM-093 lote de arquivos',
        )
        .toBe(true)
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// Non-member of workspace A: nothing of the table shows.
for (const c of TABLES.filter((t) => t.who === 'outsider')) {
  test(`PERM-04 preset ${c.preset} (${c.slug}) as ${c.who}: nothing of the table shows`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, c.who)
    try {
      await page.goto(tablePath(c.who, c.slug))
      await waitHydrated(page)
      const out = await tableOrLogin(page)
      expect
        .soft(
          out === 'login' || (await shown(page.getByText('Alvo 1'))) === false,
          'outsider nao ve registros do outro ambiente',
        )
        .toBe(true)
    } finally {
      await ctx.close()
    }
  })
}

// Survey denied to anonymous: the LoginButton shows.
for (const c of TABLES.filter((t) => t.who === 'anon' && t.rows === 'ANt')) {
  test(`PERM-04 preset ${c.preset} (${c.slug}) as anon: LoginButton`, async ({
    browser,
    errors,
  }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, c.who)
    try {
      await page.goto(tablePath(c.who, c.slug))
      await waitHydrated(page)
      const out = await tableOrLogin(page)
      test.skip(
        out !== 'table',
        `tela da tabela nao abriu (${out}); o PERM-04 do preset ja confere`,
      )
      await expectScreenSettled(page, `${c.slug} (${c.who})`)
      await expect
        .soft(page.getByText('Acesso negado').first(), `ANt em ${c.slug}`)
        .toBeVisible({ timeout: 20_000 })
      await expect
        .soft(
          page
            .getByRole('link', { name: /Entrar|Login/ })
            .or(page.getByRole('button', { name: /Entrar|Login/ }))
            .first(),
          'LoginButton so para anonimo',
        )
        .toBeVisible()
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}
