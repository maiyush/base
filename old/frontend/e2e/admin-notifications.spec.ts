import type { APIRequestContext } from '@playwright/test'

import { ANON } from './support/actors'
import {
  api,
  badge,
  bell,
  createTempUser,
  destroyUser,
  notifyUser,
} from './support/admin'
import type { TempUser } from './support/admin'
import { ok } from './support/api'
import { uiLogin } from './support/auth'
import {
  allowShellDups,
  expectToast,
  force500,
  waitApi,
} from './support/base-ui'
import { APP_URL, resetRateLimit, uniq } from './support/env'
import { makeKanbanBoard, trashTable } from './support/tables'
import { expect, test } from './support/test'

let master: APIRequestContext
let board: { slug: string; titleSlug: string; userSlug: string }
let user: TempUser

test.beforeAll(async () => {
  master = await api('master')
  board = await makeKanbanBoard(master, `E2E NB Quadro ${uniq('')}`)
})

/**
 * Script section 2.9 (NOTIF-01, NOTIF-02) and map 4.6 (F-NOTIF-*).
 * Notifications go to a DISPOSABLE user: the MASTER assigns them to cards of its own kanban
 * board (ROW_MEMBER_ASSIGNED event), the same notice a mention produces. Mark/remove/
 * "mark all" never touch the shared actors' notifications.
 */
test.use({ storageState: ANON })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
  // The disposable user is assigned to the card but is not a member of the MASTER's board: opening the
  // card (from the notification or the toast) answers 403 on GET /tables/<board>. The spec only
  // checks the navigation; the board permission belongs to the fixture, not the notification.
  // The board screen now also lists its rows (403) and shows "Acesso negado".
  errors.allow({
    kind: 'http',
    status: 403,
    url: new RegExp(`/tables/${board.slug}($|/rows/paginated)`),
  })
  // A table the user cannot read answers 404 TABLE_NOT_FOUND (hidden tables look nonexistent,
  // docs/SECURITY.md TM-159), not 403.
  errors.allow({
    kind: 'http',
    status: 404,
    url: new RegExp(`/tables/${board.slug}($|/rows/paginated)`),
  })
  errors.allow({ kind: 'console', text: /status of 403 \(Forbidden\)/ })
  errors.allow({ kind: 'console', text: /status of 404 \(Not Found\)/ })
  errors.allow({ kind: 'error-screen', text: /Acesso negado/ })
  user = await createTempUser(master, 'notif')
  resetRateLimit()
  await uiLogin(page, user.email, user.password)
})

test.afterEach(async () => {
  await destroyUser(master, user._id)
})

test.afterAll(async () => {
  await trashTable(master, board.slug)
  await master.dispose()
})

test.describe('Notifications (NOTIF-*)', () => {
  // covers: F-NOTIF-001 F-NOTIF-002 F-NOTIF-003 F-NOTIF-004 F-NOTIF-005 F-NOTIF-007 F-NOTIF-008 F-NOTIF-009 F-NOTIF-010 F-NOTIF-011 F-NOTIF-012
  test('NOTIF-01 page and bell: empty, badge, mark, remove, tabs and pagination', async ({
    page,
    errors,
    a11y,
  }) => {
    test.setTimeout(240_000)
    // Empty (bell and page) before any notification exists.
    await expect(bell(page)).toBeVisible()
    await expect.soft(badge(page)).toHaveCount(0)
    await bell(page).click()
    await expect
      .soft(page.getByText('Nenhuma notificação por aqui.'))
      .toBeVisible()
    await page.keyboard.press('Escape')
    await page.goto('/notifications')
    await expect(page.getByTestId('notifications-page')).toBeVisible()
    // Page and bell with the same empty text (T3.4 of the UI plan).
    await expect
      .soft(page.getByText('Nenhuma notificação por aqui.'))
      .toBeVisible()
    await expect.soft(page).toHaveTitle(/Notificações/)

    // 22 notifications (perPage 20 -> 2 pages). Seeded with the page outside the app: each one arrives
    // through the socket and refetches the list (new server state), but the write goes out through the API
    // context, which the collector does not see, and the 22 back-to-back refetches counted as double GETs.
    await page.goto('about:blank')
    const titles: Array<string> = []
    for (let i = 1; i <= 22; i++) {
      const t = `Card${String(i).padStart(2, '0')}${uniq('')}`
      titles.push(t)
      await notifyUser(master, board, user._id, t)
    }
    await page.goto('/tables')
    await expect.soft(badge(page)).toHaveText('22', { timeout: 15_000 })

    // Bell: 3 items, "Marcar como lida" by clicking the item, "Ver todas".
    await bell(page).click()
    const pop = page.locator('[data-slot="popover-content"]')
    await expect
      .soft(pop.getByText('Notificações', { exact: true }))
      .toBeVisible()
    await expect.soft(pop.getByRole('listitem')).toHaveCount(3)
    await expect
      .soft(pop.getByText('Não lida', { exact: true }).first())
      .toBeVisible()
    await pop
      .getByRole('link', { name: 'Ver todas' })
      .or(pop.getByRole('button', { name: 'Ver todas' }))
      .first()
      .click()
    await expect(page).toHaveURL(/\/notifications$/)
    await a11y('notifications')

    const list = page.getByTestId('notifications-page').getByRole('listitem')
    await expect(list).toHaveCount(20)
    await expect.soft(page.getByText('Página 1 de 2')).toBeVisible()
    await expect
      .soft(page.getByRole('button', { name: 'Anterior' }))
      .toBeDisabled()
    await page.getByRole('button', { name: 'Próxima' }).click()
    await expect.soft(page.getByText('Página 2 de 2')).toBeVisible()
    await expect.soft(list).toHaveCount(2)
    await expect
      .soft(page.getByRole('button', { name: 'Próxima' }))
      .toBeDisabled()
    await page.getByRole('button', { name: 'Anterior' }).click()
    const first = list.first()
    await expect
      .soft(first.getByText('No quadro', { exact: false }))
      .toBeVisible()

    // Mark as read: badge decrements without F5.
    const mark = waitApi(page, 'PATCH', /\/notifications\/[^/]+\/read$/)
    await first.getByTitle('Marcar como lida').click()
    expect.soft((await mark).status()).toBeLessThan(300)
    await expect.soft(badge(page)).toHaveText('21')
    await expect.soft(first.getByLabel('Lida', { exact: true })).toBeVisible()

    // Remove (no confirmation).
    const del = waitApi(page, 'DELETE', /\/notifications\/[^/]+$/)
    await first.getByTitle('Remover').click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect.soft(page.getByText('Página 1 de 2')).toBeVisible()

    // "Não lidas" tab.
    const unread = page.waitForRequest(
      (r) =>
        r.url().includes('/notifications/paginated') &&
        r.url().includes('unreadOnly=true'),
    )
    await page.getByRole('tab', { name: 'Não lidas' }).click()
    await unread
    await expect.soft(list.getByLabel('Lida', { exact: true })).toHaveCount(0)

    // Opening a notification: marks it read and navigates to the card.
    await page.getByRole('tab', { name: 'Todas' }).click()
    const target = list.filter({ has: page.getByLabel('Não lida') }).first()
    const read2 = waitApi(page, 'PATCH', /\/notifications\/[^/]+\/read$/)
    // A notification with a destination renders as a link (the buttons are its actions).
    await target.getByRole('link').first().click()
    expect.soft((await read2).status()).toBeLessThan(300)
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/tables/${board.slug}\\?rowId=`))

    // Mark all as read.
    await page.goto('/notifications')
    const all = waitApi(page, 'PATCH', /\/notifications\/read-all$/)
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click()
    expect.soft((await all).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Notificações marcadas')
    await expect
      .soft(page.getByText(/\d+ notificações foram marcadas como lidas\./))
      .toBeVisible()
    await expect.soft(badge(page)).toHaveCount(0)
    await page.getByRole('tab', { name: 'Não lidas' }).click()
    await expect
      .soft(page.getByText('Nenhuma notificação por aqui.'))
      .toBeVisible()
    // The tab lives in the URL (?tab=unread): F5 keeps "Não lidas".
    await page.reload()
    await expect
      .soft(page.getByRole('tab', { name: 'Não lidas' }))
      .toHaveAttribute('aria-selected', 'true')

    // "Marcar todas" do sino.
    await notifyUser(master, board, user._id, `Extra${uniq('')}`)
    await page.goto('/tables')
    await expect.soft(badge(page)).toHaveText('1', { timeout: 15_000 })
    await bell(page).click()
    const ra = waitApi(page, 'PATCH', /\/notifications\/read-all$/)
    await page
      .locator('[data-slot="popover-content"]')
      .getByRole('button', { name: 'Marcar todas' })
      .click()
    await ra
    await expect.soft(badge(page)).toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-NOTIF-006
  test('NOTIF-01a failure to mark/remove/list gives the user feedback', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'http', status: 500, url: /\/notifications/ })
    // The feedback this test requires: error toast for each forced action and the "Houve um problema" screen.
    errors.allow({ kind: 'toast-error', text: /Erro forçado pelo teste/ })
    // The collector reads the error screen title ("Houve um problema"), not the description.
    errors.allow({
      kind: 'error-screen',
      text: /Houve um problema/,
      url: /\/notifications/,
    })
    await notifyUser(master, board, user._id, `Falha${uniq('')}`)
    await page.goto('/notifications')
    const item = page
      .getByTestId('notifications-page')
      .getByRole('listitem')
      .first()
    await expect(item).toBeVisible()
    await force500(page, /\/notifications\/[^/]+\/read$/, 'PATCH')
    await item.getByTitle('Marcar como lida').click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]').first(),
        'falha ao marcar como lida silenciosa (view.tsx sem onError)',
      )
      .toBeVisible({ timeout: 8_000 })
    await force500(page, /\/notifications\/[^/]+$/, 'DELETE')
    await item.getByTitle('Remover').click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]').first(),
        'falha ao remover silenciosa',
      )
      .toBeVisible({ timeout: 8_000 })
    await force500(page, /\/notifications\/read-all$/, 'PATCH')
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click()
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]').first(),
        'falha ao marcar todas silenciosa',
      )
      .toBeVisible({ timeout: 8_000 })
    // List with error: the screen must say something (F-NOTIF-006).
    // `_private` is `ssr: 'data-only'` (routes/_private/layout.tsx): a reload runs the loader on the
    // server, out of reach of page.route. A client navigation (tab) runs it in the browser.
    await force500(page, /\/notifications\/paginated$/, 'GET')
    await page.getByRole('tab', { name: 'Não lidas' }).click()
    await expect
      .soft(
        page.getByText(/erro|não foi possível|tentar/i).first(),
        'lista com erro fica muda',
      )
      .toBeVisible({ timeout: 15_000 })
    await page.unrouteAll({ behavior: 'wait' })
    expect
      .soft(errors.unexpected().filter((e) => e.kind !== 'console'))
      .toEqual([])
  })

  // covers: F-NOTIF-013 F-PROF-022
  test('NOTIF-02 real time: badge and toast without F5; no toast on /notifications and with visual notifications off', async ({
    page,
    errors,
  }) => {
    test.setTimeout(150_000)
    await page.goto('/tables')
    await expect(bell(page)).toBeVisible()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1_500)
    const t1 = `Tempo${uniq('')}`
    await notifyUser(master, board, user._id, t1)
    const toastT1 = page.locator('[data-sonner-toast]', { hasText: t1 })
    await expect
      .soft(toastT1, 'notificacao em tempo real sem toast')
      .toBeVisible({ timeout: 15_000 })
    await expect.soft(badge(page)).toHaveText('1', { timeout: 15_000 })
    // The toast action leads to the card: the board notification carries the action (use-notifications-socket).
    await toastT1.getByRole('button', { name: 'Abrir card' }).click()
    await expect
      .soft(page)
      .toHaveURL(new RegExp(`/tables/${board.slug}\\?rowId=`))

    // On /notifications: the list reloads by itself and there is no toast.
    await page.goto('/notifications')
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1_500)
    const t2 = `NaPagina${uniq('')}`
    await notifyUser(master, board, user._id, t2)
    await expect
      .soft(
        page.getByTestId('notifications-page').getByText(new RegExp(t2)),
        'lista nao recarregou com o evento',
      )
      .toBeVisible({ timeout: 15_000 })
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: t2 }),
        'toast em /notifications',
      )
      .toHaveCount(0)

    // Visual notifications off (PROF-01): no toast, the bell keeps counting.
    const put = await page.request.put(
      `${process.env.E2E_API_URL ?? 'http://localhost:3000'}/profile`,
      {
        data: {
          name: user.name,
          email: user.email,
          allowPasswordChange: false,
          notificationsEnabled: false,
        },
        headers: {
          Origin: APP_URL,
        },
      },
    )
    expect(put.ok(), await put.text()).toBeTruthy()
    await page.goto('/tables')
    const before = Number(
      (await badge(page)
        .innerText()
        .catch(() => '0')) || 0,
    )
    // The wait comes AFTER the badge: the badge only shows with the page hydrated, and the socket joins
    // the room right after. Notifying before that lost the event (nothing refetches the count).
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1_500)
    const t3 = `Mudo${uniq('')}`
    await notifyUser(master, board, user._id, t3)
    await expect
      .soft(badge(page))
      .toHaveText(String(before + 1), { timeout: 15_000 })
    // The badge and the toast come from the same socket event: the badge is the anchor.
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: t3 }),
        'toast com notificacoes visuais desligadas',
      )
      .toHaveCount(0)
    const pr = await ok<{ notificationsEnabled?: boolean }>(
      await page.request.get(
        `${process.env.E2E_API_URL ?? 'http://localhost:3000'}/profile`,
      ),
    )
    expect.soft(pr.notificationsEnabled).toBe(false)
    expect.soft(errors.unexpected()).toEqual([])
  })
})
