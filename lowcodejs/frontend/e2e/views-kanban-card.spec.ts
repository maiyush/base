import type { Request } from '@playwright/test'

import { statePath } from './support/actors'
import { createField, createRow, getTable, master, seed } from './support/api'
import {
  alertDialog,
  allowShellDups,
  exerciseAlertDialog,
  exerciseDialogClose,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import {
  cardByTitle,
  cardDialogAfterBack,
  cardTitle,
  closeDeepLinkedCard,
  column,
  dropKanbanScratchTables,
  duplicatedIds,
  kanbanClone,
  kanbanScratch,
  lastCommentSent,
  openCard,
  reopenClosedCard,
  restoreOriginalWithoutCopy,
  rowDialog,
  typeRich,
} from './support/kanban'
import { defined, typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  dropRows,
  gotoTable,
  roundTripStyle,
  trackWrites,
} from './support/views'

/**
 * VIEW-KANBAN-04, 04a, 04b, 02a and 01c (docs/USER-FLOWS.md 2.15) — the open card of the Kanban
 * board (`-components/kanban/kanban-row-dialog.tsx`) and the view switch. The rest of the
 * board is in `views-kanban.spec.ts`; the helpers, in `support/kanban.ts`.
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

// covers: F-KAN-022 F-KAN-034 F-KAN-061 F-KAN-062 F-KAN-063 F-KAN-064 F-KAN-065 F-KAN-066 F-KAN-067 F-KAN-068 F-KAN-069
// covers: F-KAN-070 F-KAN-071 F-KAN-072 F-KAN-073 F-KAN-074 F-KAN-075 F-KAN-076 F-KAN-077 F-KAN-078 F-KAN-079 F-KAN-080
// covers: F-KAN-087 F-KAN-088 F-KAN-089 F-KAN-090 F-KAN-091 F-KAN-092 F-KAN-096 F-KAN-097 F-KAN-098 F-KAN-099 F-KAN-100
// covers: F-KAN-101 F-KAN-102 F-KAN-103 F-KAN-104 F-KAN-023 F-KAN-024 F-KAN-025
test('VIEW-KANBAN-04 form routes/_private/tables/$slug/-components/kanban/kanban-row-dialog.tsx: description, tasks, comments with mention, members, dates, actions', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const title = cardTitle()
  const created = await createRow(api, 'e2e-kanban', {
    titulo: title,
    lista: ['todo'],
  })
  const extra: Array<string> = []
  try {
    // ?rowId= deep link opens the card.
    await gotoTable(
      page,
      'e2e-kanban',
      'table-kanban-view',
      `?rowId=${created._id}`,
    )
    await expect(rowDialog(page)).toBeVisible()
    await expect
      .soft(rowDialog(page).getByRole('heading', { name: title }))
      .toBeVisible()
    await rowDialog(page).getByRole('button', { name: 'Fechar' }).last().click()
    await expect(rowDialog(page)).toBeHidden()
    // 0.12: Fechar, Esc and outside click close the card dialog (title = card title).
    await exerciseDialogClose(page, () => openCard(page, title), title, {
      cancel: /^Fechar$/,
    })

    const d = await openCard(page, title)
    await a11y('kanban-card')
    const writes = trackWrites(page)
    // Clicking outside without changing anything does not save (commit only when dirty).
    await d.getByTestId('kanban-row-description').click()
    await d.getByText('Tarefas', { exact: true }).click()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(500)
    expect
      .soft(
        writes.filter((w) => w.method === 'PUT'),
        'abrir editor e clicar fora sem mexer gravou',
      )
      .toEqual([])

    // Description: Enter opens the editor; type; clicking outside saves (PUT only with that slug).
    // Focus goes to the role=button div inside the section (kanban-row-description.tsx:47-57).
    await d
      .getByTestId('kanban-row-description')
      .getByRole('button')
      .first()
      .focus()
    await page.keyboard.press('Enter')
    const descPut = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await typeRich(
      page,
      d.locator('[data-slot="kanban-field-editor"]'),
      'Descricao E2E do card',
    )
    await d.getByText('Tarefas', { exact: true }).click()
    const descReq = await descPut
    expect
      .soft(Object.keys(typed<object>(descReq.request().postDataJSON())))
      .toEqual(['descricao'])
    await expect
      .soft(toast(page, 'success', 'Registro atualizado'))
      .toBeVisible()
    await expect
      .soft(d.getByTestId('kanban-row-description'))
      .toContainText('Descricao E2E do card')

    // Tasks: Enter adds, like "Adicionar"; checking recalculates the progress.
    const tasks = d.getByTestId('kanban-row-tasks')
    let tput = waitApi(page, 'PUT', /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/)
    await tasks.getByPlaceholder('Nova tarefa').fill('Tarefa1')
    await tasks.getByPlaceholder('Nova tarefa').press('Enter')
    await tput
    await tasks.getByPlaceholder('Nova tarefa').fill('Tarefa2')
    tput = waitApi(page, 'PUT', /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/)
    await tasks.getByRole('button', { name: 'Adicionar' }).click()
    await tput
    await expect(
      tasks.getByRole('button', { name: 'Excluir tarefa' }),
    ).toHaveCount(2)
    tput = waitApi(page, 'PUT', /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/)
    await tasks.getByRole('checkbox').first().click()
    const tbody = typed<Record<string, unknown>>(
      (await tput).request().postDataJSON(),
    )
    expect.soft(tbody['porcentagem-concluida']).toBe('50')
    await expect.soft(d.getByText('50%').first()).toBeVisible()
    await expect.soft(cardByTitle(page, title)).toContainText('50%')
    // Double click edits; Esc discards; Enter saves.
    await tasks.getByRole('button', { name: 'Tarefa2' }).dblclick()
    await page.keyboard.type('X')
    await page.keyboard.press('Escape')
    // The task field Esc only calls preventDefault (kanban-row-tasks.tsx:69-72) and bubbles up to the
    // Dialog, which closes entirely (finding). Esc marks the popup `data-closed` right away; records it and
    // reopens the card.
    const closedByEsc =
      (await rowDialog(page).getAttribute('data-closed', { timeout: 1000 })) !==
      null
    expect
      .soft(closedByEsc, 'Esc na edicao da tarefa fechou o dialog do card')
      .toBe(false)
    await reopenClosedCard(page, title, closedByEsc)
    await expect
      .soft(tasks.getByRole('button', { name: 'Tarefa2' }))
      .toBeVisible()
    await tasks.getByRole('button', { name: 'Tarefa2' }).dblclick()
    await page.keyboard.press('End')
    await page.keyboard.type('Editada')
    tput = waitApi(page, 'PUT', /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/)
    await page.keyboard.press('Enter')
    await tput
    await expect
      .soft(tasks.getByRole('button', { name: 'Tarefa2Editada' }))
      .toBeVisible()
    tput = waitApi(page, 'PUT', /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/)
    await tasks.getByRole('button', { name: 'Excluir tarefa' }).last().click()
    await tput
    await expect
      .soft(tasks.getByRole('button', { name: 'Excluir tarefa' }))
      .toHaveCount(1)

    // Comment with mention: "@regi" -> pick from the list -> wait 400 ms -> Enviar.
    const comments = d.getByTestId('kanban-row-comments')
    await expect
      .soft(
        comments.getByText(
          'Nenhum comentário ainda. Escreva o primeiro abaixo.',
        ),
      )
      .toBeVisible()
    await typeRich(
      page,
      comments.getByTestId('kanban-comment-input'),
      'Ola @regi',
    )
    const item = page
      .getByTestId('mention-list-item')
      .filter({ hasText: 'Registered E2E' })
      .first()
    await expect(item).toBeVisible({ timeout: 15_000 })
    await item.click()
    const cput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await comments.getByRole('button', { name: 'Enviar comentário' }).click()
    const cbody = typed<{
      comentarios: Array<{ comentario: string; mencoes: Array<string> }>
    }>((await cput).request().postDataJSON())
    const last = defined(cbody.comentarios.at(-1))
    expect.soft(last.comentario).toContain('Ola')
    expect.soft(last.mencoes).toContain(seed().users.registered)
    await expect
      .soft(comments.locator('span.mention[data-id]').first())
      .toBeVisible()
    await expect.soft(comments.getByText('Master E2E')).toBeVisible()

    // Negative (a): send right after typing (< 300 ms) — the new text must go in the payload.
    await typeRich(page, comments.getByTestId('kanban-comment-input'), 'Rapido')
    const fast = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
      5000,
    ).catch(() => null)
    await comments.getByRole('button', { name: 'Enviar comentário' }).click()
    const fastRes = await fast
    expect
      .soft(
        lastCommentSent(fastRes),
        'enviar logo apos digitar mandou o texto antigo/vazio (kanban-row-comments.tsx:221-232)',
      )
      .toContain('Rapido')

    // Edit comment (explicit Salvar since a3b77c331; Esc cancels); Delete (with confirmation).
    await comments.getByRole('button', { name: 'Editar' }).first().click()
    // The editor takes focus after mounting: typing before that goes nowhere.
    await expect(
      comments.getByTestId('kanban-comment-edit-input').getByRole('textbox'),
    ).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' editado')
    const eput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await comments.getByTestId('kanban-comment-edit-save').click()
    await eput
    await expect.soft(comments).toContainText('editado')
    const beforeDel = await comments
      .getByRole('button', { name: 'Excluir' })
      .count()
    const dput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    // Deleting a comment asks for confirmation first; it closes after the PUT.
    await comments.getByRole('button', { name: 'Excluir' }).last().click()
    const confirm = alertDialog(page, 'Excluir comentário?')
    await confirm.getByRole('button', { name: 'Excluir' }).click()
    await dput
    await expect.soft(confirm).toBeHidden()
    await expect
      .soft(comments.getByRole('button', { name: 'Excluir' }))
      .toHaveCount(beforeDel - 1)

    // Quick actions: Members (combobox) -> saves on clicking outside.
    await expect.soft(d.getByTestId('kanban-row-quick-actions')).toBeVisible()
    await d.getByRole('button', { name: 'Membros', exact: true }).click()
    const quick = d.locator('[data-slot="kanban-quick-editor"]')
    await quick.getByRole('combobox').click()
    await quick.getByRole('combobox').fill('Master')
    await page.getByRole('option', { name: /Master E2E/ }).click()
    const mput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await d.getByText('Tarefas', { exact: true }).click()
    expect
      .soft(Object.keys(typed<object>((await mput).request().postDataJSON())))
      .toEqual(['membros'])
    // Now master is a member: "Cancelar inscricao" shows and removes.
    const cancelSub = d.getByRole('button', { name: 'Cancelar inscrição' })
    await expect.soft(cancelSub).toBeVisible()
    const sput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await cancelSub.click()
    await sput
    await expect.soft(cancelSub).toBeHidden()

    // Start / due date through the quick bar (the "Adicionar ao card" aside is gone: it duplicated the bar).
    await d
      .getByTestId('kanban-row-quick-actions')
      .getByRole('button', { name: 'Data de início' })
      .click()
    await quick.getByRole('textbox').fill('05/10/2026')
    const sdput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await d.getByText('Tarefas', { exact: true }).click()
    expect
      .soft(Object.keys(typed<object>((await sdput).request().postDataJSON())))
      .toEqual(['data-de-inicio'])
    await d
      .getByTestId('kanban-row-quick-actions')
      .getByRole('button', { name: 'Data de vencimento' })
      .click()
    await quick.getByRole('textbox').fill('20/10/2026')
    const ddput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await d.getByText('Tarefas', { exact: true }).click()
    expect
      .soft(Object.keys(typed<object>((await ddput).request().postDataJSON())))
      .toEqual(['data-de-vencimento'])
    await expect
      .soft(
        d
          .getByTestId('kanban-row-quick-actions')
          .getByRole('button', { name: 'Data de vencimento' }),
      )
      .toBeVisible()
    await expect
      .soft(d.getByText('Data de vencimento', { exact: true }).first())
      .toBeVisible()

    // Esc in the editor cancels: no save, the editor collapses and the card stays open.
    const escRequests: Array<string> = []
    const onEscRequest = (req: Request): void => {
      escRequests.push(`${req.method()} ${req.url()}`)
    }
    page.on('request', onEscRequest)
    await d
      .getByTestId('kanban-row-quick-actions')
      .getByRole('button', { name: 'Data de vencimento' })
      .click()
    await quick.getByRole('textbox').fill('25/12/2026')
    await page.keyboard.press('Escape')
    await expect.soft(quick).toHaveCount(0)
    await expect.soft(d).toBeVisible()
    await expect.soft(d.getByText('25/12/2026')).toHaveCount(0)
    page.off('request', onEscRequest)
    expect
      .soft(
        escRequests.filter((r) => /^PUT .*\/rows\/[0-9a-f]{24}$/.test(r)),
        'Esc in the editor saved',
      )
      .toEqual([])

    // List through the quick bar: moves the card to another column.
    await d.getByRole('button', { name: 'Lista', exact: true }).click()
    await quick.getByRole('combobox').click()
    await page.getByRole('option', { name: 'Fazendo' }).click()
    const lput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await d.getByText('Tarefas', { exact: true }).click()
    await lput
    await expect
      .soft(
        column(page, 'doing').getByRole('button', { name: `Abrir ${title}` }),
      )
      .toBeVisible()

    // Aside: Lista, Progresso, Criador.
    await expect.soft(d.getByText('Criador')).toBeVisible()
    await expect.soft(d.getByText('Master E2E').first()).toBeVisible()

    // Editable title: Enter saves.
    await d.getByRole('heading').getByRole('button', { name: title }).click()
    const newTitle = cardTitle()
    await d
      .locator('[data-slot="kanban-field-editor"] input')
      .first()
      .fill(newTitle)
    const tiput = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-kanban\/rows\/[0-9a-f]{24}$/,
    )
    await page.keyboard.press('Enter')
    await tiput
    await expect
      .soft(page.getByRole('button', { name: `Abrir ${newTitle}` }))
      .toBeVisible()

    // Duplicate: POST -> "Card duplicado" (the dialog starts showing the copy).
    const dup = waitApi(page, 'POST', /\/tables\/e2e-kanban\/rows$/)
    await d.getByRole('button', { name: 'Duplicar', exact: true }).click()
    const dupRes = await dup
    // On Postgres the POST returns 409 ROW_UNIQUE_VIOLATION: buildPayloadFromRow carries the tasks `_id`
    // (group) and the copy collides with the original group row (kanban-row-dialog.tsx:917-926).
    expect.soft(dupRes.status(), 'duplicar card com tarefas').toBe(201)
    const copies = await duplicatedIds(dupRes)
    extra.push(...copies)
    await expect.soft(toast(page, 'success', 'Card duplicado')).toBeVisible()

    // Delete: AlertDialog (Esc/outside do not close) -> PATCH trash -> "Card excluido".
    const openDel = async (): Promise<void> => {
      await rowDialog(page).getByTestId('kanban-delete-btn').click()
    }
    const a = await exerciseAlertDialog(
      page,
      openDel,
      'Enviar o card para a lixeira?',
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(
          'O card sai do quadro. Dá para restaurá-lo pela lixeira da tabela.',
        ),
      )
      .toBeVisible()
    const trash = waitApi(page, 'PATCH', /\/rows\/[0-9a-f]{24}\/archive$/)
    await a.getByRole('button', { name: 'Excluir' }).click()
    expect((await trash).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'warning', 'Card excluído')).toBeVisible()
    await expect.soft(rowDialog(page)).toBeHidden()
    await restoreOriginalWithoutCopy(page, api, copies, created._id)

    // Visualizar / Editar lead to the record; card buttons ("Início:", "Venc.:", "Editar membros") open the right editor.
    const d2 = await openCard(page, newTitle)
    await d2.getByRole('link', { name: 'Visualizar', exact: true }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/row/${created._id}`))
    await page.goBack()
    await expect(page.getByTestId('table-kanban-view')).toBeVisible({
      timeout: 30_000,
    })
    // Back restores the URL ?rowId= and the card dialog reopens by itself (deep link).
    const d3 = await cardDialogAfterBack(page, newTitle)
    await d3.getByTestId('kanban-edit-btn').click()
    await expect.soft(page).toHaveURL(/\/edit$/)
    await page.goBack()
    await expect(page.getByTestId('table-kanban-view')).toBeVisible({
      timeout: 30_000,
    })
    await closeDeepLinkedCard(page)
    const card = cardByTitle(page, newTitle)
    await card.getByRole('button', { name: /Início:/ }).click()
    await expect
      .soft(
        rowDialog(page)
          .locator('[data-slot="kanban-quick-editor"]')
          .getByText('Data de início'),
      )
      .toBeVisible()
    // Esc cancels the quick editor and keeps the card open
    // (use-kanban-row-outside-click.ts); a second Esc closes the card.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(rowDialog(page)).toBeHidden()
    await card.getByRole('button', { name: /Venc\.:/ }).click()
    await expect
      .soft(
        rowDialog(page)
          .locator('[data-slot="kanban-quick-editor"]')
          .getByText('Data de vencimento'),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(rowDialog(page)).toBeHidden()
    // Card without members: the "Editar membros" button only holds the avatars and ends up 0 px wide
    // (kanban-card.tsx:174-183) — unreachable (finding). Only clicks if it is visible.
    const members = card.getByRole('button', { name: 'Editar membros' })
    await expect
      .soft(members, 'card sem membros: "Editar membros" sem area clicavel')
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
    test.skip(
      !(await members.isVisible()),
      'achado: "Editar membros" sem area clicavel no card sem membros',
    )
    await members.click()
    await expect
      .soft(
        rowDialog(page)
          .locator('[data-slot="kanban-quick-editor"]')
          .getByRole('combobox'),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, 'e2e-kanban', [created._id, ...extra])
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-080 F-KAN-092 F-KAN-085 F-KAN-086 F-KAN-093 F-KAN-094 F-KAN-095
test('VIEW-KANBAN-04a card still loading: "Tarefas ainda carregando"; attachments group and additional fields', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  try {
    // Additional field (TEXT_SHORT) and an extra group without the attachment trio.
    await createField(api, t.slug, {
      name: 'Setor',
      type: 'TEXT_SHORT',
      permissions: {
        list: { kind: 'PUBLIC', group: null },
        form: { kind: 'PUBLIC', group: null },
        detail: { kind: 'PUBLIC', group: null },
      },
    })
    const title = cardTitle()
    const row = await createRow(api, t.slug, { titulo: title, lista: ['todo'] })
    await gotoTable(page, t.slug, 'table-kanban-view')
    // Delayed detail: the partial row (without `tarefas`) stays in the dialog.
    await page.route(
      new RegExp(`/tables/${t.slug}/rows/${row._id}$`),
      async (route) => {
        if (route.request().method() === 'GET')
          await new Promise((r) => setTimeout(r, 4000))
        await route.continue()
      },
    )
    const d = await openCard(page, title)
    await d
      .getByTestId('kanban-row-tasks')
      .getByPlaceholder('Nova tarefa')
      .fill('Cedo')
    await d
      .getByTestId('kanban-row-tasks')
      .getByRole('button', { name: 'Adicionar' })
      .click()
    await expect
      .soft(toast(page, 'error', 'Tarefas ainda carregando'))
      .toBeVisible()
    errors.allow({ kind: 'toast-error', text: /ainda carregando/ })
    await expect
      .soft(
        d
          .getByTestId('kanban-row-comments')
          .getByText('Carregando comentários…'),
      )
      .toBeVisible()
    await typeRich(page, d.getByTestId('kanban-comment-input'), 'Cedo')
    await d.getByRole('button', { name: 'Enviar comentário' }).click()
    await expect
      .soft(toast(page, 'error', 'Comentários ainda carregando'))
      .toBeVisible()
    // `wait`: the delayed GET still holds its handler; a plain unroute let it call `continue` on a
    // route Playwright had already resolved ("Route is already handled").
    await page.unrouteAll({ behavior: 'wait' })
    await expect(
      d
        .getByTestId('kanban-row-comments')
        .getByText('Nenhum comentário ainda. Escreva o primeiro abaixo.'),
    ).toBeVisible({ timeout: 15_000 })

    // Additional fields: label + clickable value -> editor -> saves on clicking outside.
    const extras = d.getByTestId('kanban-row-extra-fields')
    await expect.soft(extras).toContainText('Setor')
    await extras.getByRole('button').first().click()
    await d
      .locator('[data-slot="kanban-field-editor"] input')
      .first()
      .fill('Financeiro')
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/[0-9a-f]{24}$`),
    )
    await d.getByText('Tarefas', { exact: true }).click()
    expect
      .soft((await put).request().postDataJSON())
      .toEqual({ setor: 'Financeiro' })

    // Attachments group (file + author + date): its own editor.
    const g = d.getByTestId('kanban-field-group-editor').first()
    await expect.soft(g).toBeVisible()
    await expect
      .soft(g.getByRole('button', { name: 'Adicionar' }))
      .toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-081 F-KAN-082 F-KAN-083 F-KAN-084
test('VIEW-KANBAN-04b attachments as a FILE field: add, download, remove', async ({
  page,
  errors,
}) => {
  const api = await master()
  // Without the template "anexos" group (locked): the board is born only with the "Anexo" FILE.
  const t = await kanbanScratch(api, [
    { name: 'Anexo', type: 'FILE', multiple: true },
  ])
  try {
    const title = cardTitle()
    await createRow(api, t.slug, {
      nome: title,
      titulo: title,
      lista: ['todo'],
    })
    await gotoTable(page, t.slug, 'table-kanban-view')
    const d = await openCard(page, title)
    const sec = d.locator('[data-slot="kanban-attachments"]')
    await expect(sec.getByText('Anexos', { exact: true })).toBeVisible()
    await expect.soft(sec.getByText('-', { exact: true })).toBeVisible()
    await sec.getByRole('button', { name: 'Adicionar' }).click()
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/[0-9a-f]{24}$`),
      60_000,
    )
    await sec.locator('input[type="file"]').setInputFiles({
      name: 'anexo-e2e.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('anexo e2e'),
    })
    expect.soft((await put).status()).toBeLessThan(300)
    await expect
      .soft(sec.getByRole('link', { name: 'anexo-e2e.txt' }))
      .toBeVisible()
    await expect
      .soft(sec.getByRole('button', { name: 'Baixar anexo-e2e.txt' }))
      .toBeVisible()
    // Thumbnail on the board card.
    await expect.soft(cardByTitle(page, title).getByRole('link')).toHaveCount(1)
    const rm = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/[0-9a-f]{24}$`),
    )
    await sec.getByRole('button', { name: 'Remover anexo' }).click()
    // Removing asks for confirmation (the file leaves the card for good).
    const confirm = page.getByRole('alertdialog', {
      name: 'Remover este arquivo?',
    })
    await confirm.getByRole('button', { name: 'Remover', exact: true }).click()
    await rm
    await expect
      .soft(sec.getByRole('link', { name: 'anexo-e2e.txt' }))
      .toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-KAN-046
test('VIEW-KANBAN-02a extra RELATIONSHIP field fills the empty title of the new card', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  try {
    const alvo = await getTable(api, 'e2e-alvo')
    const name = defined(alvo.fields.find((f) => f.slug === 'nome'))
    await createField(api, t.slug, {
      name: 'Cliente',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: alvo._id, slug: alvo.slug },
        field: { _id: name._id, slug: 'nome' },
        order: 'asc',
      },
      permissions: {
        list: { kind: 'PUBLIC', group: null },
        form: { kind: 'PUBLIC', group: null },
        detail: { kind: 'PUBLIC', group: null },
      },
    })
    await gotoTable(page, t.slug, 'table-kanban-view')
    await column(page, 'todo')
      .getByRole('button', { name: 'Adicionar card' })
      .click()
    const d = page.getByTestId('kanban-create-card-dialog')
    await expect(d.getByText('Campos adicionais')).toBeVisible()
    const combo = d
      .locator('[data-slot="table-row-relationship-field"]', {
        hasText: 'Cliente',
      })
      .getByRole('combobox')
      .first()
    await combo.click()
    await page
      .getByRole('option', { name: /Alvo 1/ })
      .first()
      .click()
    await expect
      .soft(
        d.locator('#titulo'),
        'titulo nao foi preenchido pelo relacionamento',
      )
      .toHaveValue(/Alvo 1/)
    await page.keyboard.press('Escape')
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// Base test (2.15): style switch through the selector and back, on a disposable copy.
test('VIEW-KANBAN-01c switches Kanban -> List -> Kanban through "Exibição" (same URL, F5)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await kanbanClone(api)
  try {
    await createRow(api, t.slug, { titulo: cardTitle(), lista: ['todo'] })
    await gotoTable(page, t.slug, 'table-kanban-view')
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Kanban', style: 'KANBAN' },
      { label: 'Lista', style: 'LIST' },
    )
    await expect.soft(page.locator('[data-slot="kanban-card"]')).toHaveCount(1)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
