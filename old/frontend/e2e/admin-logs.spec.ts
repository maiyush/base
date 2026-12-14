import { statePath } from './support/actors'
import {
  api,
  createTempUser,
  destroyUser,
  filterField,
  openLogs,
  todayDigits,
} from './support/admin'
import { ok, seed } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  catchDownload,
  openSidebarItem,
  rowAction,
  sidebarItem,
  waitApi,
} from './support/base-ui'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

/**
 * Script section 2.10 (LOG-01) and map 4.8 (F-LOG-*), plus F-DASH-013 (compact StatCard).
 * Read only: the only write is a disposable user created to produce the searched action.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
})

test.describe('Action history (LOG-*)', () => {
  // covers: F-LOG-001 F-LOG-003 F-LOG-005 F-LOG-006 F-LOG-007 F-LOG-008 F-LOG-009 F-LOG-010 F-LOG-011 F-LOG-013 F-LOG-014 F-LOG-015 F-LOG-016 F-LOG-017 F-LOG-018 F-LOG-019 F-LOG-020 F-LOG-021 F-LOG-022 F-LOG-023 F-LOG-024 F-LOG-025 F-LOG-026 F-DASH-013
  test('LOG-01 list, filters, detail, open target and CSV', async ({
    page,
    errors,
    a11y,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const u = await createTempUser(master, 'log01')
    try {
      await openLogs(page)
      await expect
        .soft(page.getByText('Histórico de ações').first())
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Histórico de ações/)
      await expect.soft(page).toHaveURL(/perPage=10/)
      await expect
        .soft(page.getByTestId('history-count-badge'))
        .toHaveText(/^\d+ de \d+$/)
      // The cards read the aggregate from `GET /logs/stats`, not the open page.
      for (const c of ['Total', 'Hoje', 'Edições', 'Adições'])
        await expect.soft(page.getByText(c, { exact: true })).toBeVisible()
      const table = page.getByTestId('data-table')
      await expect(table).toBeVisible()
      for (const h of [
        'Data',
        'Usuário',
        'Ação',
        'Tipo de objeto',
        'Objeto',
        'URL',
      ])
        await expect
          .soft(
            table.getByRole('columnheader', { name: new RegExp(h) }).first(),
          )
          .toBeVisible()
      await a11y('logs')

      // Filters: Acao = Criacao, Tipo = Usuario, Data = today.
      await page.getByRole('button', { name: /^Filtros/ }).click()
      const action = filterField(page, 'Ação').getByRole('combobox').first()
      await action.click()
      for (const o of ['Criação', 'Edição', 'Exclusão'])
        await expect.soft(page.getByRole('option', { name: o })).toBeVisible()
      await expect
        .soft(page.getByRole('option', { name: 'Chamada de IA' }))
        .toHaveCount(0)
      await page.getByRole('option', { name: 'Criação' }).click()
      await page.keyboard.press('Escape')
      const tipo = filterField(page, 'Tipo de objeto')
        .getByRole('combobox')
        .first()
      await tipo.click()
      for (const o of [
        'Tabela',
        'Campo',
        'Registro',
        'Menu',
        'Usuário',
        'Configuração',
        'Grupo de usuário',
      ])
        await expect
          .soft(page.getByRole('option', { name: o, exact: true }))
          .toBeVisible()
      await page.getByRole('option', { name: 'Usuário', exact: true }).click()
      await page.keyboard.press('Escape')
      // The filter's Data field is `data-slot="filter-date"` (filter-fields.tsx:657), not `field`.
      const date = page
        .getByTestId('filter-sidebar')
        .locator('[data-slot="filter-date"]')
        .getByTestId('datepicker-input')
      await date.click()
      await date.pressSequentially(todayDigits() + todayDigits(), { delay: 20 })
      // UX finding: the range mask never inserts the "~" and drops the typed input (datepicker.tsx:55-76).
      await expect
        .soft(
          date,
          'intervalo nao se digita: a mascara corta no fim da 1a data',
        )
        .toHaveValue(/~/)
      const t = todayDigits().replace(/^(\d{2})(\d{2})(\d{4})$/, '$1/$2/$3')
      await date.fill(`${t} ~ ${t}`)
      const list = page.waitForRequest(
        (r) =>
          r.url().includes('/logs/paginated') && r.url().includes('actions='),
      )
      await page.getByTestId('filter-submit-btn').click()
      const req = new URL((await list).url())
      expect.soft(req.searchParams.get('actions')).toBe('CREATE')
      expect.soft(req.searchParams.get('objects')).toBe('USER')
      expect
        .soft(req.searchParams.get('date-from'), 'date-from nao foi')
        .toBeTruthy()
      expect
        .soft(req.searchParams.get('date-to'), 'date-to nao foi')
        .toBeTruthy()
      await expect.soft(page).toHaveURL(/actions=CREATE/)
      await expect.soft(page).toHaveURL(/date-range-initial=/)

      // The creation of the disposable user shows; only Criacao on the page (Edicoes 0).
      const row = table
        .locator('tbody tr')
        .filter({ hasText: '/users' })
        .first()
      await expect(row).toBeVisible()
      await expect.soft(row.getByText('Criação')).toBeVisible()

      // Sorting by the header.
      await page
        .getByTestId('column-header-order-created-at')
        .first()
        .getByRole('button')
        .last()
        .click()
        .catch(async () => {
          await table
            .getByRole('columnheader', { name: /Data/ })
            .getByRole('button')
            .last()
            .click()
        })
      await page.getByTestId('sort-asc-btn').click()
      await expect.soft(page).toHaveURL(/order-created-at=asc/)
      await page
        .getByTestId('column-header-order-created-at')
        .first()
        .getByRole('button')
        .last()
        .click()
        .catch(() => undefined)
      await page
        .getByTestId('sort-desc-btn')
        .click()
        .catch(() => undefined)

      // CSV (current page only, generated on the client).
      await page.getByTestId('history-csv-btn').click()
      const f = await catchDownload(page, () =>
        page.getByTestId('history-csv-export').click(),
      )
      expect
        .soft(f.name)
        .toMatch(/^historico-acoes_\d{4}-\d{2}-\d{2}_\d{4}\.csv$/)
      expect
        .soft(f.text.split('\n')[0])
        .toContain('createdAt,user_id,user_email,action,object,object_id,url')
      await expect
        .soft(
          page.locator('[data-sonner-toast][data-type="success"]', {
            hasText: 'CSV exportado',
          }),
        )
        .toBeVisible()
      await expect
        .soft(page.getByText(/\d+ registros? no arquivo/))
        .toBeVisible()

      // Row menu: Visualizar and Abrir destino.
      const target = table
        .locator('tbody tr')
        .filter({ hasText: '/users' })
        .first()
      await target.getByRole('button', { name: 'Ações' }).click()
      await expect
        .soft(page.getByRole('menuitem', { name: 'Abrir destino' }))
        .toBeVisible()
      await page.getByRole('menuitem', { name: 'Visualizar' }).click()
      await expect(page).toHaveURL(/\/logs\/[0-9a-f]{24}$/)
      await expect(page.getByTestId('log-detail-page')).toBeVisible()
      await expect.soft(page).toHaveTitle(/Detalhes do log/)
      const view = page.getByTestId('log-detail-view')
      for (const l of [
        'Data',
        'Usuário',
        'Ação',
        'Tipo de objeto',
        'ID do objeto',
        'URL',
        'Conteúdo',
      ])
        await expect
          .soft(view.getByText(l, { exact: true }).first())
          .toBeVisible()
      await expect
        .soft(view.getByText('Master E2E (master@e2e.local)'))
        .toBeVisible()
      // Back keeps the filters (history.back).
      await page.getByRole('button', { name: 'Voltar' }).first().click()
      await expect.soft(page).toHaveURL(/actions=CREATE/)

      // Clicking the row opens the detail; "Abrir destino" leads to the user.
      await table
        .locator('tbody tr')
        .filter({ hasText: '/users' })
        .first()
        .click()
      await expect(page.getByTestId('log-detail-page')).toBeVisible()
      await page.getByTestId('log-detail-open-target').click()
      await expect.soft(page).toHaveURL(/\/users(\/[0-9a-f]{24})?/)

      // perPage (the second page is LOG-01 pagination, below).
      await page.goto('/logs?perPage=10')
      await page.getByTestId('pagination-per-page-select').click()
      await page.getByRole('option', { name: '20' }).click()
      await expect.soft(page).toHaveURL(/perPage=20/)
      await expect.soft(page).not.toHaveURL(/page=2/)

      // Visible columns (persistKey admin:history). The ListShellColumnToggle
      // always mounts in the list bar on desktop.
      await page.getByRole('button', { name: 'Colunas', exact: true }).click()
      await page
        .getByTestId('column-toggle-url')
        .click()
        .catch(() => undefined)
      await page.keyboard.press('Escape')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  test('LOG-01 pagination: second page and perPage go back to page 1', async ({
    page,
    errors,
  }) => {
    await page.goto('/logs?perPage=10')
    const next = page.getByRole('button', { name: 'Próxima página' })
    test.skip(
      !(await next.isEnabled()),
      'historico com ate 10 registros: nao ha segunda pagina',
    )
    const pg = page.waitForRequest(
      (r) => r.url().includes('/logs/paginated') && r.url().includes('page=2'),
    )
    await next.click()
    await pg
    await expect.soft(page).toHaveURL(/page=2/)
    await page.getByTestId('pagination-per-page-select').click()
    await page.getByRole('option', { name: '20' }).click()
    await expect.soft(page).toHaveURL(/perPage=20/)
    await expect.soft(page).not.toHaveURL(/page=2/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // LOG-01a (F-LOG-012) is gone: the "Hoje (página)" card only counted the open page.
  // "Hoje" came back as an aggregate of `GET /logs/stats`, with the browser time zone;
  // the day cutoff is covered by the backend e2e (logger/audit/stats).

  // covers: F-LOG-002 F-LOG-004
  test('LOG-01b without privilege: /logs and /logs/<id> redirect; ADMINISTRATOR opens without error', async ({
    browser,
    page,
    errors,
  }) => {
    const master = await api('master')
    const one = await ok<{ data: Array<{ _id: string }> }>(
      await master.get('/logs/paginated', { params: { page: 1, perPage: 1 } }),
    )
    const id = one.data[0]?._id ?? '000000000000000000000000'
    // Route skeleton (headers) with the list delayed.
    await page.goto('/tables')
    // Client navigation only: clicking the sidebar link before hydration is a full document load,
    // the SSR fetches the list on the server and no route skeleton (pendingMs 0) ever shows.
    await waitHydrated(page)
    await page.route(
      (u) => u.pathname === '/logs/paginated',
      async (r) => {
        await new Promise((done) => setTimeout(done, 1_500))
        await r.fallback()
      },
    )
    await openSidebarItem(page, 'Ações dos usuários', 'Histórico')
    await expect
      .soft(
        // The header name also carries its options button ("Objeto Opções da coluna
        // Objeto", table-column-header.tsx): anchored at the start, so "Tipo de objeto" stays out.
        page.getByRole('columnheader', { name: /^Objeto\b/ }).first(),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })
    for (const key of ['registered', 'manager'] as const) {
      const c = await actorContext(browser, key)
      try {
        await c.page.goto('/tables')
        await expect(c.page.getByTestId('app-sidebar')).toBeVisible({
          timeout: 30_000,
        })
        await expect
          .soft(sidebarItem(c.page, 'Histórico'), `${key} ve Historico`)
          .toHaveCount(0)
        for (const path of ['/logs', `/logs/${id}`]) {
          await c.page.goto(path)
          await c.page.waitForURL(/\/tables/)
          expect
            .soft(new URL(c.page.url()).pathname, `${key} ${path}`)
            .toBe('/tables')
        }
      } finally {
        await c.context.close()
      }
    }
    const adm = await actorContext(browser, 'admin')
    const denied: Array<string> = []
    adm.page.on('response', (r) => {
      if (r.status() === 403) denied.push(r.url())
    })
    try {
      await adm.page.goto('/logs')
      await expect.soft(adm.page.getByTestId('history-page')).toBeVisible()
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await adm.page.waitForTimeout(1_500)
      expect
        .soft(
          denied,
          'ADMINISTRATOR em /logs recebe 403 (GET /setting — B-054)',
        )
        .toEqual([])
    } finally {
      await adm.context.close()
      await master.dispose()
    }
    expect.soft(errors.unexpected()).toEqual([])
    expect.soft(seed().WS_A).toBeTruthy()
  })

  test('LOG-01c "Visualização" enabled in Configuracoes shows as an option of the "Ação" filter', async ({
    page,
    errors,
  }) => {
    // The filter reads AUDIT_LOG_ACTIONS; here it only checks that the option list follows the current Setting.
    const master = await api('master')
    const s = await ok<{ AUDIT_LOG_ACTIONS: Array<string> }>(
      await master.get('/setting'),
    )
    await master.dispose()
    await openLogs(page)
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await filterField(page, 'Ação').getByRole('combobox').first().click()
    const labels: Record<string, string> = {
      VIEW: 'Visualização',
      CREATE: 'Criação',
      UPDATE: 'Edição',
      DELETE: 'Exclusão',
    }
    for (const [k, l] of Object.entries(labels))
      await expect
        .soft(page.getByRole('option', { name: l }), `${l}`)
        .toHaveCount(Number(s.AUDIT_LOG_ACTIONS.includes(k)))
    await page.keyboard.press('Escape')
    const v = waitApi(page, 'GET', /\/logs\/paginated$/).catch(() => null)
    await page.getByTestId('filter-clear-btn').click()
    await v
    await expect.soft(page).not.toHaveURL(/actions=/)
    await rowAction(
      page,
      page.getByTestId('data-table').locator('tbody tr').first(),
      'Visualizar',
    ).catch(() => undefined)
    expect.soft(errors.unexpected()).toEqual([])
  })
})
