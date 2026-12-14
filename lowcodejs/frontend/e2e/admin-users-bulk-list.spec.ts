import { statePath } from './support/actors'
import { api, createTempUser, destroyUser } from './support/admin'
import type { TempUser } from './support/admin'
import { ok, seed } from './support/api'
import {
  allowShellDups,
  catchDownload,
  exerciseAlertDialog,
  expectToast,
  openFilters,
  rowWith,
  sidebarItem,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import { defined, typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'
import { gotoUsersSearch } from './support/users'

/**
 * Script section 2.4, USR-04 (bulk), USR-05 (search, filter, pagination) and USR-06 (without
 * MANAGE_USERS); USR-01 to 03 are in `admin-users.spec.ts`, the helpers in `support/users.ts`.
 * Trash/deletion/bulk only with disposable users created here; never @e2e.local actors.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Users (USR-*)', () => {
  // covers: F-USR-011 F-USR-034 F-USR-035 F-USR-036 F-USR-037 F-USR-038 F-USR-039 F-USR-040 F-USR-041
  test('USR-04 bulk actions: status, trash, restore and delete (captcha)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const prefix = `lote${uniq('')}`
    const users: Array<TempUser> = []
    try {
      for (let i = 0; i < 3; i++)
        users.push(await createTempUser(master, prefix))
      const select = async (): Promise<void> => {
        for (const u of users)
          await rowWith(page, u.email)
            .getByRole('checkbox', { name: 'Selecionar usuário' })
            .click()
      }
      await gotoUsersSearch(page, prefix)
      // Select all (current page) and clear.
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      await expect.soft(page.getByText('3 itens selecionados')).toBeVisible()
      await page.getByRole('button', { name: 'Limpar seleção' }).click()
      await expect.soft(page.getByText(/itens? selecionados?/)).toHaveCount(0)
      // Just one: singular text; clicking the checkbox does not open the row.
      await rowWith(page, defined(users[0]).email)
        .getByRole('checkbox', { name: 'Selecionar usuário' })
        .click()
      await expect.soft(page.getByText('1 item selecionado')).toBeVisible()
      await expect.soft(page).toHaveURL(/\/users\?/)
      await page.getByRole('button', { name: 'Limpar seleção' }).click()

      await select()
      await expect(page.getByText('3 itens selecionados')).toBeVisible()
      await page.getByTestId('bulk-user-status-btn').click()
      await expect.soft(page.getByText('Definir status')).toBeVisible()
      const up = waitApi(page, 'PATCH', /\/users\/bulk-update$/)
      await page.getByRole('menuitem', { name: 'Desativar' }).click()
      const upr = await up
      expect
        .soft(upr.request().postDataJSON())
        .toMatchObject({ status: 'INACTIVE' })
      await expectToast(page, 'success', '3 usuários atualizados.')
      await expect
        .soft(page.getByText('3 itens selecionados'), 'selecao nao limpou')
        .toHaveCount(0)
      for (const u of users)
        await expect
          .soft(rowWith(page, u.email).getByText('Inativo'))
          .toBeVisible()

      await select()
      await page.getByTestId('bulk-user-status-btn').click()
      await page.getByRole('menuitem', { name: 'Ativar', exact: true }).click()
      await expectToast(page, 'success', '3 usuários atualizados.')

      await select()
      const openBulkTrash = (): Promise<void> =>
        page
          .locator('[data-slot="bulk-action-bar"]')
          .getByRole('button', { name: 'Enviar para lixeira' })
          .click()
      const bt = await exerciseAlertDialog(
        page,
        openBulkTrash,
        'Enviar usuários para a lixeira',
        { leaveOpen: true },
      )
      const btr = waitApi(page, 'PATCH', /\/users\/bulk-archive$/)
      await bt.getByRole('button', { name: 'Enviar para lixeira' }).click()
      expect.soft((await btr).status()).toBeLessThan(300)
      await expectToast(page, 'success', '3 usuários enviados para lixeira.')
      for (const u of users)
        await expect.soft(rowWith(page, u.email)).toHaveCount(0)

      await gotoUsersSearch(page, prefix, '&trashed=true&perPage=50')
      await select()
      await expect
        .soft(
          page.getByTestId('bulk-user-status-btn'),
          'Alterar status na lixeira',
        )
        .toHaveCount(0)
      const openBulkRestore = (): Promise<void> =>
        page
          .locator('[data-slot="bulk-action-bar"]')
          .getByRole('button', { name: 'Restaurar' })
          .click()
      const br = await exerciseAlertDialog(
        page,
        openBulkRestore,
        'Restaurar usuários da lixeira',
        { leaveOpen: true },
      )
      const brr = waitApi(page, 'PATCH', /\/users\/bulk-unarchive$/)
      await br.getByRole('button', { name: 'Restaurar' }).click()
      expect.soft((await brr).status()).toBeLessThan(300)
      await expectToast(page, 'success', '3 usuários restaurados.')

      for (const u of users)
        await ok(await master.patch(`/users/${u._id}/archive`))
      await page.reload()
      await select()
      const openBulkDel = (): Promise<void> =>
        page
          .locator('[data-slot="bulk-action-bar"]')
          .getByRole('button', { name: 'Excluir permanentemente' })
          .click()
      const bd = await exerciseAlertDialog(
        page,
        openBulkDel,
        'Excluir usuários permanentemente',
        { leaveOpen: true },
      )
      await expect
        .soft(bd.getByText('3 itens serão excluídos permanentemente.'))
        .toBeVisible()
      await solveCaptcha(bd)
      const bdr = waitApi(page, 'DELETE', /\/users\/bulk-delete$/)
      await bd.getByTestId('permanent-delete-confirm').click()
      expect.soft((await bdr).status()).toBeLessThan(300)
      await expectToast(
        page,
        'success',
        '3 usuários excluídos permanentemente.',
      )
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      for (const u of users) await destroyUser(master, u._id)
      await master.dispose()
    }
  })

  // covers: F-USR-004 F-USR-007 F-USR-009 F-USR-012 F-USR-013 F-USR-014 F-USR-015 F-USR-016 F-USR-017 F-USR-018 F-USR-020
  test('USR-05 search, filter, sorting and pagination in the URL; F5 and Back; CSV export', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    // Route skeleton (headers) with the list delayed, on client navigation.
    await page.goto('/tables')
    await page.route(
      (u) => u.pathname === '/users/paginated',
      async (r) => {
        await new Promise((done) => setTimeout(done, 1_500))
        await r.fallback()
      },
    )
    await sidebarItem(page, 'Usuários').first().click()
    const sk = page.getByRole('columnheader', { name: 'Papel' })
    await expect
      .soft(sk, 'skeleton diz "Papel" e a tabela diz "Grupo" (B-036)')
      .toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })
    await expect(page.getByTestId('data-table')).toBeVisible()
    for (const h of [
      'order-name',
      'order-email',
      'order-group',
      'order-status',
      'order-created-at',
    ])
      await expect
        .soft(page.getByTestId(`column-header-${h}`).first())
        .toBeVisible()

    // Filtro "Nome" -> search.
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await expect(page.getByTestId('filter-sidebar').first()).toBeVisible()
    await page.getByTestId('filter-input-search').fill('E2E')
    await page.getByTestId('filter-submit-btn').click()
    await expect(page).toHaveURL(/search=E2E/)
    // Filters badge: 1 active filter (the search counted twice is a finding — filter-fields.tsx:327-337).
    await expect
      .soft(page.getByRole('button', { name: /^Filtros/ }))
      .toContainText('1')
    await expect
      .soft(
        page.getByRole('button', { name: /^Filtros/ }),
        'badge conta a busca duas vezes',
      )
      .not.toContainText('2')

    // Sorting by E-mail.
    await page
      .getByTestId('column-header-order-email')
      .first()
      .getByRole('button')
      .last()
      .click()
    const sorted = page.waitForResponse(
      (r) =>
        r.url().includes('/users/paginated') &&
        r.url().includes('order-email=desc'),
    )
    await page.getByTestId('sort-desc-btn').click()
    await expect(page).toHaveURL(/order-email=desc/)
    // The URL changes before the new list arrives: read the rows only after the table shows the sorted response.
    const firstEmail =
      typed<{ data: Array<{ email: string }> }>(await (await sorted).json())
        .data[0]?.email ?? ''
    await expect(
      page
        .getByTestId('data-table')
        .locator('tbody tr')
        .first()
        .locator('td')
        .nth(2),
    ).toHaveText(firstEmail)
    const emails = await page
      .getByTestId('data-table')
      .locator('tbody tr')
      .evaluateAll((rows) =>
        rows
          .map((r) => (r.querySelectorAll('td')[2]?.textContent ?? '').trim())
          .filter(Boolean),
      )
    expect.soft(emails).toEqual([...emails].sort((a, b) => b.localeCompare(a)))
    for (const h of [
      'order-name',
      'order-group',
      'order-status',
      'order-created-at',
    ]) {
      await page
        .getByTestId(`column-header-${h}`)
        .first()
        .getByRole('button')
        .last()
        .click()
      await page.getByTestId('sort-asc-btn').click()
    }
    await expect.soft(page).toHaveURL(/order-created-at=asc/)

    // perPage (navigating between pages is USR-05 pagination, below).
    await page.goto('/users?perPage=10')
    const per = page.getByTestId('pagination-per-page-select')
    await per.click()
    await page.getByRole('option', { name: '20' }).click()
    await expect(page).toHaveURL(/perPage=20/)
    await page.reload()
    await expect.soft(page).toHaveURL(/perPage=20/)
    await page.goBack()
    await expect.soft(page).toHaveURL(/perPage=10/)
    // The perPage select follows the URL on Back (pagination.tsx:48 uses defaultValue).
    await expect
      .soft(per, 'per-page select nao acompanha o Back')
      .toHaveText(/10/)

    // Clear keeps only page/perPage/trashed (and drops the sorting — filter-fields.tsx:248-256).
    await page.goto('/users?perPage=10&search=E2E&order-email=desc')
    // The panel remembers whether it is open (localStorage `lowcodejs:filter-sidebar:v1`): opened on line 669,
    // it reopens by itself, and clicking the trigger closed it with "Limpar" covered by the page.
    await expect(page.getByRole('button', { name: /^Filtros/ })).toBeVisible()
    await openFilters(page, page.getByTestId('filter-clear-btn'))
    await page.getByTestId('filter-clear-btn').click()
    await expect.soft(page).not.toHaveURL(/search=/)
    await expect
      .soft(page, 'Limpar apagou a ordenacao')
      .toHaveURL(/order-email=desc/)

    // Visible columns (persistKey admin:users). The ListShellColumnToggle always mounts
    // in the list bar on desktop.
    const toggle = page.getByRole('button', { name: 'Colunas', exact: true })
    await toggle.click()
    await page.getByTestId('column-toggle-status').click()
    await page.keyboard.press('Escape')
    await expect
      .soft(page.getByTestId('column-header-order-status'))
      .toHaveCount(0)
    await toggle.click()
    await page.getByTestId('column-toggle-status').click()
    await page.keyboard.press('Escape')

    // CSV export with the current filter.
    await page.goto('/users?perPage=10&search=e2e.local')
    const req = page.waitForRequest((r) =>
      r.url().includes('/users/exports/csv'),
    )
    const f = await catchDownload(page, () =>
      page.getByTestId('export-users-csv-btn').click(),
    )
    const url = new URL((await req).url())
    expect.soft(url.searchParams.get('search')).toBe('e2e.local')
    expect.soft(url.searchParams.get('page'), 'CSV manda page').toBeNull()
    expect.soft(f.name).toMatch(/\.csv$/)
    expect.soft(f.text.split('\n').length).toBeGreaterThan(1)
    expect.soft(f.text).toContain('registered@e2e.local')

    // Detail skeleton (F-USR-007): labels as skeleton while the loader runs.
    await page.route(
      (u) => /^\/users\/[0-9a-f]{24}$/.test(u.pathname),
      async (r) => {
        await new Promise((done) => setTimeout(done, 1_500))
        await r.fallback()
      },
    )
    await page.goto('/users?perPage=10')
    await page.getByTestId('data-table').locator('tbody tr').first().click()
    await expect
      .soft(page.getByTestId('user-detail-page'))
      .toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: 'wait' })
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('USR-05 pagination: next, previous, last and first page', async ({
    page,
    errors,
  }) => {
    // List without search, to have more than one page.
    await page.goto('/users?perPage=10')
    const next = page.getByRole('button', { name: 'Próxima página' })
    test.skip(
      !(await next.isEnabled()),
      'ate 10 usuarios na instalacao: nao ha segunda pagina',
    )
    await next.click()
    await expect.soft(page).toHaveURL(/page=2/)
    await page.getByTestId('pagination-prev-btn').click()
    await page
      .getByRole('button', { name: 'Última página', exact: true })
      .click()
    await page.getByTestId('pagination-first-btn').click()
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-USR-002
  test('USR-06 without MANAGE_USERS: menu disappears and the URLs redirect to /tables', async ({
    browser,
    errors,
  }) => {
    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/tables')
      await expect(reg.page.getByTestId('app-sidebar')).toBeVisible()
      await expect.soft(sidebarItem(reg.page, 'Usuários')).toHaveCount(0)
      for (const path of [
        '/users',
        '/users/new',
        `/users/${seed().users.admin}`,
      ]) {
        await reg.page.goto(path)
        await reg.page.waitForURL(/\/tables/)
        expect.soft(new URL(reg.page.url()).pathname, path).toBe('/tables')
        await expect.soft(reg.page.getByTestId('users-page')).toHaveCount(0)
      }
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await reg.context.close()
    }
  })
})
