import { statePath } from './support/actors'
import { createRow, getTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  force500,
  nextFrame,
  toast,
  waitApi,
} from './support/base-ui'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable, scratchTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  bar,
  cloneTemplate,
  dayOf,
  dragX,
  dropRows,
  gotoTable,
  monthStart,
  noon,
  openTableFromMenu,
  roundTripStyle,
  showLateBar,
  taskTitle,
  trackWrites,
  ymd,
} from './support/views'

/**
 * VIEW-GANTT-01 (docs/USER-FLOWS.md 2.15) — Gantt (`TVW/table-gantt-view.tsx`, `-components/gantt/*`).
 * Dragging uses native mouse events (`gantt-hooks.ts`). Default zoom Week = 18 px/day; the window
 * starts on day 1 of the current month. The tasks used here are created by the test on `e2e-gantt`
 * (ALPHA_NUMERIC title) and deleted at the end.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

const SLUG = 'e2e-gantt'
const DAY = 18

test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VG ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VG ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-VIEW-009 F-TV-026 F-GANTT-001 F-GANTT-002 F-GANTT-003 F-GANTT-004 F-GANTT-005 F-GANTT-006 F-GANTT-007 F-GANTT-008
// covers: F-GANTT-009 F-GANTT-010 F-GANTT-011 F-GANTT-012 F-GANTT-013 F-GANTT-014 F-GANTT-015 F-GANTT-016 F-GANTT-017 F-GANTT-018
// covers: F-GANTT-019 F-GANTT-020 F-GANTT-021 F-GANTT-022 F-GANTT-023 F-GANTT-025 F-GANTT-024 F-GANTT-026 F-GANTT-027 F-GANTT-028
test('VIEW-GANTT-01 bars, zoom, filters, open, move/resize, switch group, create by dragging, dependencies', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const doc = await getTable(api, SLUG)
  const dep = defined(doc.fields.find((f) => f.slug === 'depende-de'))
  const A = taskTitle()
  const B = taskTitle()
  const late = taskTitle()
  const noDates = taskTitle()
  const ids: Array<string> = []
  // Task A sits in the first days of the window (day 1 of the month + 3), visible at any zoom
  // (Day = 30 days) whatever day of the month the test runs on.
  const S = monthStart()
  try {
    const a = await createRow(api, SLUG, {
      titulo: A,
      lista: ['todo'],
      'data-de-inicio': noon(S + 3),
      'data-de-vencimento': noon(S + 7),
      membros: [],
    })
    ids.push(a._id)
    ids.push(
      (
        await createRow(api, SLUG, {
          titulo: B,
          lista: ['todo'],
          'data-de-inicio': noon(9),
          'data-de-vencimento': noon(12),
          [dep.slug]: [a._id],
        })
      )._id,
    )
    ids.push(
      (
        await createRow(api, SLUG, {
          titulo: late,
          lista: ['doing'],
          'data-de-inicio': noon(-5),
          'data-de-vencimento': noon(-1),
        })
      )._id,
    )
    ids.push(
      (await createRow(api, SLUG, { titulo: noDates, lista: ['todo'] }))._id,
    )

    await page.route(/\/tables\/e2e-gantt\/rows\/paginated/, async (route) => {
      await new Promise((r) => setTimeout(r, 1200))
      await route.continue()
    })
    await openTableFromMenu(page, 'E2E Gantt')
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible()
    await expect(page.getByTestId('table-gantt-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.unroute(/\/tables\/e2e-gantt\/rows\/paginated/)
    const toolbar = page.getByTestId('gantt-toolbar')
    await expect.soft(toolbar).toContainText('Gantt')
    await expect.soft(page.getByTestId('gantt-left-panel')).toBeVisible()
    await expect.soft(page.getByTestId('gantt-timeline-header')).toBeVisible()
    await expect.soft(page.getByTestId('pagination')).toHaveCount(0)
    await expect(bar(page, A)).toBeVisible()
    await a11y('view-gantt')

    // "Sem datas" on the row without a start; dependency arrow B -> A; "Em atraso" in the tooltip.
    await expect.soft(page.getByText('Sem datas').first()).toBeVisible()
    await expect.soft(page.locator('marker#gantt-arrowhead')).toHaveCount(1)
    await expect
      .soft(page.locator('svg path[marker-end]').first())
      .toBeAttached()
    // The window opens on day 1 of the month: in the first days of the month the late task (due yesterday)
    // sits before it. Goes back one period to see it and returns with "Hoje".
    await showLateBar(page, bar(page, late))
    await bar(page, late).hover()
    await expect.soft(page.getByText('Em atraso').first()).toBeVisible()
    await toolbar.getByRole('button', { name: 'Hoje', exact: true }).click()
    await bar(page, B).hover()
    await expect
      // Plural message since 777c2ca11: one dependency reads "1 dependência".
      .soft(page.getByText(/1 dependência(?!s)/).first())
      .toBeVisible()
    await expect.soft(page.getByText(/\(\d+ dias?\)/).first()).toBeVisible()

    // Zoom: Day (40 px) / Month (6 px) / Week (18 px) change the bar width.
    const w = async (): Promise<number> =>
      defined(await bar(page, A).boundingBox()).width
    const wWeek = await w()
    await toolbar.getByRole('button', { name: 'Dia', exact: true }).click()
    expect.soft(await w()).toBeGreaterThan(wWeek)
    await toolbar.getByRole('button', { name: 'Mês', exact: true }).click()
    expect.soft(await w()).toBeLessThan(wWeek)
    await toolbar.getByRole('button', { name: 'Semana', exact: true }).click()
    // Previous/next period and Hoje change the window (the bar leaves and comes back).
    await toolbar.getByRole('button', { name: 'Próximo período' }).click()
    await toolbar.getByRole('button', { name: 'Próximo período' }).click()
    await toolbar.getByRole('button', { name: 'Próximo período' }).click()
    await expect.soft(bar(page, A)).toHaveCount(0)
    await toolbar.getByRole('button', { name: 'Período anterior' }).click()
    await toolbar.getByRole('button', { name: 'Hoje' }).click()
    await expect(bar(page, A)).toBeVisible()

    // Filters: Status (one chip per option) and Member; badge; Clear.
    await toolbar.getByRole('button', { name: /Status e membros/ }).click()
    // The filters bar is the sibling <div> right below the toolbar (gantt-toolbar.tsx), without its own test-id.
    const filterBar = toolbar.locator('xpath=following-sibling::div[1]')
    await expect.soft(filterBar.getByText('Status:')).toBeVisible()
    await filterBar.getByRole('button', { name: /Fazendo/ }).click()
    await expect.soft(bar(page, A)).toHaveCount(0)
    await expect.soft(bar(page, late)).toBeVisible()
    await expect
      .soft(toolbar.getByRole('button', { name: /Status e membros/ }))
      .toContainText('1')
    await toolbar.getByRole('button', { name: 'Limpar' }).click()
    await expect.soft(bar(page, A)).toBeVisible()
    // The Member filter is VIEW-GANTT-01 member filter, below.

    // A group in the left panel collapses/expands; a row opens the task dialog.
    const left = page.getByTestId('gantt-left-panel')
    await left
      .getByRole('button', { name: /A Fazer/ })
      .first()
      .click()
    await expect.soft(bar(page, A)).toHaveCount(0)
    await left
      .getByRole('button', { name: /A Fazer/ })
      .first()
      .click()
    await expect(bar(page, A)).toBeVisible()
    await left.getByRole('button', { name: new RegExp(A) }).click()
    await expect.soft(page.getByTestId('kanban-row-dialog')).toBeVisible()
    await page
      .getByTestId('kanban-row-dialog')
      .getByRole('button', { name: 'Fechar' })
      .last()
      .click()
    // Enter/Space on the bar open the dialog.
    await bar(page, A).focus()
    await page.keyboard.press('Enter')
    await expect.soft(page.getByTestId('kanban-row-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    // Waits for the dialog (and the exit animation backdrop) to disappear before dragging.
    await expect(page.getByTestId('kanban-row-dialog')).toHaveCount(0)

    // Move the whole bar +3 days -> PUT with start/due +3.
    let box = defined(await bar(page, A).boundingBox())
    let put = waitApi(page, 'PUT', /\/tables\/e2e-gantt\/rows\/[0-9a-f]{24}$/)
    await dragX(page, box.x + box.width / 2, box.y + box.height / 2, 3 * DAY)
    let body = typed<Record<string, unknown>>(
      (await put).request().postDataJSON(),
    )
    expect.soft(dayOf(body['data-de-inicio'])).toBe(ymd(S + 6))
    expect.soft(dayOf(body['data-de-vencimento'])).toBe(ymd(S + 10))

    // Right edge +2 days -> only the due date changes.
    box = defined(await bar(page, A).boundingBox())
    put = waitApi(page, 'PUT', /\/tables\/e2e-gantt\/rows\/[0-9a-f]{24}$/)
    await dragX(page, box.x + box.width - 3, box.y + box.height / 2, 2 * DAY)
    body = typed<Record<string, unknown>>((await put).request().postDataJSON())
    expect.soft(dayOf(body['data-de-inicio'])).toBe(ymd(S + 6))
    expect.soft(dayOf(body['data-de-vencimento'])).toBe(ymd(S + 12))
    // Left edge -1 day -> only the start changes.
    box = defined(await bar(page, A).boundingBox())
    put = waitApi(page, 'PUT', /\/tables\/e2e-gantt\/rows\/[0-9a-f]{24}$/)
    await dragX(page, box.x + 3, box.y + box.height / 2, -DAY)
    body = typed<Record<string, unknown>>((await put).request().postDataJSON())
    expect.soft(dayOf(body['data-de-inicio'])).toBe(ymd(S + 5))

    // Drag vertically to the "Fazendo" group -> PUT with the new list.
    box = defined(await bar(page, A).boundingBox())
    const target = defined(await bar(page, late).boundingBox())
    put = waitApi(page, 'PUT', /\/tables\/e2e-gantt\/rows\/[0-9a-f]{24}$/)
    await dragX(
      page,
      box.x + box.width / 2,
      box.y + box.height / 2,
      0,
      target.y - box.y,
    )
    body = typed<Record<string, unknown>>((await put).request().postDataJSON())
    expect.soft(body.lista).toEqual(['doing'])

    // F5: new dates persist (checked through the API).
    await page.reload()
    await waitHydrated(page)
    await expect(bar(page, A)).toBeVisible({ timeout: 30_000 })
    const saved = await ok<Record<string, unknown>>(
      await api.get(`/tables/${SLUG}/rows/${a._id}`),
    )
    expect.soft(dayOf(saved['data-de-inicio'])).toBe(ymd(S + 5))

    // Create by dragging on an existing row (outside the bar): POST "Nova tarefa" + dialog.
    const rowLine = page
      .getByText('Sem datas')
      .first()
      .locator('xpath=ancestor::div[@role="presentation"][1]')
    const rb = defined(await rowLine.boundingBox())
    const created = waitApi(page, 'POST', /\/tables\/e2e-gantt\/rows$/)
    await dragX(page, rb.x + 60, rb.y + rb.height / 2, 3 * DAY)
    const cr = await created
    expect.soft(cr.status()).toBe(201)
    ids.push(typed<{ _id: string }>(await cr.json())._id)
    expect
      .soft(typed<Record<string, unknown>>(cr.request().postDataJSON()).titulo)
      .toBe('Nova tarefa')
    await expect.soft(toast(page, 'success', 'Tarefa criada')).toBeVisible()
    await expect.soft(page.getByTestId('kanban-row-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, SLUG, ids)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-GANTT-023 F-GANTT-027 F-GANTT-029
test('VIEW-GANTT-01 member filter hides a task without members', async ({
  page,
  errors,
}) => {
  const api = await master()
  const A = taskTitle()
  const S = monthStart()
  const ids: Array<string> = []
  try {
    const a = await createRow(api, SLUG, {
      titulo: A,
      lista: ['todo'],
      'data-de-inicio': noon(S + 3),
      'data-de-vencimento': noon(S + 7),
      membros: [],
    })
    ids.push(a._id)
    await openTableFromMenu(page, 'E2E Gantt')
    await expect(bar(page, A)).toBeVisible({ timeout: 30_000 })
    const toolbar = page.getByTestId('gantt-toolbar')
    await toolbar.getByRole('button', { name: /Status e membros/ }).click()
    // The filters bar is the sibling <div> right below the toolbar (gantt-toolbar.tsx), without its own test-id.
    const filterBar = toolbar.locator('xpath=following-sibling::div[1]')
    await expect.soft(filterBar.getByText('Status:')).toBeVisible()
    test.skip(
      !(await filterBar.getByText('Membro:').isVisible()),
      'nenhuma tarefa do quadro tem membro: nao ha filtro de membro',
    )
    await filterBar
      .getByText('Membro:')
      .locator('xpath=..')
      .getByRole('button')
      .first()
      .click()
    await expect
      .soft(bar(page, A), 'filtro de membro nao escondeu tarefa sem membro')
      .toHaveCount(0)
    await toolbar.getByRole('button', { name: 'Limpar' }).click()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRows(api, SLUG, ids)
  }
})

test('VIEW-GANTT-01a negatives: create with the timeline scrolled, PUT error without rollback, no keyboard to move', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const A = taskTitle()
  const holder = taskTitle()
  const ids: Array<string> = []
  try {
    // The window opens on day 1 of the month and the test scrolls 200 px (~11 days): with the bar 10 days from
    // today, at the start of the month it was hidden under the panel and the drag created nothing.
    // At 20 days it stays visible after the scroll on any day of the month.
    const a = await createRow(api, SLUG, {
      titulo: A,
      lista: ['todo'],
      'data-de-inicio': noon(20),
      'data-de-vencimento': noon(24),
    })
    ids.push(a._id)
    ids.push(
      (await createRow(api, SLUG, { titulo: holder, lista: ['todo'] }))._id,
    )
    await gotoTable(page, SLUG, 'table-gantt-view')
    await expect(bar(page, A)).toBeVisible()

    // (a) With the timeline scrolled, creating saves wrong dates (gantt-hooks.ts:236 adds scrollLeft twice).
    const scroller = page
      .getByTestId('gantt-timeline-header')
      .locator('xpath=ancestor::div[contains(@class,"overflow-auto")][1]')
    await scroller.evaluate((el) => {
      el.scrollLeft = 200
    })
    await nextFrame(page)
    const barBox = defined(await bar(page, A).boundingBox())
    const line = page
      .getByText('Sem datas')
      .first()
      .locator('xpath=ancestor::div[@role="presentation"][1]')
    const lb = defined(await line.boundingBox())
    const post = waitApi(page, 'POST', /\/tables\/e2e-gantt\/rows$/)
    await dragX(page, barBox.x + 2, lb.y + lb.height / 2, 3 * DAY)
    const cr = await post
    ids.push(typed<{ _id: string }>(await cr.json())._id)
    const start = dayOf(
      typed<Record<string, unknown>>(cr.request().postDataJSON())[
        'data-de-inicio'
      ],
    )
    expect
      .soft(start, 'com a timeline rolada a tarefa criada comeca no dia errado')
      .toBe(ymd(20))
    await page.keyboard.press('Escape')
    // Escape only starts the exit animation of the "Nova tarefa" panel: without waiting, the mousedown
    // of the (b) drag landed on the still closing popup and no PUT went out (Mongo run).
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await scroller.evaluate((el) => {
      el.scrollLeft = 0
    })

    // (b) PUT error: toast and the bar should go back (there is no rollback, table-gantt-view.tsx:364-374).
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'toast-error', text: /Erro ao atualizar tarefa/ })
    const before = defined(await bar(page, A).boundingBox())
    await force500(page, /\/tables\/e2e-gantt\/rows\/[0-9a-f]{24}$/, 'PUT')
    await dragX(
      page,
      before.x + before.width / 2,
      before.y + before.height / 2,
      4 * DAY,
    )
    await expect
      .soft(toast(page, 'error', 'Erro ao atualizar tarefa'))
      .toBeVisible()
    // Anchor: the bar itself going back, polled instead of a fixed wait.
    await expect
      .configure({ soft: true })
      .poll(
        async () =>
          Math.abs(defined(await bar(page, A).boundingBox()).x - before.x),
        { message: 'erro no PUT nao desfez a barra (sem rollback)' },
      )
      .toBeLessThan(3)
    // `force500` registers the route with a predicate: `unroute(regex)` did not undo it.
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // (d) No keyboard alternative to move dates (only open) — a11y gap.
    await page.reload()
    await waitHydrated(page)
    await expect(bar(page, A)).toBeVisible({ timeout: 30_000 })
    const writes = trackWrites(page)
    await bar(page, A).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+ArrowRight')
    // Anchor: the PUT itself, polled instead of a fixed wait.
    await expect
      .configure({ soft: true })
      .poll(() => writes.filter((w) => w.method === 'PUT').length, {
        message: 'nao ha como mover a barra pelo teclado',
      })
      .toBeGreaterThan(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, SLUG, ids)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-GANTT-020 F-GANTT-027
test('VIEW-GANTT-01b without date fields: every bar "Sem datas"; an empty group does not take creation; style switch', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await cloneTemplate(api, 'KANBAN_TEMPLATE', 'E2E VG', 'GANTT')
  let withoutDates: { slug: string } | undefined
  try {
    await createRow(api, t.slug, {
      titulo: taskTitle(),
      lista: ['todo'],
      'data-de-inicio': noon(2),
      'data-de-vencimento': noon(4),
    })
    await gotoTable(page, t.slug, 'table-gantt-view')
    await expect(page.getByTestId('gantt-bar')).toHaveCount(1)
    // (c) "Feito" group without rows: there is no row to take the mousedown -> no creation.
    const writes = trackWrites(page)
    const feito = page
      .getByTestId('gantt-left-panel')
      .getByRole('button', { name: /Feito/ })
    await expect.soft(feito).toBeVisible()
    await expect.soft(feito).toContainText('0')
    expect.soft(writes).toEqual([])
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Gantt', style: 'GANTT' },
      { label: 'Lista', style: 'LIST' },
    )

    // (e) Without data-de-inicio/data-de-vencimento: "Sem datas" on all. The template fields are
    // `locked` (trash = 403 FIELD_LOCKED by design), so the gantt without dates is born without them.
    withoutDates = await scratchTable(
      api,
      'E2E VG',
      [
        { name: 'Titulo', type: 'TEXT_SHORT' },
        {
          name: 'Lista',
          type: 'DROPDOWN',
          dropdown: [{ id: 'todo', label: 'A fazer' }],
        },
      ],
      'GANTT',
    )
    const withoutTitle = taskTitle()
    await createRow(api, withoutDates.slug, {
      nome: withoutTitle,
      titulo: withoutTitle,
      lista: ['todo'],
    })
    await gotoTable(page, withoutDates.slug, 'table-gantt-view')
    await expect.soft(page.getByTestId('gantt-bar')).toHaveCount(0)
    await expect.soft(page.getByText('Sem datas')).toHaveCount(1)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await dropTable(api, withoutDates?.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
