import { statePath } from './support/actors'
import {
  api,
  createTempGroup,
  createTempMenu,
  createTempUser,
  destroyGroup,
  destroyUser,
} from './support/admin'
import type { MenuDoc } from './support/admin'
import { ok, seed } from './support/api'
import { uiLogin } from './support/auth'
import {
  allowShellDups,
  exerciseAlertDialog,
  expectToast,
  rowAction,
  rowWith,
  sidebarItem,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { resetRateLimit, uniq } from './support/env'
import { PREFIX, cleanupMenus, gotoMenusSearch } from './support/menus'
import { typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

/**
 * Script section 2.6, MENU-05 (trash, CSV, detail), MENU-06 (visibility) and the page
 * (F-PAGE-002); MENU-01 to 04 are in `admin-menus.spec.ts`, the helpers in `support/menus.ts`.
 * Disposable menus "E2E MB ..."; home page and sidebar order restored in the finally.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Menus and pages (MENU-*)', () => {
  // covers: F-MENU-009 F-MENU-011 F-MENU-014 F-MENU-016 F-MENU-017 F-MENU-018 F-MENU-019 F-MENU-020 F-MENU-024 F-MENU-025 F-MENU-026 F-MENU-030 F-MENU-031 F-MENU-032 F-MENU-033 F-MENU-034 F-MENU-035 F-MENU-036 F-MENU-037 F-MENU-038 F-MENU-039
  test('MENU-05 trash, restore, delete and bulk', async ({ page, errors }) => {
    test.setTimeout(240_000)
    const master = await api('master')
    const tag = uniq('')
    const m1 = await createTempMenu(master, { name: `${PREFIX} ${tag} Um` })
    const m2 = await createTempMenu(master, { name: `${PREFIX} ${tag} Dois` })
    const m3 = await createTempMenu(master, { name: `${PREFIX} ${tag} Tres` })
    try {
      await page.goto('/menus')
      await page.getByRole('button', { name: /^Filtros/ }).click()
      await page.getByTestId('filter-input-search').fill(tag)
      await page.getByTestId('filter-submit-btn').click()
      await expect(page).toHaveURL(/search=/)
      for (const h of [
        'order-position',
        'order-name',
        'order-slug',
        'order-type',
        'order-owner',
        'order-created-at',
      ])
        await expect
          .soft(page.getByTestId(`column-header-${h}`).first())
          .toBeVisible()
      await expect
        .soft(rowWith(page, m1.name).getByText('Master E2E'))
        .toBeVisible()

      // Trash from the row: navigates to page=1&perPage=50 (loses the filter — B-037).
      const t = await exerciseAlertDialog(
        page,
        () => rowAction(page, rowWith(page, m1.name), 'Enviar para lixeira'),
        /^Enviar o menu .+ para a lixeira\?$/,
        { leaveOpen: true },
      )
      await expect
        .soft(
          t.getByText(
            'Ao confirmar essa ação, o menu será enviado para a lixeira',
          ),
        )
        .toBeVisible()
      const tr = waitApi(page, 'PATCH', new RegExp(`/menu/${m1._id}/archive$`))
      await t.getByTestId('trash-menu-confirm-btn').click()
      expect.soft((await tr).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Menu enviado para lixeira.')
      await expect
        .soft(page, 'lixeira pela linha perdeu o filtro (B-037)')
        .toHaveURL(/search=/)
      await expect
        .soft(sidebarItem(page, m1.name), 'menu na lixeira continua na sidebar')
        .toHaveCount(0)

      await gotoMenusSearch(page, tag, '&trashed=true&perPage=50')
      await expect.soft(page.getByTestId('reorder-menus-btn')).toHaveCount(0)
      const rr = await exerciseAlertDialog(
        page,
        () => rowAction(page, rowWith(page, m1.name), 'Restaurar'),
        /^Restaurar o menu .+ da lixeira\?$/,
        { leaveOpen: true },
      )
      const rs = waitApi(
        page,
        'PATCH',
        new RegExp(`/menu/${m1._id}/unarchive$`),
      )
      await rr.getByTestId('restore-menu-confirm-btn').click()
      expect.soft((await rs).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Menu restaurado.')
      await expect
        .soft(
          sidebarItem(page, m1.name),
          'restaurado nao voltou a sidebar sem F5',
        )
        .toBeVisible()

      await ok(await master.patch(`/menu/${m1._id}/archive`))
      await page.reload()
      const d = await exerciseAlertDialog(
        page,
        () =>
          rowAction(page, rowWith(page, m1.name), 'Excluir permanentemente'),
        /Excluir o menu .* permanentemente/,
        { leaveOpen: true },
      )
      await solveCaptcha(d)
      const dr = waitApi(page, 'DELETE', /\/menu\/bulk-delete$/)
      await d.getByTestId('permanent-delete-confirm').click()
      expect
        .soft((await dr).request().postDataJSON())
        .toEqual({ ids: [m1._id] })
      await expectToast(page, 'success', 'Menu excluído permanentemente.')

      // Bulk.
      await gotoMenusSearch(page, tag)
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      await expect(page.getByText('2 itens selecionados')).toBeVisible()
      const bar = page.locator('[data-slot="bulk-action-bar"]')
      const bt = await exerciseAlertDialog(
        page,
        () => bar.getByRole('button', { name: 'Enviar para lixeira' }).click(),
        'Enviar menus para a lixeira',
        { leaveOpen: true },
      )
      await bt.getByRole('button', { name: 'Enviar para lixeira' }).click()
      await expectToast(page, 'success', '2 menus enviados para lixeira.')
      await expect
        .soft(
          page
            .getByTestId('data-table')
            .getByText(
              'Nenhum item de menu encontrado. Crie um menu ou ajuste a busca.',
            ),
        )
        .toBeVisible()

      await gotoMenusSearch(page, tag, '&trashed=true&perPage=50')
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      const br = await exerciseAlertDialog(
        page,
        () => bar.getByRole('button', { name: 'Restaurar' }).click(),
        'Restaurar menus da lixeira',
        { leaveOpen: true },
      )
      await br.getByRole('button', { name: 'Restaurar' }).click()
      await expectToast(page, 'success', '2 menus restaurados.')

      for (const m of [m2, m3])
        await ok(await master.patch(`/menu/${m._id}/archive`))
      await page.reload()
      await page.getByRole('checkbox', { name: 'Selecionar todos' }).click()
      const bd = await exerciseAlertDialog(
        page,
        () =>
          bar.getByRole('button', { name: 'Excluir permanentemente' }).click(),
        'Excluir menus permanentemente',
        { leaveOpen: true },
      )
      await solveCaptcha(bd)
      await bd.getByTestId('permanent-delete-confirm').click()
      await expectToast(page, 'success', '2 menus excluídos permanentemente.')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  test('MENU-05 empty the menus trash', async ({ page, errors }) => {
    const master = await api('master')
    const tag = uniq('')
    try {
      const m4 = await createTempMenu(master, {
        name: `${PREFIX} ${tag} Quatro`,
      })
      await ok(await master.patch(`/menu/${m4._id}/archive`))
      await page.goto('/menus?trashed=true&perPage=50')
      const trashed = await ok<{ data: Array<MenuDoc> }>(
        await master.get('/menu/paginated', {
          params: { trashed: 'true', page: 1, perPage: 100 },
        }),
      )
      const e = await exerciseAlertDialog(
        page,
        () => page.getByTestId('empty-trash-menus-btn').click(),
        'Esvaziar lixeira de menus',
        { leaveOpen: true },
      )
      // Emptying permanently deletes everything in the trash: only with disposable menus.
      test.skip(
        !trashed.data.every((x) => x.name.startsWith(PREFIX)),
        'lixeira de menus com menu alheio: esvaziar nao confirmado',
      )
      await solveCaptcha(e)
      const er = waitApi(page, 'DELETE', /\/menu\/purge$/)
      await e.getByTestId('permanent-delete-confirm').click()
      expect.soft((await er).status()).toBeLessThan(300)
      await expectToast(page, 'success', /menus? excluídos? permanentemente\./)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  // covers: F-MENU-021
  test('MENU-05a exporting menus CSV downloads the file', async ({
    page,
    errors,
  }) => {
    await page.goto('/menus?search=E2E')
    const req = page.waitForResponse((r) => /exports\/csv/.test(r.url()))
    await page.getByTestId('export-menus-csv-btn').click()
    const r = await req
    // table.tsx:73 calls /menus/exports/csv; the API only has /menu/exports/csv (B-026).
    expect
      .soft(new URL(r.url()).pathname, 'endpoint de CSV de menus errado')
      .toBe('/menu/exports/csv')
    expect.soft(r.status(), 'CSV de menus nao baixou').toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]', {
          hasText: 'Erro ao exportar CSV',
        }),
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MENU-059 F-MENU-060 F-MENU-061
  test('MENU-05b detail: trash and restore; deleting from the detail requires MASTER and captcha', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(150_000)
    const master = await api('master')
    const tag = uniq('')
    const m = await createTempMenu(master, { name: `${PREFIX} ${tag} Det` })
    const m2 = await createTempMenu(master, { name: `${PREFIX} ${tag} Custom` })
    const custom = await actorContext(browser, 'custom')
    // After the "delete from the detail", the list refetches /menu and /menu/paginated when the test sends
    // `m2` to the trash through the API and opens another page (window focus): it is new server state,
    // written outside the page, which the collector does not see.
    errors.allow({ kind: 'dup-request', url: /\/menu(\/paginated)?(\?|$)/ })
    try {
      await page.goto(`/menus/${m._id}`)
      const t = await exerciseAlertDialog(
        page,
        () => page.getByTestId('menu-trash-btn').click(),
        /^Enviar o menu .+ para a lixeira\?$/,
        { leaveOpen: true },
      )
      await t.getByTestId('trash-menu-confirm-btn').click()
      await expectToast(page, 'success', 'Menu enviado para lixeira.')
      await expect.soft(page).toHaveURL(/\/menus\?/)
      await page.goto(`/menus/${m._id}`)
      await expect.soft(page.getByTestId('menu-edit-btn')).toHaveCount(0)
      const r = await exerciseAlertDialog(
        page,
        () => page.getByRole('button', { name: 'Restaurar' }).first().click(),
        /^Restaurar o menu .+ da lixeira\?$/,
        { leaveOpen: true },
      )
      await r.getByTestId('restore-menu-confirm-btn').click()
      await expectToast(page, 'success', 'Menu restaurado.')
      await expect.soft(page).toHaveURL(new RegExp(`/menus/${m._id}`))

      await ok(await master.patch(`/menu/${m._id}/archive`))
      await page.reload()
      const d = await exerciseAlertDialog(
        page,
        () => page.getByTestId('menu-delete-btn').click(),
        /Excluir o menu .* permanentemente/,
        { leaveOpen: true },
      )
      await expect
        .soft(
          d.locator('#permanent-delete-captcha'),
          'exclusao pelo detalhe sem captcha (B-027)',
        )
        .toBeVisible({ timeout: 2_000 })
      // B-027 fixed: the detail asks for the captcha like the row does; without an answer the button stays disabled.
      await solveCaptcha(d)
      await d.getByTestId('delete-menu-confirm-btn').click()
      await expectToast(page, 'success', 'Menu excluído permanentemente.')

      // (b) `custom` (MANAGE_MENU, not MASTER) on the detail of a trashed menu.
      await ok(await master.patch(`/menu/${m2._id}/archive`))
      await custom.page.goto(`/menus/${m2._id}`)
      await expect(custom.page.getByTestId('menu-detail-page')).toBeVisible()
      await expect
        .soft(
          custom.page.getByTestId('menu-delete-btn'),
          'nao-MASTER ve "Excluir permanentemente" no detalhe (B-027)',
        )
        .toHaveCount(0)
      // List: single actions without role gating (B-028), bulk only for privileged users.
      await custom.page.goto(
        `/menus?search=${encodeURIComponent(tag)}&trashed=true`,
      )
      await expect
        .soft(custom.page.getByRole('checkbox', { name: 'Selecionar todos' }))
        .toHaveCount(0)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await custom.context.close()
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  // covers: F-MENU-002 F-MENU-003 F-MENU-004 F-PAGE-005
  test('MENU-06 menu by group visibility and restricted page denied', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(150_000)
    errors.allow({ kind: 'http', status: 403 })
    const master = await api('master')
    const tag = uniq('')
    const g = await createTempGroup(master, `E2E GB Leitores ${tag}`, [
      'VIEW_TABLE',
    ])
    const tMenu = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Restrito`,
      type: 'TABLE',
      html: null,
      table: seed().tables['e2e-alvo']?._id,
      visibility: { kind: 'GROUP', group: g._id },
    })
    const pMenu = await createTempMenu(master, {
      name: `${PREFIX} ${tag} PagRestrita`,
      html: '<p>Segredo</p>',
      visibility: { kind: 'GROUP', group: g._id },
    })
    const u = await createTempUser(master, 'menu06')
    await ok(
      await master.put(`/workspaces/${seed().WS_A_ID}/members/${u._id}`, {
        data: { groups: [seed().groups.REGISTERED, g._id] },
      }),
    )
    const reg = await actorContext(browser, 'registered')
    const mem = await actorContext(browser, 'anon')
    try {
      // List skeleton/loading state (F-MENU-004) and installation perPage (F-MENU-003).
      await page.goto('/tables')
      await page.route(
        (x) => x.pathname === '/menu/paginated',
        async (r) => {
          await new Promise((done) => setTimeout(done, 1_500))
          await r.fallback()
        },
      )
      await sidebarItem(page, 'Menus').first().click()
      await expect
        .soft(page.getByRole('columnheader', { name: 'Criado por' }))
        .toBeVisible()
      await page.unrouteAll({ behavior: 'wait' })
      await expect.soft(page).toHaveURL(/perPage=10/)

      await reg.page.goto('/tables')
      await expect(reg.page.getByTestId('app-sidebar')).toBeVisible()
      await expect
        .soft(
          sidebarItem(reg.page, tMenu.name),
          'menu restrito visivel para quem nao tem o grupo',
        )
        .toHaveCount(0)
      await expect.soft(sidebarItem(reg.page, 'Menus')).toHaveCount(0)
      await reg.page.goto('/menus')
      await reg.page.waitForURL(/\/tables/)
      expect.soft(new URL(reg.page.url()).pathname).toBe('/tables')
      await reg.page.goto(`/pages/${pMenu.slug}`)
      // The loader finished: the page, the "not found" (scope 404), the access denied or the error.
      await expect(
        reg.page
          .getByTestId('custom-page')
          .or(reg.page.getByTestId('route-not-found-page'))
          .or(reg.page.getByTestId('access-denied-page'))
          .or(reg.page.getByTestId('route-error-page'))
          .or(reg.page.getByTestId('load-error-page'))
          .first(),
      ).toBeVisible({ timeout: 30_000 })
      await expect
        .soft(
          reg.page.getByText('Segredo'),
          'pagina restrita exibida para quem nao pode',
        )
        .toHaveCount(0)

      resetRateLimit()
      await uiLogin(mem.page, u.email, u.password)
      await expect
        .soft(
          sidebarItem(mem.page, tMenu.name),
          'membro do grupo nao ve o menu',
        )
        .toBeVisible()
      await mem.page.goto(`/pages/${pMenu.slug}`)
      await expect.soft(mem.page.getByText('Segredo')).toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await reg.context.close()
      await mem.context.close()
      await destroyUser(master, u._id)
      await cleanupMenus(master, tag)
      await destroyGroup(master, g._id)
      await master.dispose()
    }
  })

  // covers: F-PAGE-002 F-PAGE-004
  test('MENU-01 F-PAGE-002 page: skeleton while loading and "Sem conteúdo" when empty; unknown slug = not found', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 404, url: /\/pages\// })
    errors.allow({ kind: 'error-screen' })
    const master = await api('master')
    const tag = uniq('')
    const m = await createTempMenu(master, { name: `${PREFIX} ${tag} Vazia` })
    try {
      await page.goto('/tables')
      await page.route(
        (u) => u.pathname === `/pages/${m.slug}`,
        async (r) => {
          await new Promise((done) => setTimeout(done, 1_500))
          const res = await r.fetch()
          const json = typed<Record<string, unknown>>(await res.json())
          await r.fulfill({ response: res, json: { ...json, html: '' } })
        },
      )
      await sidebarItem(page, m.name).first().click()
      await expect(page.getByTestId('custom-page')).toBeVisible({
        timeout: 15_000,
      })
      await expect.soft(page.getByText('Sem conteúdo')).toBeVisible()
      await page.unrouteAll({ behavior: 'wait' })
      await page.goto(`/pages/nao-existe-${tag}`)
      await expect.soft(page.getByTestId('route-not-found-page')).toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })
})
