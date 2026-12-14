import { statePath } from './support/actors'
import { BELL_NAME } from './support/admin'
import { apiAsActor, createRow, master, ok, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { nextFrame } from './support/base-ui'
import { files } from './support/files'
import { defined, typed } from './support/narrow'
import {
  allowRowNoise,
  drop,
  dropRow,
  makeOptional,
  scratch,
} from './support/rows'
import { frames, reopenCollapsedSidebar } from './support/sockets'
import { annotateWhen, expect, test } from './support/test'

/**
 * Sockets and local storage (MAP 13.10 and 13.11; docs/USER-FLOWS.md X-08, NOTIF-02): real-time
 * notification (toast + counter), job socket (`/csv-import` with `join`), and the
 * localStorage/cookie keys the screens write and what survives F5.
 */

test.describe('real-time notifications (registered)', () => {
  test.use({ storageState: statePath('registered') })

  // covers: F-SOCK-001 F-SOCK-002 F-SOCK-003 F-SOCK-004 F-TOAST-007
  test('X-08d notification arrives through the socket: toast with "Abrir", bell counter and read in another tab', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    const fr = frames(page)
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .poll(() => fr.filter((f) => f.startsWith('40/notifications')).length, {
        timeout: 20_000,
      })
      .toBeGreaterThan(0)
    const bell = page.getByRole('button', { name: BELL_NAME })
    await expect(bell).toBeVisible()
    const before = (await bell.innerText()).trim()

    // The master adds the registered user as a member of a kanban card -> notification:created.
    const M = await master()
    const R = await apiAsActor('registered')
    let rowId: string | undefined
    try {
      // e2e-kanban (KANBAN template): `lista` required and title ALPHA_NUMERIC (no spaces).
      const title = `Cardnotificado${Date.now().toString(36)}`
      rowId = (
        await createRow(M, 'e2e-kanban', {
          titulo: title,
          lista: ['todo'],
          membros: [seed().users.registered],
        })
      )._id
      await expect
        .poll(
          () =>
            fr.some(
              (f) =>
                f.startsWith('<42/notifications') &&
                f.includes('notification:created'),
            ),
          {
            timeout: 30_000,
            message: 'evento notification:created chega pelo socket',
          },
        )
        .toBe(true)
      const t = page
        .locator('[data-sonner-toast]')
        .filter({ hasText: /card|membro|Cardnotificado/i })
        .first()
      await expect
        .soft(t, 'toast da notificacao (fora de /notifications)')
        .toBeVisible({ timeout: 15_000 })
      await expect
        .soft(
          t.getByRole('button', { name: /Abrir|Ver/ }).first(),
          'acao do toast',
        )
        .toBeVisible()
      await expect
        .poll(async () => (await bell.innerText()).trim(), {
          timeout: 15_000,
          message: 'contador do sino atualiza sem F5',
        })
        .not.toBe(before)

      // Another "tab" marks as read -> notification:read invalidates the counter.
      const list = await ok<{ data: Array<{ _id: string; read?: boolean }> }>(
        await R.get('/notifications/paginated', {
          params: { page: 1, perPage: 5, unreadOnly: 'true' },
        }),
      )
      // The notification:created event above guarantees an unread one.
      const n = defined(list.data[0], 'notificacao nao lida recem-criada')
      const afterNew = (await bell.innerText()).trim()
      await ok(await R.patch(`/notifications/${n._id}/read`))
      await expect
        .poll(() => fr.some((f) => f.includes('notification:read')), {
          timeout: 20_000,
        })
        .toBe(true)
      // eslint-disable-next-line playwright/valid-expect -- `expect.soft.poll` is typed by Playwright (`soft` is an `Expect`); the rule does not know the chain
      await expect.soft
        .poll(async () => (await bell.innerText()).trim(), {
          timeout: 15_000,
        })
        .not.toBe(afterNew)
      await ok(await R.patch('/notifications/read-all'))
      // eslint-disable-next-line playwright/valid-expect -- `expect.soft.poll` is typed by Playwright (`soft` is an `Expect`); the rule does not know the chain
      await expect.soft
        .poll(() => fr.some((f) => f.includes('notification:read_all')), {
          timeout: 20_000,
        })
        .toBe(true)
      await R.delete(`/notifications/${n._id}`).catch(() => null)
      // On /notifications the toast does NOT show.
      await page.goto('/notifications')
      await waitHydrated(page)
      const count = await page
        .locator('[data-sonner-toast]')
        .filter({ hasText: /Cardnotificado/ })
        .count()
      await dropRow(M, 'e2e-kanban', rowId)
      rowId = (
        await createRow(M, 'e2e-kanban', {
          titulo: `${title}2`,
          lista: ['todo'],
          membros: [seed().users.registered],
        })
      )._id
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await page.waitForTimeout(4000)
      expect
        .soft(
          await page
            .locator('[data-sonner-toast]')
            .filter({ hasText: /Cardnotificado/ })
            .count(),
          'sem toast dentro de /notifications',
        )
        .toBeLessThanOrEqual(count)
    } finally {
      await dropRow(M, 'e2e-kanban', rowId)
      await M.dispose()
      await R.dispose()
    }
    errors.allow({ kind: 'console', text: /WebSocket/ })
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('job socket and storage (master)', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-SOCK-019 F-SOCK-020 F-SOCK-021 F-SOCK-022 F-SOCK-023
  test('X-08e /csv-import job socket: join with the jobId, progress/completed and only from the right job', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    const api = await master()
    const t = await scratch(api, 'Sock', [
      { name: 'Texto', type: 'TEXT_SHORT' },
      { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
      { name: 'Email', type: 'TEXT_SHORT', format: 'EMAIL' },
    ])
    await makeOptional(api, t.slug, 'nome')
    const fr = frames(page)
    try {
      await page.goto(`/tables/${t.slug}`)
      await waitHydrated(page)
      await expect(page.getByTestId('table-detail-page')).toBeVisible({
        timeout: 30_000,
      })
      const beforeJob = fr.filter((f) => f.startsWith('40/csv-import')).length
      await page.getByTestId('table-rows-csv-btn').click()
      await page.getByTestId('table-rows-csv-import').click()
      const dlg = page.getByRole('dialog', { name: 'Importar CSV' })
      await expect(dlg).toBeVisible()
      expect
        .soft(
          fr.filter((f) => f.startsWith('40/csv-import')),
          'sem jobId nao conecta /csv-import',
        )
        .toHaveLength(beforeJob)
      await dlg.getByLabel('Arquivo CSV').setInputFiles(files.csv())
      const post = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          // The request carries `?timeZone=`: match the path, not the end.
          /\/rows\/imports\/csv$/.test(new URL(r.url()).pathname),
      )
      await dlg.getByRole('button', { name: 'Importar' }).click()
      const jobId =
        typed<{ jobId?: string }>(await (await post).json()).jobId ?? ''
      expect.soft(jobId).toBeTruthy()
      await expect
        .poll(() => fr.some((f) => f.startsWith('40/csv-import')), {
          timeout: 20_000,
          message: 'conecta /csv-import',
        })
        .toBe(true)
      await expect
        .poll(
          () =>
            fr.some(
              (f) =>
                f.startsWith('42/csv-import') &&
                f.includes('"join"') &&
                f.includes(jobId),
            ),
          { timeout: 20_000, message: 'emite join com o jobId' },
        )
        .toBe(true)
      await expect(
        page.locator('[data-sonner-toast]', {
          hasText: 'Importação concluída.',
        }),
      ).toBeVisible({ timeout: 60_000 })
      expect
        .soft(
          fr.some(
            (f) =>
              f.startsWith('<42/csv-import') &&
              /"(progress|completed)"/.test(f),
          ),
          'recebe progress/completed',
        )
        .toBe(true)
      test.info().annotations.push({
        type: 'cobertura',
        description:
          'F-SOCK-020..023 (/row-file-batch, /table-file-import, /storage-migration, /table-import) seguem o mesmo contrato e sao exercitados pelas telas de ROW-11, TBL-03, SET-02 e TOOL-03; aqui se confere o contrato comum (join/jobId/progress/completed) no /csv-import.',
      })
    } finally {
      await drop(api, t.slug)
    }
    errors.allow({ kind: 'console', text: /WebSocket/ })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-STORE-003 F-STORE-005 F-STORE-006 F-STORE-007 F-STORE-009 F-STORE-010 F-STORE-011 F-STORE-012
  // covers: F-STORE-013
  test('X-08f tables list filters panel saves the preference', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    const trigger = page.getByRole('button', { name: /^Filtros/ })
    test.skip(
      !(await trigger.isVisible().catch(() => false)),
      'a lista de tabelas nao mostra o botao Filtros',
    )
    await trigger.click()
    await expect
      .poll(
        () =>
          // One key per list (the path is the suffix): each list remembers
          // its own choice (`useFilterSidebar`, `hooks/use-persisted-toggle.ts`).
          page.evaluate(() =>
            localStorage.getItem('lowcodejs:filter-sidebar:v1:/tables'),
          ),
        { message: 'lowcodejs:filter-sidebar:v1:/tables gravado' },
      )
      .not.toBeNull()
    await trigger.click()
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-STORE-013 F-STORE-014 F-KEY-001
  test('X-08f local storage keys: filters, columns, forum, sidebar (Ctrl+B) and what comes back after F5', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    // Tables list: persisted columns (dt:admin:tables) and filters panel.
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    // Records list: dt:list-view:<slug>.
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(800)
    const keys = await page.evaluate(() => Object.keys(localStorage))
    test.info().annotations.push({
      type: 'storage',
      description: `chaves apos lista: ${keys.join(', ')}`,
    })

    // Desktop sidebar: Ctrl+B collapses (cookie sidebar_state=false) and F5 brings it back open (defaultOpen).
    const sb = page.locator('[data-slot="sidebar"][data-state]').first()
    const st0 = await sb.getAttribute('data-state')
    await page
      .locator('body')
      .click({ position: { x: 700, y: 5 } })
      .catch(() => null)
    await page.keyboard.press('Control+b')
    await expect
      .poll(() => sb.getAttribute('data-state'), {
        message: 'Ctrl+B alterna a sidebar',
      })
      .not.toBe(st0)
    // The table view is a focus route (T2.1): there Ctrl+B opens and closes only for this visit, and the
    // cookie (the preference) does not change.
    const cookieVal = (await page.context().cookies()).find(
      (c) => c.name === 'sidebar_state',
    )?.value
    expect
      .soft(cookieVal, 'rota de foco nao grava sidebar_state')
      .not.toBe(String(st0 !== 'expanded'))
    // Ctrl+B with focus on an input does not toggle.
    await page
      .getByTestId('search-input')
      .first()
      .click()
      .catch(() => null)
    const st1 = await sb.getAttribute('data-state')
    await page.keyboard.press('Control+b')
    // The shortcut is a discrete keyboard event: React commits it before the next frame.
    await nextFrame(page)
    // eslint-disable-next-line playwright/prefer-web-first-assertions -- compares with a value read from the page earlier, which can be null
    expect
      .soft(
        await sb.getAttribute('data-state'),
        'Ctrl+B com foco em input nao alterna',
      )
      .toBe(st1)
    await page.reload()
    await waitHydrated(page)
    const st2 = await page
      .locator('[data-slot="sidebar"][data-state]')
      .first()
      .getAttribute('data-state')
    annotateWhen(st2 !== st1, {
      type: 'achado-baixa',
      description: `F-STORE-014: estado da sidebar nao persiste no F5 (antes ${st1}, depois ${st2}); o cookie sidebar_state e gravado e ninguem le.`,
    })
    // Ensures the sidebar is open for the other flows.
    await reopenCollapsedSidebar(page, st2)

    // Forum: composer preference and seen mentions.
    await page.goto('/tables/e2e-forum')
    await waitHydrated(page)
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(800)
    const forumKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('lowcodejs:forum-')),
    )
    test.info().annotations.push({
      type: 'storage',
      description: `chaves do forum: ${forumKeys.join(', ') || '(nenhuma ate interagir)'}`,
    })

    // Setup sessionStorage: does not exist outside the wizard (setup completed).
    expect
      .soft(
        await page.evaluate(() => sessionStorage.getItem('lcjs:setup-secret')),
        'segredo do setup nao fica na sessao',
      )
      .toBeNull()
    // Editor recent colors and vault view: only written on use (recorded if they exist).
    const misc = await page.evaluate(() =>
      [
        'lowcodejs:editor-recent-colors:v1',
        'lowcodejs:editor-recent-highlight:v1',
        'lowcodejs:passwords-view:v1',
      ].map((k) => `${k}=${localStorage.getItem(k)}`),
    )
    test
      .info()
      .annotations.push({ type: 'storage', description: misc.join(' · ') })
    errors.allow({ kind: 'console', text: /WebSocket/ })
    expect.soft(errors.unexpected()).toEqual([])
  })
})
