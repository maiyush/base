import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { api } from './support/admin'
import { ok } from './support/api'
import { allowShellDups } from './support/base-ui'
import { withExtension } from './support/extensions'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

test.beforeEach(({ errors }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
})

/**
 * Script section 2.11 (DASH-01) and map 4.7 (F-DASH-*).
 * There is no menu item for /dashboard (F-DASH-001): the route only opens by URL.
 */
test.use({ storageState: statePath('master') })

test.describe('Dashboard (DASH-*)', () => {
  // covers: F-DASH-001 F-DASH-002 F-DASH-003 F-DASH-004 F-DASH-005 F-DASH-006 F-DASH-007 F-DASH-008 F-DASH-009 F-DASH-010 F-DASH-011 F-DASH-012
  // FE-034: the panel of made-up numbers (mock-data.ts) is gone. `/dashboard` now redirects
  // to the apps/dashboard module (`/e/apps/dashboard`), which reads `GET /e/apps/dashboard/stats`.
  // The spec enables the module (global setting, restored in the finally) and compares with the API.
  test('DASH-01 panel: cards, charts and activity; numbers compared with the API', async ({
    page,
    errors,
    a11y,
  }) => {
    const master = await api('master')
    const restore = await withExtension(master, 'dashboard')
    try {
      await page.goto('/tables')
      await expect(page.getByTestId('app-sidebar')).toBeVisible({
        timeout: 30_000,
      })
      // Client navigation (no SSR): the old address leads to the module.
      await page.evaluate(() => {
        window.history.pushState({}, '', '/dashboard')
        window.dispatchEvent(new PopStateEvent('popstate', { state: {} }))
      })
      await expect(page).toHaveURL(/\/e\/apps\/dashboard$/)
      const mod = page.getByTestId('module-dashboard')
      await expect(mod).toBeVisible({ timeout: 30_000 })
      await expect
        .soft(mod.getByRole('heading', { name: 'Dashboard' }))
        .toBeVisible()

      const stats = await ok<{
        totals: {
          tables: number
          users: number
          records: number
          activeUsers: number
        }
      }>(await master.get('/e/apps/dashboard/stats'))
      const card = (t: string): Locator => page.getByTestId(`stat-card-${t}`)
      const n = (v: number): string => v.toLocaleString('pt-BR')
      await expect(card('Total de Tabelas')).toContainText(
        n(stats.totals.tables),
        { timeout: 20_000 },
      )
      await expect
        .soft(card('Total de Usuários'))
        .toContainText(n(stats.totals.users))
      await expect
        .soft(card('Total de Registros'))
        .toContainText(n(stats.totals.records))
      await expect
        .soft(card('Usuários Ativos'))
        .toContainText(n(stats.totals.activeUsers))
      // The logged-in MASTER counts: the total is never zero, and the percentage always shows.
      expect(stats.totals.users).toBeGreaterThan(0)
      const pct = Math.round(
        (stats.totals.activeUsers / stats.totals.users) * 100,
      )
      await expect
        .soft(card('Usuários Ativos'))
        .toContainText(`${pct}% do total`)
      await expect
        .soft(
          // The title also appears as chart <title> and table caption (a11y data table).
          page
            .getByTestId('chart-tables')
            .getByText('Tabelas Criadas por Mês')
            .first(),
        )
        .toBeVisible()
      await expect
        .soft(
          page
            .getByTestId('chart-users')
            .getByText('Usuários por Status')
            .first(),
        )
        .toBeVisible()
      await expect.soft(page.getByTestId('recent-activity')).toBeVisible()
      await a11y('dashboard')
    } finally {
      await restore()
      await master.dispose()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('DASH-01a route without guard: REGISTERED opens /dashboard (documented as MASTER only)', async ({
    browser,
    errors,
  }) => {
    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/dashboard')
      // RT-02: without the apps/dashboard module visible, /dashboard leads to the home route. The redirect
      // is the anchor of the "did not open the panel" below.
      await expect
        .soft(reg.page, 'REGISTERED vai para a rota inicial')
        .toHaveURL(/\/tables(\?.*)?$/)
      await expect
        .soft(
          reg.page.getByTestId('dashboard-page'),
          'REGISTERED abre o painel (R/dashboard/index.tsx:5 sem guarda)',
        )
        .toHaveCount(0)
      await expect
        .soft(reg.page.getByTestId('app-sidebar').getByText('Dashboard'))
        .toHaveCount(0)
    } finally {
      await reg.context.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
})
