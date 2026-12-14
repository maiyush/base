import { statePath } from './support/actors'
import { createRow, getTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  countRequests,
  dialog,
  exerciseDialogClose,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import {
  boxOf,
  boxesOverlap,
  cardByTitle,
  cardTitle,
  column,
  dropKanbanScratchTables,
  kanbanClone,
  kanbanScratch,
  rowDialog,
  textBoxOf,
  typeRich,
} from './support/kanban'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable, scratchTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  dragBySteps,
  gotoTable,
  openTableFromMenu,
  trackWrites,
} from './support/views'
import { m } from '../src/paraglide/messages.js'

/**
 * VIEW-KANBAN-01..05 (docs/USER-FLOWS.md 2.15) — Kanban board (`TVW/table-kanban-view.tsx`,
 * `-components/kanban/*`, `lib/kanban-helpers.ts`). Read on `e2e-kanban`; create/drag/
 * configure list/transfer on a disposable table cloned from the KANBAN_TEMPLATE.
 * The template title is ALPHA_NUMERIC (no spaces): the card names are `Card<uniq>`.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

test.afterAll(dropKanbanScratchTables)

// covers: F-TV-043 F-VIEW-006 F-KAN-001 F-KAN-002 F-KAN-003 F-KAN-005 F-KAN-021 F-KAN-026 F-KAN-032 F-TV-023 F-TV-026
test('VIEW-KANBAN-01 board: columns, cards, two-step load, no write on open', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await getTable(api, 'e2e-kanban')
  const writes = trackWrites(page)
  const listReq: Array<string> = []
  page.on('request', (r) => {
    if (/\/tables\/e2e-kanban\/rows\/paginated/.test(r.url()))
      listReq.push(r.url())
  })
  // Skeleton while the rows arrive (artificial delay).
  await page.route(/\/tables\/e2e-kanban\/rows\/paginated/, async (route) => {
    await new Promise((r) => setTimeout(r, 1200))
    await route.continue()
  })
  await openTableFromMenu(page, 'E2E Kanban')
  await expect
    .soft(page.locator('[data-slot="skeleton"]').first())
    .toBeVisible()
  await expect(page.getByTestId('table-kanban-view')).toBeVisible({
    timeout: 30_000,
  })
  await page.unroute(/\/tables\/e2e-kanban\/rows\/paginated/)

  // Columns = `lista` options in order; badge with the count.
  const list = defined(t.fields.find((f) => f.slug === 'lista'))
  for (const opt of list.dropdown ?? []) {
    await expect.soft(column(page, opt.id)).toBeVisible()
    await expect
      .soft(
        column(page, opt.id)
          .getByRole('button', { name: 'Configurar lista' })
          .or(column(page, opt.id).locator('[title="Configurar lista"]')),
      )
      .toContainText(opt.label)
  }
  // Pagination hidden; the listing asks only for the card fields (?fields=) and perPage=100.
  await expect.soft(page.getByTestId('pagination')).toHaveCount(0)
  expect
    .soft(
      listReq.some((u) => /fields=/.test(u) && /perPage=100/.test(u)),
      'listagem sem ?fields= / perPage=100',
    )
    .toBe(true)

  // Card: titulo, "Inicio:", "Venc.:", "Progresso n%".
  const firstCard = page.locator('[data-slot="kanban-card"]').first()
  await expect(firstCard).toBeVisible()
  await expect.soft(firstCard).toContainText('Início:')
  await expect.soft(firstCard).toContainText('Venc.:')
  await expect.soft(firstCard).toContainText(/Progresso\s*\d+(?:[.,]\d+)?%/)
  await expect
    .soft(firstCard.getByRole('button', { name: /^Editar membros/ }))
    .toBeVisible()
  await a11y('view-kanban')

  // Opening a card fetches the detail by id (second step).
  const detail = waitApi(
    page,
    'GET',
    /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
  )
  // Click on the title corner: the center of the "Abrir" overlay lands on the date button (kanban-card.tsx:143-160).
  await firstCard
    .getByRole('button', { name: /^Abrir / })
    .click({ position: { x: 16, y: 16 } })
  expect((await detail).status()).toBe(200)
  await expect(rowDialog(page)).toBeVisible()
  await expect
    .soft(rowDialog(page).getByTestId('kanban-row-comments'))
    .toBeVisible()
  await rowDialog(page).getByRole('button', { name: 'Fechar' }).last().click()

  const writesOnOpen = [...writes]
  // "Conectar IA" only on KANBAN (Configuracao > Geral) -> modal.
  await page.getByRole('button', { name: 'Configuração', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Conectar IA' }).click()
  await expect
    .soft(page.getByTestId('ai-access-modal'))
    .toContainText('Conectar IA a este quadro')
  await page.keyboard.press('Escape')
  await expect.soft(page.getByTestId('ai-access-modal')).toHaveCount(0)

  // Opening the board must write nothing (e2e-kanban already has "Data de inicio").
  expect.soft(writesOnOpen, 'abrir o quadro disparou escrita').toEqual([])
  await api.dispose()
  expect.soft(errors.unexpected()).toEqual([])
})

test.describe('kanban as reader', () => {
  test.use({ storageState: statePath('registered') })

  test('VIEW-KANBAN-01a registered opens the board without any write and without "Exibição"', async ({
    page,
    errors,
  }) => {
    const writes = trackWrites(page)
    await gotoTable(page, 'e2e-kanban', 'table-kanban-view')
    await expect(
      page.locator('[data-slot="kanban-card"]').first(),
    ).toBeVisible()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1500)
    expect.soft(writes, 'leitor disparou escrita ao abrir o quadro').toEqual([])
    await expect
      .soft(page.getByRole('button', { name: /Exibição/ }))
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// covers: F-KAN-004 F-KAN-006
test('VIEW-KANBAN-01b opening the board without "Data de início" (for whoever can create fields) must not change the table; "Sem lista"', async ({
  page,
  errors,
}) => {
  const api = await master()
  // Without "Data de início" since creation (the template field is locked).
  const t = await kanbanScratch(api)
  try {
    // A draft without a list (auto-save ignores required) lands on "Sem lista".
    const draftTitle = cardTitle()
    await ok(
      await api.patch(`/tables/${t.slug}/rows/auto-save`, {
        data: { titulo: draftTitle },
      }),
    )
    const writes = trackWrites(page)
    await gotoTable(page, t.slug, 'table-kanban-view')
    const unassigned = page.getByTestId('kanban-unassigned-column')
    await expect.soft(unassigned).toContainText('Sem lista')
    await expect.soft(unassigned).toContainText(draftTitle)
    await expect.soft(unassigned.getByText('Rascunho')).toBeVisible()
    // "Sem lista" has neither "Adicionar card" nor a column drag handle.
    await expect
      .soft(unassigned.getByRole('button', { name: 'Adicionar card' }))
      .toHaveCount(0)
    await expect
      .soft(unassigned.getByRole('button', { name: 'Arrastar lista' }))
      .toHaveCount(0)
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(2000)
    const fieldPosts = writes.filter(
      (w) => w.method === 'POST' && /\/fields$/.test(w.path),
    )
    expect
      .soft(
        fieldPosts,
        'visualizar o quadro criou o campo "Data de início" no servidor (table-kanban-view.tsx:447-492)',
      )
      .toEqual([])
    const after = await getTable(api, t.slug)
    expect
      .soft(
        after.fields.filter((f) => !f.trashed && f.name === 'Data de início'),
        'campo criado so por abrir o quadro',
      )
      .toHaveLength(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-008 F-KAN-009 F-KAN-035 F-KAN-036 F-KAN-037 F-KAN-038 F-KAN-039 F-KAN-040 F-KAN-041 F-KAN-042 F-KAN-043
// form without id: routes/_private/tables/$slug/-components/kanban/kanban-add-list-dialog.tsx
// covers: F-KAN-044 F-KAN-045 F-KAN-047 F-KAN-048 F-KAN-049 F-KAN-050 F-KAN-051 F-KAN-052 F-KAN-053 F-KAN-054 F-KAN-055
test('VIEW-KANBAN-02 form routes/_private/tables/$slug/-components/kanban/kanban-create-card-dialog.tsx and kanban/kanban-add-list-dialog.tsx: create card and list', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  let free: { slug: string; name: string } | null = null
  try {
    await gotoTable(page, t.slug, 'table-kanban-view')
    const todo = column(page, 'todo')
    const openCreate = async (): Promise<void> => {
      await todo.getByRole('button', { name: 'Adicionar card' }).click()
    }
    await exerciseDialogClose(page, openCreate, 'Novo card')

    await openCreate()
    const d = page.getByTestId('kanban-create-card-dialog')
    await expect(d).toBeVisible()
    await expect.soft(d.getByText('Adicionar em A Fazer')).toBeVisible()
    await expect.soft(d.getByText('Lista', { exact: true })).toBeVisible()
    await a11y('kanban-novo-card')
    await expect
      .soft(
        d.locator('[data-slot="table-row-user-field"]', { hasText: 'Membros' }),
      )
      .toBeVisible()
    await expect
      .soft(
        d.locator('[data-slot="table-row-date-field"]', {
          hasText: 'Data de início',
        }),
      )
      .toBeVisible()
    await expect
      .soft(
        d.locator('[data-slot="table-row-date-field"]', {
          hasText: 'Data de vencimento',
        }),
      )
      .toBeVisible()
    await expect.soft(d.getByText('Anexos', { exact: true })).toBeVisible()
    await expect
      .soft(d.getByText('Salve o card para adicionar itens a este grupo.'))
      .toBeVisible()

    // Empty: no client validation -> the server 422 goes back to the field (title/list required).
    errors.allow({ kind: 'http', status: 422, url: /\/rows$/ })
    const empty = waitApi(page, 'POST', new RegExp(`/tables/${t.slug}/rows$`))
    await d.getByTestId('kanban-create-card-btn').click()
    expect.soft((await empty).status()).toBe(422)
    await expect
      .soft(d.locator('[data-slot="field-error"], .text-destructive').first())
      .toBeVisible()

    // Title with a space: ALPHA_NUMERIC is free text on the server (payload-validator.service.ts:
    // ALPHA_NUMERIC -> null) and the client does not enforce a format; there is no text value the server
    // rejects besides empty (already covered above). Accepted: 201, card on the column; reopens the dialog.
    const spaced = `Minha tarefa ${cardTitle()}`
    await d.locator('#titulo').fill(spaced)
    const bad = waitApi(page, 'POST', new RegExp(`/tables/${t.slug}/rows$`))
    await d.getByTestId('kanban-create-card-btn').click()
    expect.soft((await bad).status()).toBe(201)
    await expect
      .soft(todo.getByRole('button', { name: `Abrir ${spaced}` }))
      .toBeVisible()
    await expect(d).toHaveCount(0)
    await openCreate()
    await expect(d).toBeVisible()

    // Local tasks: Enter adds, "Adicionar" adds, "Excluir tarefa" removes (no network).
    const title = cardTitle()
    await d.locator('#titulo').fill(title)
    const draft = d.getByPlaceholder('Nova tarefa')
    await draft.fill('Tarefa A')
    await draft.press('Enter')
    await draft.fill('Tarefa B')
    await d.getByRole('button', { name: 'Adicionar', exact: true }).click()
    await draft.fill('   ')
    await draft.press('Enter')
    await expect
      .soft(d.getByRole('button', { name: 'Excluir tarefa' }))
      .toHaveCount(2)
    await d.getByRole('button', { name: 'Excluir tarefa' }).last().click()
    await expect
      .soft(d.getByRole('button', { name: 'Excluir tarefa' }))
      .toHaveCount(1)
    await d.getByRole('checkbox').first().click()
    // Description (rich text) and start date.
    await typeRich(
      page,
      d
        .getByTestId('table-row-rich-text')
        .or(d.locator('[data-slot="field"]', { hasText: 'Descrição' })),
      'Descricao do card E2E',
    )
    await d
      .locator('[data-slot="table-row-date-field"]', {
        hasText: 'Data de início',
      })
      .getByTestId('datepicker-input')
      .fill('10/10/2026')

    // 5xx: "Erro ao criar card" toast and the dialog keeps the typed input.
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar card/ })
    await force500(page, new RegExp(`/tables/${t.slug}/rows$`), 'POST')
    await d.getByTestId('kanban-create-card-btn').click()
    await expect.soft(toast(page, 'error', 'Erro ao criar card')).toBeVisible()
    // With the mouse resting on it, the toast does not go away and covers "Criar card" on the next click.
    await page.mouse.move(0, 0)
    await expect(toast(page, 'error', 'Erro ao criar card')).toHaveCount(0, {
      timeout: 10_000,
    })
    await expect.soft(d.locator('#titulo')).toHaveValue(title)
    // force500 registers the route with a function matcher: unroute(RegExp) does not remove it.
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Valid + double click = 1 POST.
    const posts = countRequests(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows$`),
    )
    const created = waitApi(page, 'POST', new RegExp(`/tables/${t.slug}/rows$`))
    await d.getByTestId('kanban-create-card-btn').dblclick()
    expect((await created).status()).toBe(201)
    expect.soft(posts(), 'duplo clique criou dois cards').toBe(1)
    await expect
      .soft(toast(page, 'success', 'Card criado').first())
      .toBeVisible()
    // .first(): the double click above creates 2 cards (finding, already recorded); the rest of the flow goes on.
    await expect(
      todo.getByRole('button', { name: `Abrir ${title}` }).first(),
    ).toBeVisible()
    // Persisted: F5 keeps it on the column; the checked task became progress.
    await page.reload()
    await waitHydrated(page)
    await expect(
      column(page, 'todo')
        .getByRole('button', { name: `Abrir ${title}` })
        .first(),
    ).toBeVisible({ timeout: 30_000 })
    const rows = await ok<{ data: Array<Record<string, unknown>> }>(
      await api.get(`/tables/${t.slug}/rows/paginated`, {
        params: { page: 1, perPage: 50 },
      }),
    )
    const got = rows.data.find((r) => r.titulo === title)
    expect
      .soft(got?.lista, 'card sem a lista da coluna')
      .toEqual(expect.arrayContaining([expect.anything()]))

    // Add list: only on a board with the list field unlocked. The template one is `locked`, and
    // the screen stopped offering "Adicionar outra lista" and the column drag on it (FE-008).
    free = await kanbanScratch(api)
    await gotoTable(page, free.slug, 'table-kanban-view')
    const openAdd = async (): Promise<void> => {
      await page.getByRole('button', { name: 'Adicionar outra lista' }).click()
    }
    await exerciseDialogClose(page, openAdd, 'Adicionar lista')
    await openAdd()
    const add = page.getByTestId('kanban-add-list-dialog')
    await expect(add).toBeVisible()
    await expect
      .soft(add.getByText('Crie uma nova coluna no kanban.'))
      .toBeVisible()
    await expect.soft(add.getByTestId('kanban-add-list-btn')).toBeDisabled()
    await add.getByLabel('Nome').fill('   ')
    await expect
      .soft(
        add.getByTestId('kanban-add-list-btn'),
        'nome so com espacos habilita o botao',
      )
      .toBeDisabled()
    const listName = uniq('Revisao')
    await add.getByLabel('Nome').fill(listName)
    await add.getByLabel('Cor').fill('#22c55e')
    await expect.soft(add.getByText('#22c55e')).toBeVisible()
    const putField = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${free.slug}/fields/[0-9a-f]{24}$`),
    )
    await add.getByTestId('kanban-add-list-btn').click()
    expect((await putField).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'success', 'Lista adicionada')).toBeVisible()
    await expect
      .soft(page.locator('[data-slot="kanban-column"]', { hasText: listName }))
      .toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    // `dropTable` ignores the free board the test never got to create.
    await dropTable(api, free?.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-007 F-KAN-010 F-KAN-027 F-KAN-028 F-KAN-029 F-KAN-030 F-KAN-031 F-KAN-033
test('VIEW-KANBAN-03 drag a card between lists, reorder, keyboard and drag a column', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  let free: { slug: string; name: string } | null = null
  try {
    const a = cardTitle()
    const b = cardTitle()
    const c = cardTitle()
    await createRow(api, t.slug, { titulo: a, lista: ['todo'] })
    await createRow(api, t.slug, { titulo: b, lista: ['todo'] })
    await createRow(api, t.slug, { titulo: c, lista: ['todo'] })
    await gotoTable(page, t.slug, 'table-kanban-view')
    const writes = trackWrites(page)

    // Mouse: A Fazer -> Fazendo (list PUT + reorder PATCH; the 1st drag creates "Ordem Kanban").
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/[0-9a-f]{24}$`),
    )
    await dragBySteps(
      page,
      page.locator(`[data-slot="kanban-sortable-card"]`, {
        has: page.getByRole('button', { name: `Abrir ${a}` }),
      }),
      column(page, 'doing'),
    )
    expect.soft((await put).status()).toBeLessThan(300)
    await expect(
      column(page, 'doing').getByRole('button', { name: `Abrir ${a}` }),
    ).toBeVisible()
    // eslint-disable-next-line playwright/valid-expect -- `expect.soft.poll` is typed by Playwright (`soft` is an `Expect`); the rule does not know the chain
    await expect.soft
      .poll(
        () =>
          writes.some(
            (w) => w.method === 'PATCH' && /\/rows\/reorder$/.test(w.path),
          ),
        { message: 'sem PATCH reorder' },
      )
      .toBe(true)
    // Side effect recorded: the 1st drag creates/locks the "Ordem Kanban" field.
    const doc = await getTable(api, t.slug)
    expect
      .soft(
        doc.fields.some((f) => f.slug === 'ordem-kanban'),
        'campo ordem-kanban nao foi criado no 1o arraste',
      )
      .toBe(true)

    // Reorder within the column: C over B -> only reorder PATCH (no PUT).
    writes.length = 0
    await dragBySteps(
      page,
      page.locator('[data-slot="kanban-sortable-card"]', {
        has: page.getByRole('button', { name: `Abrir ${c}` }),
      }),
      page.locator('[data-slot="kanban-sortable-card"]', {
        has: page.getByRole('button', { name: `Abrir ${b}` }),
      }),
    )
    // eslint-disable-next-line playwright/valid-expect -- `expect.soft.poll` is typed by Playwright (`soft` is an `Expect`); the rule does not know the chain
    await expect.soft
      .poll(
        () =>
          writes.filter((w) => w.method === 'PATCH' && /reorder$/.test(w.path))
            .length,
        { message: 'reordenar nao gravou' },
      )
      .toBeGreaterThan(0)
    expect
      .soft(
        writes.filter((w) => w.method === 'PUT' && /\/rows\//.test(w.path)),
        'reordenar na mesma coluna mandou PUT',
      )
      .toEqual([])
    const titlesTodo = await column(page, 'todo')
      .locator('[data-slot="kanban-card"] .font-semibold')
      .allInnerTexts()
    expect
      .soft(titlesTodo.indexOf(c), 'C nao subiu acima de B')
      .toBeLessThan(titlesTodo.indexOf(b))

    // F5 keeps column and order.
    await page.reload()
    await waitHydrated(page)
    await expect(
      column(page, 'doing').getByRole('button', { name: `Abrir ${a}` }),
    ).toBeVisible({ timeout: 30_000 })
    const afterF5 = await column(page, 'todo')
      .locator('[data-slot="kanban-card"] .font-semibold')
      .allInnerTexts()
    expect
      .soft(afterF5.indexOf(c), 'ordem nao persistiu no F5')
      .toBeLessThan(afterF5.indexOf(b))

    // Keyboard: focus on "Arrastar card", Space, arrow, Space.
    writes.length = 0
    const handleB = page
      .locator('[data-slot="kanban-sortable-card"]', {
        has: page.getByRole('button', { name: `Abrir ${b}` }),
      })
      .getByRole('button', { name: 'Arrastar card' })
    await handleB.focus()
    await page.keyboard.press('Space')
    // On the sortable board each arrow jumps to the next drop target: one
    // ArrowRight goes to the column beside. Twelve arrows overshot to the
    // last column, and the card never showed in "doing".
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
    await expect
      .soft(
        column(page, 'doing').getByRole('button', { name: `Abrir ${b}` }),
        'arraste por teclado nao levou o card para a coluna ao lado',
      )
      .toHaveCount(1)

    // Negative (a): Enter on "Abrir …" must open the card, not start a drag (kanban-card.tsx:286).
    await page.getByRole('button', { name: `Abrir ${c}` }).focus()
    await page.keyboard.press('Enter')
    await expect
      .soft(
        rowDialog(page),
        'Enter em "Abrir …" iniciou arraste em vez de abrir o card',
      )
      .toBeVisible({ timeout: 3000 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    // The dialog animates out, with the overlay on top: dragging before that did not start the drag.
    await expect(rowDialog(page)).toBeHidden()

    // The template list field is born unlocked (kanban-template.ts: the board creates, renames and
    // reorders lists), so the column offers the drag; only a `locked` field hides it (FE-008).
    await expect
      .soft(
        column(page, 'todo').getByRole('button', { name: 'Arrastar lista' }),
      )
      .toHaveCount(1)

    // Negative (c): 500 on reorder -> "Erro ao reordenar cards" toast and the card goes back.
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'toast-error', text: /Erro ao reordenar cards/ })
    await force500(page, /\/rows\/reorder$/, 'PATCH')
    await force500(
      page,
      new RegExp(`/tables/${t.slug}/rows/[0-9a-f]{24}$`),
      'PUT',
    )
    await dragBySteps(
      page,
      page.locator('[data-slot="kanban-sortable-card"]', {
        has: page.getByRole('button', { name: `Abrir ${a}` }),
      }),
      column(page, 'done'),
    )
    await expect
      .soft(toast(page, 'error', 'Erro ao reordenar cards'))
      .toBeVisible()
    await expect
      .soft(
        column(page, 'doing').getByRole('button', { name: `Abrir ${a}` }),
        'erro no arraste nao desfez (sem rollback, table-kanban-view.tsx:742-746)',
      )
      .toBeVisible({ timeout: 4000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Drag a column (board with the list unlocked): "A fazer" after "Feito" -> PUT
    // of the list field; F5 keeps it.
    free = await kanbanScratch(api)
    await gotoTable(page, free.slug, 'table-kanban-view')
    const putField = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${free.slug}/fields/[0-9a-f]{24}$`),
    )
    await dragBySteps(
      page,
      column(page, 'todo').getByRole('button', { name: 'Arrastar lista' }),
      column(page, 'done').getByRole('button', { name: 'Arrastar lista' }),
    )
    expect.soft((await putField).status()).toBeLessThan(300)
    const order = async (): Promise<Array<string>> =>
      page
        .locator('[data-slot="kanban-column"]')
        .evaluateAll((els) =>
          els.map((e) => e.getAttribute('data-testid') ?? ''),
        )
    await page.reload()
    await waitHydrated(page)
    await expect(column(page, 'todo')).toBeVisible({ timeout: 30_000 })
    const cols = await order()
    expect
      .soft(
        cols.indexOf('kanban-column-done'),
        'ordem das colunas nao persistiu',
      )
      .toBeLessThan(cols.indexOf('kanban-column-todo'))
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    // `dropTable` ignores the free board the test never got to create.
    await dropTable(api, free?.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-011 F-KAN-012 F-KAN-013 F-KAN-014 F-KAN-015 F-KAN-016 F-KAN-017 F-KAN-018 F-KAN-019 F-KAN-020
// covers: F-KAN-056 F-KAN-057 F-KAN-058 F-KAN-059 F-KAN-060
test('VIEW-KANBAN-05 configure list (name, color, sort, direction) and transfer cards', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  try {
    const a = cardTitle()
    const b = cardTitle()
    await createRow(api, t.slug, { titulo: a, lista: ['todo'] })
    await createRow(api, t.slug, { titulo: b, lista: ['todo'] })
    await gotoTable(page, t.slug, 'table-kanban-view')
    const todo = column(page, 'todo')
    const trigger = todo.locator('[title="Configurar lista"]')

    // Popover: Cancel closes without saving; Esc closes.
    await trigger.click()
    const name = page.getByLabel('Nome')
    await expect(name).toBeVisible()
    await expect.soft(name).toBeFocused()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(name).toBeHidden()
    await trigger.click()
    await page.keyboard.press('Escape')
    await expect.soft(page.getByLabel('Nome')).toBeHidden()

    // Empty name: "Salvar" disabled. Direction disabled on "Ordem manual".
    await trigger.click()
    await page.getByLabel('Nome').fill('   ')
    await expect
      .soft(page.getByRole('button', { name: 'Salvar' }))
      .toBeDisabled()
    await expect.soft(page.getByLabel('Direção')).toBeDisabled()
    const newName = uniq('Afazer')
    await page.getByLabel('Nome').fill(newName)
    await page.getByLabel('Cor da lista').fill('#ef4444')
    await page.getByLabel('Ordenar por').click()
    await page.getByRole('option', { name: 'Título' }).click()
    await page.getByLabel('Direção').click()
    await page.getByRole('option', { name: 'Descendente (Z-A, 9-0)' }).click()
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/[0-9a-f]{24}$`),
    )
    await page.getByRole('button', { name: 'Salvar' }).click()
    const body = typed<{ dropdown: Array<Record<string, unknown>> }>(
      (await put).request().postDataJSON(),
    )
    const opt = body.dropdown.find((o) => o.id === 'todo')
    expect.soft(opt?.label).toBe(newName)
    expect.soft(opt?.color).toBe('#ef4444')
    expect.soft(opt?.sortDirection).toBe('desc')
    await expect.soft(toast(page, 'success', 'Lista atualizada')).toBeVisible()
    await expect.soft(todo).toContainText(newName)
    // Automatic sort indicator under the name + Z-A order.
    await expect
      .soft(todo.locator('[title="Configurar lista"]'))
      .toContainText('Título')
    const titles = await todo
      .locator('[data-slot="kanban-card"] .font-semibold')
      .allInnerTexts()
    expect.soft([...titles]).toEqual([...titles].sort().reverse())

    // Enter on Nome saves; goes back to "Ordem manual".
    await trigger.click()
    await page.getByLabel('Ordenar por').click()
    await page.getByRole('option', { name: 'Ordem manual' }).click()
    await page.getByLabel('Nome').fill('A Fazer')
    const put2 = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/fields/[0-9a-f]{24}$`),
    )
    await page.getByLabel('Nome').press('Enter')
    const body2 = typed<{ dropdown: Array<Record<string, unknown>> }>(
      (await put2).request().postDataJSON(),
    )
    expect
      .soft(body2.dropdown.find((o) => o.id === 'todo')?.sortField ?? null)
      .toBeNull()

    // Transfer: disabled on an empty column; dialog with targets; PATCH bulk-move-list.
    await page.getByRole('button', { name: /^Ações da lista Feito/ }).click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Transferir cards' }))
      .toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    const openTransfer = async (): Promise<void> => {
      await page
        .getByRole('button', { name: /^Ações da lista A Fazer/ })
        .click()
      await page
        .getByRole('menuitem', { name: 'Transferir cards' })
        .last()
        .click()
    }
    await exerciseDialogClose(page, openTransfer, 'Transferir cards')
    await openTransfer()
    const d = dialog(page, 'Transferir cards')
    await expect.soft(d.getByText(/Move os 2 cards de/)).toBeVisible()
    await expect.soft(d.getByText(/não rodam/)).toBeVisible()
    await expect
      .soft(d.getByRole('button', { name: /Sem lista/ }))
      .toBeVisible()
    // With "Sem lista" always as a target, the "Não há outra lista…" empty state never shows.
    await expect
      .soft(d.getByText('Não há outra lista para onde transferir.'))
      .toHaveCount(0)
    const move = waitApi(page, 'PATCH', /\/rows\/bulk-move-list$/)
    await d.getByRole('button', { name: /Fazendo/ }).click()
    const req = await move
    expect
      .soft(req.request().postDataJSON())
      .toEqual({ from: 'todo', to: 'doing' })
    await expect
      .soft(toast(page, 'success', 'Cards transferidos'))
      .toBeVisible()
    await expect(
      column(page, 'doing').getByRole('button', { name: `Abrir ${a}` }),
    ).toBeVisible()
    await expect
      .soft(column(page, 'doing').getByRole('button', { name: `Abrir ${b}` }))
      .toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-001 F-KAN-032
test('VIEW-KANBAN-06 long list name and long card title never sit under the controls', async ({
  page,
  errors,
}) => {
  const api = await master()
  // A list name longer than the header and a card title without spaces (an id): the
  // two layouts that pushed the count over the name and the cards past the column.
  const longList = 'Homologar (Desenvolvimento e Testes de Integração)'
  const longTitle = uniq('Identificador_sem_espacos_muito_comprido').replace(
    /[^a-zA-Z0-9_]/g,
    '',
  )
  const shortTitle = cardTitle()
  const t = await scratchTable(
    api,
    'E2E VK',
    [
      { name: 'Titulo', type: 'TEXT_SHORT' },
      {
        name: 'Lista',
        type: 'DROPDOWN',
        dropdown: [{ id: 'longa', label: longList }],
      },
    ],
    'KANBAN',
  )
  try {
    await createRow(api, t.slug, { titulo: longTitle, lista: ['longa'] })
    await createRow(api, t.slug, { titulo: shortTitle, lista: ['longa'] })

    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 800 })
      await gotoTable(page, t.slug, 'table-kanban-view')
      const list = column(page, 'longa')
      const colBox = await boxOf(list, 'coluna')

      // Header: the name is cut on one line, with the full name in the tooltip, and
      // the count and the actions keep their own room on the right.
      const label = list.getByText(longList, { exact: true })
      await expect(label).toHaveAttribute('title', longList)
      const labelBox = await boxOf(label, 'rótulo da lista')
      const countBox = await boxOf(
        list.getByText('2', { exact: true }),
        'contador',
      )
      const actionsBox = await boxOf(
        list.getByRole('button', {
          name: m.views_kanban_column_actions_list({ label: longList }),
        }),
        'ações da lista',
      )
      expect.soft(boxesOverlap(labelBox, countBox), `${width}px`).toBe(false)
      expect.soft(boxesOverlap(labelBox, actionsBox), `${width}px`).toBe(false)
      expect
        .soft(labelBox.height, `${width}px`)
        .toBeLessThan(countBox.height * 2)
      expect
        .soft(actionsBox.x + actionsBox.width, `${width}px`)
        .toBeLessThanOrEqual(colBox.x + colBox.width)

      // Card: as wide as the column, and the title clear of the drag handle and of
      // the move arrows (shown on hover on desktop, always on touch).
      const card = cardByTitle(page, longTitle)
      await card.hover()
      const cardBox = await boxOf(card, 'card')
      expect
        .soft(cardBox.x + cardBox.width, `${width}px`)
        .toBeLessThanOrEqual(colBox.x + colBox.width)
      const titleBox = await textBoxOf(
        card.getByText(longTitle, { exact: true }),
        'texto do título do card',
      )
      const controls = [
        m.views_kanban_card_drag_card({ title: longTitle }),
        m.kit_move_up({ item: longTitle }),
        m.kit_move_down({ item: longTitle }),
      ]
      for (const name of controls) {
        const control = page.getByRole('button', { name })
        await expect(control).toBeVisible()
        const controlBox = await boxOf(control, name)
        expect
          .soft(boxesOverlap(titleBox, controlBox), `${width}px ${name}`)
          .toBe(false)
      }
    }
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
