import { statePath } from './support/actors'
import { api, makeError, openErrors, todayDigits } from './support/admin'
import {
  allowShellDups,
  catchDownload,
  expectToast,
  openSidebarItem,
  rowAction,
  sidebarItem,
  waitApi,
} from './support/base-ui'
import { uniq } from './support/env'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

test.beforeEach(({ errors }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
  // The error list itself shows the message of each recorded 404 ("Página não encontrada"):
  // the error-screen detector matches the row text, not an app error screen.
  errors.allow({ kind: 'error-screen', text: /Histórico de erros/ })
})

/**
 * Script section 2.10 (ERRLOG-01) and map 4.9 (F-ERRLOG-*).
 * The error under test is generated here (404 on a unique path); resolve/reopen only touches it.
 */
test.use({ storageState: statePath('master') })

test.describe('Error history (ERRLOG-*)', () => {
  // covers: F-ERRLOG-001 F-ERRLOG-003 F-ERRLOG-005 F-ERRLOG-006 F-ERRLOG-007 F-ERRLOG-008 F-ERRLOG-009 F-ERRLOG-010 F-ERRLOG-012 F-ERRLOG-013 F-ERRLOG-014 F-ERRLOG-015 F-ERRLOG-016 F-ERRLOG-017 F-ERRLOG-018 F-ERRLOG-019 F-ERRLOG-020 F-ERRLOG-021 F-ERRLOG-022 F-ERRLOG-023 F-ERRLOG-024 F-ERRLOG-025
  test('ERRLOG-01 list, status filter, detail, resolve/reopen and CSV', async ({
    page,
    errors,
    a11y,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const tag = uniq('')
    const err = await makeError(master, tag)
    try {
      await openErrors(page)
      await expect
        .soft(page.getByText('Histórico de erros').first())
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Histórico de erros/)
      await expect
        .soft(page.getByTestId('error-logs-count-badge'))
        .toHaveText(/^\d+ de \d+$/)
      // The cards read the aggregate from `GET /error-logs/stats`, not the open page.
      for (const c of ['Total', 'Hoje', 'Servidor', 'Cliente'])
        await expect.soft(page.getByText(c, { exact: true })).toBeVisible()
      const table = page.getByTestId('data-table')
      for (const h of [
        'Data',
        'Status',
        'Usuário',
        'Método',
        'Mensagem',
        'Causa',
        'URL',
      ])
        await expect
          .soft(
            table.getByRole('columnheader', { name: new RegExp(h) }).first(),
          )
          .toBeVisible()
      await a11y('error-logs')

      // Status filter = 404 (the 10 options, without 401).
      await page.getByRole('button', { name: /^Filtros/ }).click()
      const st = page
        .getByTestId('filter-sidebar')
        .locator('[data-slot="field"]')
        .filter({ has: page.getByText('Status', { exact: true }) })
        .first()
        .getByRole('combobox')
        .first()
      await st.click()
      for (const o of [
        '400 · Requisição inválida',
        '403 · Proibido',
        '404 · Não encontrado',
        '405 · Método não permitido',
        '409 · Conflito',
        '422 · Não processável',
        '429 · Muitas requisições',
        '500 · Erro interno',
        '502 · Bad Gateway',
        '503 · Serviço indisponível',
      ])
        await expect.soft(page.getByRole('option', { name: o })).toBeVisible()
      await expect
        .soft(page.getByRole('option', { name: /^401/ }))
        .toHaveCount(0)
      await page.getByRole('option', { name: '404 · Não encontrado' }).click()
      await page.keyboard.press('Escape')
      const dd = todayDigits()
      const date = page
        .getByTestId('filter-sidebar')
        .getByTestId('datepicker-input')
      await date.click()
      await date.pressSequentially(dd + dd, { delay: 20 })
      await expect
        .soft(
          date,
          'intervalo nao se digita: a mascara corta no fim da 1a data (datepicker.tsx:55-76)',
        )
        .toHaveValue(/~/)
      const t = dd.replace(/^(\d{2})(\d{2})(\d{4})$/, '$1/$2/$3')
      await date.fill(`${t} ~ ${t}`)
      const req = page.waitForRequest(
        (r) =>
          r.url().includes('/error-logs/paginated') &&
          r.url().includes('statuses='),
      )
      await page.getByTestId('filter-submit-btn').click()
      const u = new URL((await req).url())
      expect.soft(u.searchParams.get('statuses')).toBe('404')
      expect.soft(u.searchParams.get('date-from')).toBeTruthy()
      await expect
        .soft(
          page,
          'statuses vai com aspas JSON na URL (%22404%22): string com cara de numero',
        )
        .toHaveURL(/statuses=404(&|$)/)
      await expect.soft(page).toHaveURL(/statuses=(404|%22404%22)/)

      const row = table.locator('tbody tr').filter({ hasText: tag }).first()
      await expect(row).toBeVisible()
      await expect.soft(row.getByText('404')).toBeVisible()

      // Resolve from the row: leaves "Em aberto" without F5; toast with "Ver resolvidos".
      const res = waitApi(
        page,
        'PATCH',
        new RegExp(`/error-logs/${err._id}/resolve$`),
      )
      await rowAction(page, row, 'Marcar como resolvido')
      const rr = await res
      expect.soft(rr.request().postDataJSON()).toEqual({ resolved: true })
      await expectToast(page, 'success', 'Marcado como resolvido')
      await expect
        .soft(page.getByText('Saiu da lista "Em aberto".').first())
        .toBeVisible()
      await expect
        .soft(
          table.locator('tbody tr').filter({ hasText: tag }),
          'resolvido continua em "Em aberto"',
        )
        .toHaveCount(0)
      await page
        .locator('[data-sonner-toast]')
        .getByRole('button', { name: 'Ver resolvidos' })
        .click()
      await expect(page).toHaveURL(/resolved=(true|%22true%22)/)
      await expect
        .soft(
          page,
          'resolved vai com aspas JSON na URL (%22true%22): string, nao booleano',
        )
        .toHaveURL(/resolved=true(&|$)/)
      const toggle = page.getByTestId('error-logs-resolved-toggle')
      await expect
        .soft(toggle.getByRole('button', { name: 'Resolvidos' }))
        .toHaveAttribute('aria-pressed', 'true')
      const rrow = table.locator('tbody tr').filter({ hasText: tag }).first()
      await expect(rrow).toBeVisible()
      await rowAction(page, rrow, 'Reabrir')
      await expectToast(page, 'success', 'Reaberto')
      await expect
        .soft(
          page
            .locator('[data-sonner-toast]')
            .getByRole('button', { name: 'Ver em aberto' }),
        )
        .toBeVisible()
      await toggle.getByRole('button', { name: 'Em aberto' }).click()
      await expect.soft(page).not.toHaveURL(/resolved=(true|%22true%22)/)
      await expect
        .soft(toggle.getByRole('button', { name: 'Em aberto' }))
        .toHaveAttribute('aria-pressed', 'true')

      // CSV of the current page.
      await page.getByTestId('error-logs-csv-btn').click()
      const f = await catchDownload(page, () =>
        page.getByTestId('error-logs-csv-export').click(),
      )
      expect
        .soft(f.name)
        .toMatch(/^historico-erros_\d{4}-\d{2}-\d{2}_\d{4}\.csv$/)
      expect
        .soft(f.text.split('\n')[0])
        .toContain(
          'createdAt,statusCode,message,cause,method,url,user_email,errors',
        )
      await expect
        .soft(
          page.locator('[data-sonner-toast][data-type="success"]', {
            hasText: 'CSV exportado',
          }),
        )
        .toBeVisible()

      // Detail: click the row, resolve/reopen with the button.
      await table.locator('tbody tr').filter({ hasText: tag }).first().click()
      await expect(page).toHaveURL(new RegExp(`/error-logs/${err._id}$`))
      await expect(page.getByTestId('error-log-detail-page')).toBeVisible()
      await expect.soft(page).toHaveTitle(/Detalhes do erro/)
      const view = page.getByTestId('error-log-detail-view')
      for (const l of [
        'Data',
        'Status',
        'Mensagem',
        'Causa',
        'Usuário',
        'Método',
        'URL',
        'Situação',
        'Erros por campo',
      ])
        await expect
          .soft(view.getByText(l, { exact: true }).first())
          .toBeVisible()
      await expect.soft(view.getByText('Em aberto')).toBeVisible()
      await expect
        .soft(
          view.getByText(
            'Este erro não trouxe detalhes por campo; sem conteúdo adicional para exibir.',
          ),
        )
        .toBeVisible()
      const btn = page.getByTestId('error-log-detail-resolve')
      await expect(btn).toHaveText(/Marcar como resolvido/)
      await btn.click()
      await expectToast(page, 'success', 'Marcado como resolvido')
      await expect.soft(btn).toHaveText(/Reabrir/)
      await expect.soft(view.getByText(/Resolvido/)).toBeVisible()
      // By keyboard: the success toast sits over the header button (TASKS 2.23).
      await btn.press('Enter')
      await expectToast(page, 'success', 'Reaberto')
      await expect.soft(btn).toHaveText(/Marcar como resolvido/)
      await page.getByRole('button', { name: 'Voltar' }).first().click()
      await expect.soft(page).toHaveURL(/\/error-logs/)

      // "Visualizar" menu; pagination.
      await page.goto('/error-logs?perPage=10')
      await rowAction(page, table.locator('tbody tr').first(), 'Visualizar')
      await expect.soft(page).toHaveURL(/\/error-logs\/[0-9a-f]{24}$/)
      await page.goto('/error-logs?perPage=10')
      await page.getByTestId('pagination-per-page-select').click()
      await page.getByRole('option', { name: '20' }).click()
      await expect.soft(page).toHaveURL(/perPage=20/)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await master
        .patch(`/error-logs/${err._id}/resolve`, { data: { resolved: false } })
        .catch(() => null)
      await master.dispose()
    }
  })

  // covers: F-ERRLOG-011
  test('ERRLOG-01a filters "Limpar" must not drop resolved=true', async ({
    page,
    errors,
  }) => {
    await page.goto('/error-logs?perPage=10&resolved=true&statuses=404')
    await expect(page.getByTestId('error-logs-page')).toBeVisible()
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await page.getByTestId('filter-clear-btn').click()
    await expect.soft(page).not.toHaveURL(/statuses=/)
    await expect
      .soft(page, '"Limpar" apagou resolved=true (filter-fields.tsx:248-256)')
      .toHaveURL(/resolved=(true|%22true%22)/)
    await expect
      .soft(
        page
          .getByTestId('error-logs-resolved-toggle')
          .getByRole('button', { name: 'Resolvidos' }),
      )
      .toHaveAttribute('aria-pressed', 'true')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-ERRLOG-002 F-ERRLOG-004
  test('ERRLOG-01b empty states, skeleton and no privilege', async ({
    page,
    browser,
    errors,
  }) => {
    const empty = {
      data: [],
      meta: { total: 0, page: 1, perPage: 10, lastPage: 1, firstPage: 1 },
    }
    await page.goto('/tables')
    await page.route(
      (u) => u.pathname === '/error-logs/paginated',
      async (r) => {
        await new Promise((done) => setTimeout(done, 1_200))
        await r.fulfill({ json: empty })
      },
    )
    await openSidebarItem(page, 'Erros do sistema', 'Histórico')
    await expect
      .soft(page.getByText('Nenhum erro em aberto').first())
      .toBeVisible({ timeout: 15_000 })
    await page
      .getByTestId('error-logs-resolved-toggle')
      .getByRole('button', { name: 'Resolvidos' })
      .click()
    await expect
      .soft(page.getByText('Nenhum erro resolvido').first())
      .toBeVisible()
    await expect
      .soft(page.getByTestId('error-logs-csv-btn'), 'CSV habilitado sem linhas')
      .toBeDisabled()
    await page.unrouteAll({ behavior: 'wait' })

    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/tables')
      await expect
        .soft(sidebarItem(reg.page, 'Erros do sistema'))
        .toHaveCount(0)
      for (const path of [
        '/error-logs',
        '/error-logs/000000000000000000000000',
      ]) {
        await reg.page.goto(path)
        await reg.page.waitForURL(/\/tables/)
        expect.soft(new URL(reg.page.url()).pathname).toBe('/tables')
      }
    } finally {
      await reg.context.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
})
