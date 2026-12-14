import type { Route } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { BELL_NAME, notifyUser } from './support/admin'
import { master, seed } from './support/api'
import { uiLogin, waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  clickIfVisible,
  fakeMenus,
  fakeNotification,
  reopenPopover,
  reopenSidebar,
  sidebar,
  sidebarState,
  toast,
  waitApi,
} from './support/base-ui'
import { WS_A } from './support/env'
import { defined } from './support/narrow'
import { allowEditorNoise } from './support/rich-editor'
import { allowSessionSwitchNoise, cookie, tempUser } from './support/session'
import { makeKanbanBoard, trashTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * CMP-01..06 — common shell and layout (`components/common/layout/**`, `components/ui/sidebar.tsx`):
 * header, sidebar and dynamic menu, workspace selector, bell, profile menu, theme and logo.
 * Map: section 10.1 to 10.7. Sign out/switch account only with disposable users.
 */
test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-LAY-001 F-LAY-003 F-LAY-004 F-LAY-009 F-LAY-010 F-LAY-011 F-LAY-012 F-LAY-013 F-LAY-014 F-LAY-015
// covers: F-LAY-016 F-LAY-017 F-LAY-018 F-LAY-019 F-LAY-020 F-LAY-021 F-LAY-007 F-LAY-005
test.describe('private shell', () => {
  test.use({ storageState: statePath('master') })

  test('CMP-01 private shell: header, route search, sidebar (logo, groups, items by capability, recursion, unsafe external, tooltip, cookie)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    // Dynamic menu skeleton while GET /menu takes time; then the fake menus.
    await page.route(
      (u) => u.pathname.endsWith('/menu') && u.port === '3000',
      async (route: Route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        await new Promise((r) => setTimeout(r, 1_500))
        await route.fulfill({ json: fakeMenus() })
      },
    )
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('private-layout')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        sidebar(page)
          .locator('[data-sidebar="menu-skeleton"], [data-slot="skeleton"]')
          .first(),
        'esqueleto do menu dinamico',
      )
      .toBeVisible()
    // Header: trigger, search (on /tables), theme, bell, profile — in that order.
    const header = page.getByTestId('app-header')
    await expect(header).toBeVisible()
    const nav = page.getByTestId('header-nav')
    await expect.soft(nav).toBeVisible()
    const order = await header.evaluate((h) => {
      const ids = [
        'sidebar-trigger-btn',
        'search-input',
        'notification-bell',
        'profile-btn',
      ]
      const els = ids.map((id) => h.querySelector(`[data-testid="${id}"]`))
      const theme = h.querySelector('[aria-label="Alternar tema"]')
      const all = [els[0], els[1], theme, els[2], els[3]]
      if (all.some((e) => !e)) return 'faltando'
      // Inside the browser: without the module helper, the narrowing is local.
      for (let i = 1; i < all.length; i++) {
        const prev = all[i - 1]
        const cur = all[i]
        if (
          !prev ||
          !cur ||
          !(
            prev.compareDocumentPosition(cur) & Node.DOCUMENT_POSITION_FOLLOWING
          )
        )
          return 'fora de ordem'
      }
      return 'ok'
    })
    expect
      .soft(order, 'ordem do cabecalho: gatilho, busca, tema, sino, perfil')
      .toBe('ok')
    await expect
      .soft(page.getByTestId('search-input'))
      .toHaveAttribute('placeholder', 'Filtrar esta lista…')
    await expect
      // Exact: the global search ("Buscar…", Ctrl K) also starts with it.
      .soft(page.getByRole('button', { name: 'Buscar', exact: true }))
      .toBeVisible()

    // Sidebar: root, nav, logo (aria-label), Sistema and Conta groups.
    await expect(sidebar(page)).toBeVisible()
    await expect.soft(page.getByTestId('sidebar-nav')).toBeVisible()
    const logo = page.getByTestId('sidebar-logo-link')
    await expect
      .soft(logo)
      .toHaveAttribute('aria-label', 'Ir para página inicial')
    await expect
      .soft(sidebar(page).getByText('Sistema', { exact: true }))
      .toBeVisible({ timeout: 15_000 })
    await expect
      .soft(sidebar(page).getByText('Conta', { exact: true }))
      .toBeVisible()
    for (const id of [
      'tabelas',
      'configurações',
      'menus',
      'grupos',
      'usuários',
      'ferramentas',
      'extensões',
      'ambientes',
      'histórico',
      'perfil',
    ])
      await expect
        .soft(
          page.getByTestId(`sidebar-menu-${id}`).first(),
          `sidebar-menu-${id} (MASTER tem todas as capacidades)`,
        )
        .toBeVisible()

    // Database menus in an untitled group, before "Sistema".
    const sep = page.getByTestId('sidebar-menu-e2e-separador')
    await expect(sep).toBeVisible()
    const before = await sep.evaluate((el) => {
      const sys = [
        ...document.querySelectorAll('[data-testid="app-sidebar"] *'),
      ].find((n) => n.textContent === 'Sistema')
      return (
        !!sys &&
        Boolean(
          el.compareDocumentPosition(sys) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      )
    })
    expect.soft(before, 'menus do banco vem antes do grupo Sistema').toBe(true)
    // Separator without children: button without a link.
    expect.soft(await sep.evaluate((el) => el.tagName)).not.toBe('A')
    await sep.click()
    // The tables list writes the page and the default order to the URL; what matters is not leaving it.
    await expect.soft(page).toHaveURL((u) => u.pathname === '/tables')
    // External `javascript:` becomes an <a> without href; safe external opens in a new tab.
    const js = page.getByTestId('sidebar-menu-e2e-externo-js')
    await expect.soft(js).toBeVisible()
    expect
      .soft(
        await js.getAttribute('href'),
        'externo javascript: nao pode ter href',
      )
      .toBeNull()
    const ext = page.getByTestId('sidebar-menu-e2e-externo')
    await expect.soft(ext).toHaveAttribute('href', /^https:\/\/example\.com/)
    await expect.soft(ext).toHaveAttribute('target', '_blank')
    await expect.soft(ext).toHaveAttribute('rel', 'noopener noreferrer')
    // A parent without url starts closed and the whole row toggles (F-LAY-018).
    const raiz = page.getByTestId('sidebar-menu-e2e-raiz')
    await expect.soft(page.getByTestId('sidebar-menu-e2e-nivel-1')).toBeHidden()
    await raiz.click()
    // A parent with url (Nivel 1..3): the label navigates, chevron "Alternar X" only toggles (F-LAY-019).
    for (let lvl = 1; lvl <= 3; lvl++) {
      await expect(
        page.getByTestId(`sidebar-menu-e2e-nivel-${lvl}`),
      ).toBeVisible()
      await sidebar(page)
        .getByRole('button', { name: `Alternar E2E Nivel ${lvl}` })
        .click()
    }
    // Recursion up to 4 levels: the 4th becomes a plain link and the 5th disappears (F-LAY-020).
    await expect
      .soft(page.getByTestId('sidebar-menu-e2e-nivel-4'))
      .toBeVisible()
    await expect
      .soft(
        sidebar(page).getByRole('button', { name: 'Alternar E2E Nivel 4' }),
        'no 5o nivel o filho vira link simples',
      )
      .toHaveCount(0)
    await expect
      .soft(
        page.getByTestId('sidebar-menu-e2e-nivel-5'),
        'netos alem do limite somem',
      )
      .toHaveCount(0)
    const pad = async (lvl: number): Promise<number> =>
      Number.parseInt(
        await page
          .getByTestId(`sidebar-menu-e2e-nivel-${lvl}`)
          .evaluate((el) => getComputedStyle(el).paddingLeft),
        10,
      )
    expect
      .soft(await pad(2), 'recuo cresce por nivel')
      .toBeGreaterThan(await pad(1))

    // Tooltip on first-level items even when expanded (F-LAY-021).
    await page.getByTestId('sidebar-menu-tabelas').first().hover()
    await expect
      .soft(
        page
          .locator('[data-slot="tooltip-content"]', { hasText: 'Tabelas' })
          .first(),
      )
      .toBeVisible()
    // Active item (F-LAY-015).
    // The item comes from Base UI `useRender`: a boolean state becomes `data-active=""` (absent when inactive).
    await expect
      .soft(page.getByTestId('sidebar-menu-tabelas').first())
      .toHaveAttribute('data-active', '')
    // "Histórico" (privileged) opens the submenu.
    await page.getByTestId('sidebar-menu-histórico').click()
    await expect
      .soft(page.getByTestId('sidebar-menu-ações-dos-usuários'))
      .toBeVisible()
    await expect
      .soft(page.getByTestId('sidebar-menu-erros-do-sistema'))
      .toBeVisible()

    // The logo leads to the home route (no home menu: /tables).
    await page.getByTestId('sidebar-menu-perfil').first().click()
    await expect(page).toHaveURL(/\/profile$/)
    // Route without search (F-LAY-004): /profile.
    await expect
      .soft(page.getByTestId('search-input'), '/profile nao tem busca')
      .toHaveCount(0)
    await logo.click()
    await expect.soft(page).toHaveURL(/\/tables/)

    // Shortcut hint: aria-keyshortcuts and Ctrl/⌘ B in the tooltip.
    await expect
      .soft(
        page.getByRole('button', {
          name: 'Alternar menu lateral',
          exact: true,
        }),
      )
      .toHaveAttribute('aria-keyshortcuts', 'Control+B Meta+B')
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .hover()
    await expect
      .soft(
        page
          .locator('[data-slot="tooltip-content"]')
          .filter({ hasText: 'Alternar menu lateral' }),
      )
      .toContainText(/(Ctrl|⌘)\s*B/)
    // sidebar_state cookie (F-LAY-007): written, but not read — after F5 it comes back open.
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .click()
    await expect.poll(() => sidebarState(page)).toBe('collapsed')
    expect.soft(await cookie(page.context(), 'sidebar_state')).toBe('false')
    await page.reload()
    await waitHydrated(page)
    expect
      .soft(
        await sidebarState(page),
        'sidebar_state=false nao e lido: sidebar volta aberta apos F5 (achado)',
      )
      .toBe('collapsed')
    await reopenSidebar(page)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-LAY-008 F-LAY-005
  test('CMP-01a sidebar on mobile becomes a Sheet: opens from the trigger, sr-only title in English, closes on Esc, outside click and on navigation', async ({
    page,
    errors,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('app-header')).toBeVisible({
      timeout: 30_000,
    })
    const open = async (): Promise<void> => {
      await page
        .getByRole('button', { name: 'Alternar menu lateral', exact: true })
        .click()
      await expect(
        page.locator('[data-mobile="true"][data-sidebar="sidebar"]'),
      ).toBeVisible()
    }
    await open()
    const sheet = page.locator('[data-mobile="true"][data-sidebar="sidebar"]')
    // FE-144: sr-only title and description in Portuguese ("Menu lateral").
    await expect
      .soft(
        page.getByRole('dialog', { name: 'Menu lateral' }),
        'titulo sr-only do Sheet da sidebar',
      )
      .toBeVisible()
    await expect
      .soft(
        page.getByText('Displays the mobile sidebar.'),
        'descricao em ingles (X-09)',
      )
      .toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect.soft(sheet).toBeHidden()
    await open()
    await page.mouse.click(370, 400)
    await expect.soft(sheet, 'clique fora fecha').toBeHidden()
    await open()
    await sheet.getByTestId('sidebar-menu-perfil').first().click()
    await expect.soft(page).toHaveURL(/\/profile$/)
    await expect.soft(sheet, 'clicar num item fecha o Sheet').toBeHidden()
    await page.setViewportSize({ width: 1440, height: 900 })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-LAY-027 F-LAY-028 F-LAY-029 F-LAY-030 F-LAY-031 F-LAY-032 F-LAY-033
  test('CMP-02 workspace selector: skeleton, Ambientes menu, default, switch (reload), manage, instance administration, hidden without workspaces', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
    const s = seed()
    await page.route(
      (u) => u.pathname.endsWith('/workspaces') && u.port === '3000',
      async (route) => {
        await new Promise((r) => setTimeout(r, 1_200))
        await route.fallback()
      },
    )
    await page.goto('/tables')
    await expect
      .soft(
        sidebar(page).locator('[data-slot="skeleton"]').first(),
        'esqueleto do seletor',
      )
      .toBeVisible()
    await waitHydrated(page)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    const sw = page.getByTestId('workspace-switcher')
    await expect(sw).toBeVisible({ timeout: 30_000 })
    await expect.soft(sw).toContainText('Ambiente E2E')
    await expect.soft(sw).toContainText(s.WS_A)
    await sw.click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect
      .soft(menu.getByText('Ambientes', { exact: true }))
      .toBeVisible()
    const itemA = page.getByRole('menuitem', { name: /Ambiente E2E/ })
    await expect.soft(itemA).toContainText('padrão')
    await expect
      .soft(page.getByRole('menuitem', { name: /Gerenciar ambientes/ }))
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: /Administração da instância/ }))
      .toBeVisible()
    // Clicking the active one does nothing.
    let assigns = 0
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) assigns += 1
    })
    await itemA.click()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(600)
    expect.soft(assigns, 'clicar no ambiente ativo recarregou').toBe(0)
    // Switch to the other one: cookie + reload on /tables.
    await sw.click()
    await page.getByRole('menuitem', { name: /E2E Outro/ }).click()
    await page.waitForURL(/\/tables/, { timeout: 30_000 })
    await page.waitForLoadState('load')
    expect
      .soft(await cookie(page.context(), 'activeWorkspaceSlug'))
      .toBe(s.WS_B)
    await expect
      .soft(page.getByTestId('workspace-switcher'))
      .toContainText('E2E Outro')
    // Instance administration: clears the cookie and reloads.
    await page.getByTestId('workspace-switcher').click()
    await page
      .getByRole('menuitem', { name: /Administração da instância/ })
      .click()
    await page.waitForURL(/\/tables/, { timeout: 30_000 })
    await page.waitForLoadState('load')
    expect
      .soft(
        await cookie(page.context(), 'activeWorkspaceSlug'),
        'administracao da instancia apaga o cookie',
      )
      .toBeUndefined()
    await expect
      .soft(page.getByTestId('workspace-switcher'))
      .toContainText('contas e ambientes')
    // "Gerenciar ambientes" -> /workspaces.
    await page.getByTestId('workspace-switcher').click()
    await page.getByRole('menuitem', { name: /Gerenciar ambientes/ }).click()
    await expect.soft(page).toHaveURL(/\/workspaces$/)
    // Back to the default workspace.
    await page.getByTestId('workspace-switcher').click()
    await page.getByRole('menuitem', { name: /Ambiente E2E/ }).click()
    await page.waitForURL(/\/tables/, { timeout: 30_000 })
    await page.waitForLoadState('load')
    expect(await cookie(page.context(), 'activeWorkspaceSlug')).toBe(s.WS_A)
    // Empty list: selector hidden.
    await page.route(
      (u) => u.pathname.endsWith('/workspaces') && u.port === '3000',
      (route) => {
        if (route.request().method() === 'GET')
          return route.fulfill({ json: { data: [], meta: { total: 0 } } })
        return route.fallback()
      },
    )
    await page.reload()
    await waitHydrated(page)
    await expect(sidebar(page)).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByTestId('workspace-switcher'),
        'sem ambientes o seletor some',
      )
      .toHaveCount(0)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-LAY-034 F-LAY-035 F-LAY-036 F-LAY-037 F-LAY-038 F-LAY-039 F-LAY-040 F-LAY-041 F-LAY-042 F-LAY-043 F-LAY-044
  test('CMP-03 bell (simulated list): 99+ badge, loading, empty, read x unread, relative time, mark, see all', async ({
    page,
    errors,
  }) => {
    const now = Date.now()
    const n = (
      id: string,
      title: string,
      ago: number,
      read: boolean,
      action: unknown = null,
    ): Record<string, unknown> =>
      fakeNotification({ now, id, title, ago, read, action })
    let list = [
      n('a'.repeat(24), 'Agora mesmo', 10_000, false, {
        type: 'url',
        href: 'javascript:alert(1)',
      }),
      n('b'.repeat(24), 'Minutos', 5 * 60_000, false, {
        type: 'route',
        href: '/profile',
      }),
      n('c'.repeat(24), 'Antiga', 10 * 86_400_000, true),
    ]
    let slow = true
    await page.route(/:3000\/notifications\/unread-count/, (r) =>
      r.fulfill({ json: { count: 120 } }),
    )
    await page.route(/:3000\/notifications\/paginated/, async (r) => {
      if (slow) await new Promise((res) => setTimeout(res, 1_500))
      await r.fulfill({
        json: {
          data: list,
          meta: {
            total: list.length,
            perPage: 3,
            page: 1,
            lastPage: 1,
            firstPage: 1,
          },
        },
      })
    })
    const reads: Array<string> = []
    await page.route(/:3000\/notifications\/[a-z0-9]+\/read$/, (r) => {
      reads.push(r.request().url())
      return r.fulfill({ json: {} })
    })
    await page.route(/:3000\/notifications\/read-all$/, (r) => {
      reads.push('all')
      return r.fulfill({ json: {} })
    })
    await page.goto('/tables')
    await waitHydrated(page)
    const bell = page.getByRole('button', { name: BELL_NAME })
    // With unread ones the badge goes into the name too (WCAG 2.5.3).
    await expect(bell).toHaveAttribute(
      'aria-label',
      'Notificações: 99+ não lidas',
    )
    await expect.soft(bell, 'mais de 99 vira 99+').toContainText('99+')
    await bell.click()
    const pop = page.locator('[data-slot="popover-content"]').last()
    await expect(pop).toBeVisible()
    await expect
      .soft(pop.getByText('Notificações', { exact: true }))
      .toBeVisible()
    await expect
      .soft(
        pop.locator('[data-slot="spinner"], svg.animate-spin').first(),
        'spinner enquanto carrega',
      )
      .toBeVisible()
    slow = false
    await expect(pop.getByText('Agora mesmo', { exact: true })).toBeVisible({
      timeout: 15_000,
    })
    await expect.soft(pop.getByText('agora', { exact: true })).toBeVisible()
    await expect.soft(pop.getByText('há 5min')).toBeVisible()
    await expect
      .soft(
        pop.getByText(
          new Date(now - 10 * 86_400_000).toLocaleDateString('pt-BR'),
        ),
      )
      .toBeVisible()
    await expect.soft(pop.getByText('Não lida', { exact: true })).toHaveCount(2)
    // "Lida" is screen-reader text beside the check icon, like "Não lida".
    await expect.soft(pop.getByText('Lida', { exact: true })).toHaveCount(1)
    // Mark as read (does not navigate).
    await pop.getByRole('button', { name: 'Marcar como lida' }).first().click()
    await expect.poll(() => reads.length).toBeGreaterThan(0)
    await expect.soft(pop).toBeVisible()
    // Clicking an unsafe `url` notification: marks read, does not navigate, popover does NOT close (reported bug).
    const url0 = page.url()
    const readsBefore = reads.length
    await pop.getByText('Agora mesmo', { exact: true }).click()
    // Anchor: the mark-as-read request, sent by the same click that would navigate.
    await expect
      .configure({ soft: true })
      .poll(() => reads.length, { message: 'clicar nao marcou como lida' })
      .toBeGreaterThan(readsBefore)
    expect.soft(page.url()).toBe(url0)
    // Mark all.
    await pop.getByRole('button', { name: 'Marcar todas' }).click()
    await expect.poll(() => reads.includes('all')).toBe(true)
    // Internal route: navigates and closes.
    await reopenPopover(pop, bell)
    await page
      .locator('[data-slot="popover-content"]')
      .last()
      .getByText('Minutos', { exact: true })
      .click()
    await expect.soft(page).toHaveURL(/\/profile$/)
    // Empty.
    list = []
    await page.route(/:3000\/notifications\/unread-count/, (r) =>
      r.fulfill({ json: { count: 0 } }),
    )
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByRole('button', { name: BELL_NAME })
          .locator('[data-slot="badge"]'),
        'sem nao lidas, sem badge',
      )
      .toHaveCount(0)
    await page.getByRole('button', { name: BELL_NAME }).click()
    const pop2 = page.locator('[data-slot="popover-content"]').last()
    await expect
      .soft(pop2.getByText('Nenhuma notificação por aqui.'))
      .toBeVisible()
    await expect
      .soft(
        pop2.getByRole('button', { name: 'Marcar todas' }),
        'sem nao lidas, nada a marcar',
      )
      .toBeDisabled()
    await pop2.getByRole('link', { name: /Ver todas/ }).click()
    await expect.soft(page).toHaveURL(/\/notifications$/)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// covers: F-LAY-045 F-LAY-046 F-LAY-041 F-LAY-035
test.describe('real-time bell', () => {
  test.use({ storageState: ANON })

  test('CMP-04 real-time bell: a new notification becomes a toast with Abrir and increments the badge; clicking marks it read', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
    const api = await master()
    const u = await tempUser('bell')
    const board = await makeKanbanBoard(
      api,
      `E2E F Sino ${Date.now()}`.slice(0, 40),
    )
    try {
      await uiLogin(page, u.email, u.password)
      const bell = page.getByRole('button', { name: BELL_NAME })
      await expect(bell).toBeVisible()
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await page.waitForTimeout(1_500) // socket conecta
      const title = `Card sino ${Date.now()}`
      await notifyUser(api, board, u._id, title)
      const t = page
        .locator('[data-sonner-toast]')
        .filter({ hasText: /atribu/i })
        .first()
      await expect
        .soft(t, 'toast da notificacao em tempo real')
        .toBeVisible({ timeout: 20_000 })
      await expect
        .soft(bell.locator('[data-slot="badge"]'))
        .toHaveText(/^[1-9]/, { timeout: 15_000 })
      await bell.click()
      const pop = page.locator('[data-slot="popover-content"]').last()
      const item = pop.getByText(/atribu/i).first()
      await expect(item).toBeVisible()
      const read = waitApi(page, 'PATCH', /\/notifications\/[^/]+\/read$/)
      await item.click()
      expect.soft((await read).ok()).toBe(true)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await trashTable(api, board.slug)
      await api.patch(`/users/${u._id}/archive`).catch(() => null)
      await api.delete(`/users/${u._id}`).catch(() => null)
    }
  })
})

// covers: F-LAY-022 F-LAY-023 F-LAY-024 F-LAY-025 F-LAY-026 F-LAY-047 F-LAY-048 F-LAY-049 F-LAY-050 F-LAY-051
// covers: F-LAY-052 F-LAY-053 F-LAY-054 F-LAY-055 F-LAY-056 F-LAY-057 F-CMP-001 F-CMP-002 F-CMP-003 F-CMP-004 F-CMP-005
test.describe('profile and sign-out', () => {
  test.use({ storageState: ANON })

  test('CMP-05 profile menu and LOGOUT_COPY: initials, accounts, switch, sign out of one/all; non-destructive sidebar alert-dialog', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
    errors.allow({ kind: 'console', text: /uncontrolled Select/ })
    // After signing out the test lands on the anonymous sign-in, and the `_authentication` guard asks for the
    // session (accounts 401 + refresh attempt 401): the same noise `allowAnon` allows.
    errors.allow({
      kind: 'http',
      status: 401,
      url: /\/authentication\/(accounts|refresh-token)$/,
    })
    const a = await tempUser('perfa')
    const b = await tempUser('perfb')
    const api = await master()
    try {
      await page.route(/:3000\/profile$/, async (r) => {
        await new Promise((res) => setTimeout(res, 1_000))
        await r.fallback()
      })
      await uiLogin(page, a.email, a.password)
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      const btn = page.getByTestId('profile-btn')
      const initials = a.name
        .split(' ')
        .slice(0, 2)
        .map((w) => defined(w[0]).toUpperCase())
        .join('')
      await expect.soft(btn).toContainText(initials)
      await btn.click()
      const menu = page.getByRole('menu')
      await expect(menu).toBeVisible()
      // Without indexed accounts (just one): name + e-mail in the header, "Sair da conta".
      await expect.soft(menu.getByText(a.email)).toBeVisible()
      await expect
        .soft(page.getByTestId('logout-btn'))
        .toHaveText(/Sair da conta$/)
      await expect.soft(page.getByTestId('logout-all-btn')).toHaveCount(0)
      await expect.soft(page.getByTestId('profile-link')).toBeVisible()
      // Profile alert-dialog (current mode): text, not destructive, outside click does not close; Esc closes (cancels).
      await page.getByTestId('logout-btn').click()
      const pd = page.getByTestId('profile-logout-confirm-dialog')
      await expect(pd).toBeVisible()
      await expect
        .soft(pd.locator('[data-slot="confirm-dialog-title"]'))
        .toHaveText('Sair da conta?')
      // FE-101 (687fee2c7): with a single account, the description does not mention "as outras contas".
      await expect
        .soft(pd.locator('[data-slot="confirm-dialog-description"]'))
        .toHaveText('Você será desconectado desta conta.')
      await expect
        .soft(page.getByTestId('profile-logout-confirm'))
        .toHaveText('Sair')
      // Class of the destructive variant (button.tsx); `/destructive/` would match the base `aria-invalid:border-destructive`.
      await expect
        .soft(
          page.getByTestId('profile-logout-confirm'),
          'destructive={false}: nao e vermelho',
        )
        .not.toHaveClass(/(^|\s)text-destructive(\s|$)/)
      await page.mouse.click(3, 3)
      // A dismiss flips the popup to `data-closed` inside the click handler: readable right away.
      await expect.soft(pd).not.toHaveAttribute('data-closed')
      await expect
        .soft(pd, 'clique fora nao fecha o alert-dialog')
        .toBeVisible()
      // Esc is back to the Base UI default: closes (cancels) the confirmation.
      await page.keyboard.press('Escape')
      await expect.soft(pd, 'Esc nao fechou o alert-dialog').toBeHidden()
      // If Esc did not close it (measured above), cancel with the button.
      await clickIfVisible(page.getByTestId('profile-logout-cancel'))

      // Second account: "Contas" list, initials, check on the active one, switch.
      await btn.click()
      await page
        .getByRole('menuitem', { name: 'Adicionar outra conta' })
        .click()
      await expect(page).toHaveURL(/\?addAccount=1/)
      await waitHydrated(page)
      await page.getByLabel('E-mail', { exact: true }).fill(b.email)
      await page.getByLabel('Senha', { exact: true }).fill(b.password)
      await page.getByRole('button', { name: 'Entrar' }).click()
      await expect(sidebar(page)).toBeVisible({ timeout: 30_000 })
      await btn.click()
      await expect
        .soft(page.getByRole('menu').getByText('Contas', { exact: true }))
        .toBeVisible()
      await expect
        .soft(page.getByTestId(`account-switch-${a._id}`))
        .toContainText(a.email)
      await expect
        .soft(page.getByTestId('logout-btn'))
        .toHaveText(`Sair da conta ${b.name}`)
      await expect
        .soft(page.getByTestId('logout-all-btn'))
        .toHaveText('Sair de todas as contas')
      const sw = waitApi(page, 'POST', /\/authentication\/switch-account$/)
      await page.getByTestId(`account-switch-${a._id}`).click()
      expect.soft((await sw).ok()).toBe(true)
      await expect
        .soft(toast(page, 'success', 'Conta alternada com sucesso.').first())
        .toBeVisible({ timeout: 15_000 })
      await page.waitForLoadState('load')
      await expect(sidebar(page)).toBeVisible({ timeout: 30_000 })
      // Sign out of all (all mode).
      await btn.click()
      await page.getByTestId('logout-all-btn').click()
      const all = alertDialog(page, 'Sair de todas as contas?')
      await expect(all).toBeVisible()
      await expect
        .soft(all)
        .toContainText(
          'Você será desconectado de todas as contas conectadas e voltará para a tela de login.',
        )
      await expect
        .soft(page.getByTestId('profile-logout-confirm'))
        .toHaveText('Sair de todas')
      const out = waitApi(page, 'POST', /\/authentication\/sign-out$/)
      await page.getByTestId('profile-logout-confirm').click()
      expect.soft((await out).request().postDataJSON()).toEqual({ all: true })
      await expect
        .soft(toast(page, 'success', 'Logout realizado com sucesso.').first())
        .toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('sign-in-page')).toBeVisible({
        timeout: 30_000,
      })

      // Sidebar: "Sair" button, alert-dialog (ConfirmDialog), Cancel never disables, confirm with {}.
      await uiLogin(page, a.email, a.password)
      await page.getByTestId('sidebar-logout-btn').click()
      const sd = page.getByTestId('sidebar-logout-confirm-dialog')
      await expect(sd).toBeVisible()
      await expect
        .soft(sd.locator('[data-slot="confirm-dialog-header"]'))
        .toBeVisible()
      await expect
        .soft(sd.locator('[data-slot="confirm-dialog-footer"]'))
        .toBeVisible()
      await expect
        .soft(page.getByTestId('sidebar-logout-cancel'))
        .toHaveAttribute('data-slot', 'confirm-dialog-cancel')
      await expect
        .soft(page.getByTestId('sidebar-logout-confirm'))
        .toHaveAttribute('data-slot', 'confirm-dialog-confirm')
      await page.getByTestId('sidebar-logout-cancel').click()
      await expect.soft(sd).toBeHidden()
      await expect
        .soft(page.getByTestId('sidebar-logout-btn'), 'foco volta ao gatilho')
        .toBeFocused()
      await page.getByTestId('sidebar-logout-btn').click()
      const out2 = waitApi(page, 'POST', /\/authentication\/sign-out$/)
      await page.getByTestId('sidebar-logout-confirm').click()
      expect.soft((await out2).request().postDataJSON()).toEqual({})
      await expect
        .soft(toast(page, 'success', 'Volte sempre.').first())
        .toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('sign-in-page')).toBeVisible({
        timeout: 30_000,
      })
      expect
        .soft(await cookie(page.context(), 'activeWorkspaceSlug'))
        .toBeUndefined()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const u of [a, b]) {
        await api.patch(`/users/${u._id}/archive`).catch(() => null)
        await api.delete(`/users/${u._id}`).catch(() => null)
      }
    }
  })

  // covers: F-LAY-002 F-LAY-058 F-LAY-059 F-LAY-060
  test('CMP-06 anonymous shell (public table), persisted theme and light/dark logo', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 401 })
    errors.allow({ kind: 'console', text: /401|Unauthorized/ })
    await page.goto('/')
    await waitHydrated(page)
    const logos = page.getByTestId('app-logo')
    expect
      .soft(await logos.count(), 'logo claro e escuro com o mesmo test-id')
      .toBeGreaterThanOrEqual(2)
    await expect.soft(logos.first()).toHaveAttribute('alt', 'Logo')
    await expect
      .soft(page.locator('[data-testid="app-logo"]:visible'))
      .toHaveCount(1)
    await page.goto(`/w/${WS_A}/tables/e2e-publica`)
    await waitHydrated(page)
    await expect(page.getByTestId('app-header')).toBeVisible({
      timeout: 30_000,
    })
    await expect.soft(page.getByTestId('app-sidebar')).toHaveCount(0)
    await expect.soft(page.getByTestId('private-layout')).toHaveCount(0)
    await expect
      .soft(
        page.getByRole('button', {
          name: 'Alternar menu lateral',
          exact: true,
        }),
      )
      .toHaveCount(0)
    await expect
      .soft(page.getByRole('button', { name: BELL_NAME }))
      .toHaveCount(0)
    const login = page
      .getByTestId('app-header')
      .getByRole('link', { name: 'Entrar' })
    await expect.soft(login).toBeVisible()
    expect
      .soft(
        await login.getAttribute('data-testid'),
        'login-btn e login-link no mesmo elemento',
      )
      .toMatch(/login-(btn|link)/)
    // Theme: toggles the class on <html>, writes the `theme` cookie and persists after F5.
    const theme = page.getByRole('button', { name: 'Alternar tema' })
    await expect.soft(theme).toHaveAttribute('title', 'Alternar tema')
    const wasDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    await theme.click()
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains('dark'),
        ),
      )
      .toBe(!wasDark)
    const pref =
      (await page.context().cookies()).find((c) => c.name === 'theme')?.value ??
      null
    expect.soft(pref).toBe((wasDark && 'light') || 'dark')
    await page.reload()
    await waitHydrated(page)
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains('dark'),
        ),
      )
      .toBe(!wasDark)
    // The anonymous shell has no logo (F-LAY-002: header with theme + Entrar only); the light/dark logo
    // swap (F-LAY-059) is checked on the sign-in screen, with the persisted theme.
    await page.goto('/')
    await waitHydrated(page)
    const shown = page.locator('[data-testid="app-logo"]:visible')
    await expect.soft(shown).toHaveCount(1)
    expect
      .soft(
        await shown
          .first()
          .evaluate((el) => el.classList.contains('dark:block')),
        'logo do tema ativo',
      )
      .toBe(!wasDark)
    await page.goto(`/w/${WS_A}/tables/e2e-publica`)
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Alternar tema' }).click()
    await login.click()
    // "Entrar" brings the screen back through `?redirect=` (login-button.tsx), on purpose.
    await expect
      .soft(page)
      .toHaveURL(/localhost:\d+\/\?redirect=%2Ftables%2Fe2e-publica$/)
    expect.soft(errors.unexpected()).toEqual([])
  })
})
