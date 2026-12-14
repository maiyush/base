import { statePath } from './support/actors'
import {
  createField,
  createRow,
  getTable,
  listRows,
  master,
  ok,
} from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  countRequests,
  exerciseAlertDialog,
  exerciseDialogClose,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { uniq } from './support/env'
import { defined, typed } from './support/narrow'
import { PUB3 } from './support/rows'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  allowViewNoise,
  calendarClone,
  createdWithoutReminder,
  dropRows,
  evTitle,
  goMonth,
  gotoTable,
  openTableFromMenu,
  roundTripStyle,
  sp,
} from './support/views'

/**
 * VIEW-CALENDAR-01..02 (docs/USER-FLOWS.md 2.15) — calendar (`TVW/table-calendar-view.tsx`,
 * `-components/calendar/*`, `lib/calendar-helpers.ts`). The browser runs in America/Sao_Paulo
 * (playwright.config). `titulo` is ALPHA_NUMERIC: the created events are `Evento<uniq>`.
 * Navigation by fixed dates (November/2026) so as not to depend on "today".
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

const SLUG = 'e2e-calendario'

test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VC ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VC ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-VIEW-008 F-TV-025 F-CAL-001 F-CAL-002 F-CAL-003 F-CAL-006 F-CAL-007 F-CAL-008 F-CAL-009 F-CAL-010 F-CAL-011
// covers: F-CAL-012 F-CAL-013 F-CAL-014 F-CAL-015 F-CAL-016 F-CAL-017 F-CAL-018 F-CAL-019 F-CAL-020 F-CAL-021 F-CAL-022
// covers: F-CAL-023 F-CAL-024 F-CAL-025 F-CAL-026
test('VIEW-CALENDAR-01 Agenda/Month/Week modes, navigation, period popover, events on the right day/hour', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await calendarClone(api)
  try {
    // 4 events on the same day (11/15) + 1 that spans three days (18 -> 11/20 10:00).
    const titles = [evTitle(), evTitle(), evTitle(), evTitle()]
    for (const [i, title] of titles.entries())
      await createRow(api, t.slug, {
        titulo: title,
        'data-inicio': sp('2026-11-15', `${String(8 + i).padStart(2, '0')}:00`),
        'data-termino': sp(
          '2026-11-15',
          `${String(8 + i).padStart(2, '0')}:30`,
        ),
      })
    const multi = evTitle()
    await createRow(api, t.slug, {
      titulo: multi,
      'data-inicio': sp('2026-11-18', '09:00'),
      'data-termino': sp('2026-11-20', '10:00'),
    })

    // Fixture opened from the menu: Week by default; band with the table name.
    await page.route(
      /\/tables\/e2e-calendario\/rows\/paginated/,
      async (route) => {
        await new Promise((r) => setTimeout(r, 1200))
        await route.continue()
      },
    )
    await openTableFromMenu(page, 'E2E Calendario')
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible()
    await expect(page.getByTestId('table-calendar-view')).toBeVisible({
      timeout: 30_000,
    })
    await page.unroute(/\/tables\/e2e-calendario\/rows\/paginated/)
    await expect.soft(page.getByTestId('calendar-week-view')).toBeVisible()
    await expect
      .soft(page.getByTestId('table-calendar-view'))
      .toContainText('E2E Calendario')
    await expect
      .soft(page.getByTestId('table-calendar-view'))
      .toContainText('clique em um agendamento para editar')
    await expect.soft(page.getByTestId('pagination')).toHaveCount(0)
    await a11y('view-calendar')

    // Disposable: week of 11/16/2026 (Monday) through the "Selecionar semana" popover.
    await gotoTable(page, t.slug, 'table-calendar-view')
    const week = page.getByTestId('calendar-week-view')
    await expect(week).toBeVisible()
    await expect.soft(week.getByText('Dia Inteiro')).toBeVisible()
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /de .+ \d{4}$/ })
      .click()
    await expect.soft(page.getByText('Selecionar semana')).toBeVisible()
    await expect
      .soft(page.getByText('Escolha uma semana do ano.'))
      .toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(page.getByText('Selecionar semana')).toBeHidden()
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /de .+ \d{4}$/ })
      .click()
    await page.locator('input[type="week"]').fill('2026-W47')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText(/16 de nov\.? 2026/i)
    // Multi-day event on the "Dia Inteiro" row (includes the end day, 11/20).
    await expect
      .soft(week.getByRole('button', { name: multi }).first())
      .toBeVisible()
    // Previous week: the 4 events 08:00..11:00 on the 15th (Sunday) with the range in the title.
    await page.getByRole('button', { name: 'Período anterior' }).click()
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText(/09 de nov\.? 2026/i)
    await expect
      .soft(week.locator(`button[title^="${titles[0]} • 08:00 - 08:30"]`))
      .toBeVisible()
    await page.getByRole('button', { name: 'Próximo período' }).click()

    // Month: 11/15 with 4 events -> 3 + "+1 mais" (text, not clickable); 11/20 with "Continua".
    await goMonth(page, '2026-11')
    const month = page.getByTestId('calendar-month-view')
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText(/novembro de 2026/i)
    await expect.soft(month.getByText('+1 mais')).toBeVisible()
    await expect
      .soft(
        month.getByRole('button', { name: '+1 mais' }),
        '"+N mais" nao e clicavel: 4o evento inacessivel no modo mes (calendar-month-view.tsx:119-122)',
      )
      .toHaveCount(1)
    await expect
      .soft(month.getByRole('button', { name: new RegExp(multi) }))
      .toHaveCount(3)
    await expect
      .soft(month.getByRole('button', { name: /Continua/ }).first())
      .toBeVisible()
    // Month popover: "Selecionar mes e ano"; an invalid value does not apply.
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /de \d{4}$/ })
      .click()
    await expect.soft(page.getByText('Selecionar mês e ano')).toBeVisible()
    await page.locator('input[type="month"]').fill('')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect
      .soft(
        page.getByText('Selecionar mês e ano'),
        'valor invalido fechou o popover',
      )
      .toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    // Next/previous: +-1 month.
    await page.getByRole('button', { name: 'Próximo período' }).click()
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText(/dezembro de 2026/i)
    await page.getByRole('button', { name: 'Período anterior' }).click()
    // Clicking the month event opens the edit.
    await month
      .getByRole('button', { name: new RegExp(defined(titles[0])) })
      .click()
    await expect
      .soft(page.getByTestId('calendar-event-dialog'))
      .toContainText('Editar agendamento')
    await page.keyboard.press('Escape')

    // Agenda: lists ALL the events, with Data:.
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /Agenda/ })
      .click()
    const agenda = page.getByTestId('calendar-agenda-view')
    await expect(agenda).toBeVisible()
    await expect
      .soft(
        agenda.getByRole('button', { name: new RegExp(defined(titles[3])) }),
      )
      .toContainText('Data:')
    await expect
      .soft(agenda.getByText(/15\/11\/2026, 11:00 - 11:30/))
      .toBeVisible()
    // The agenda has no period: its own label and no Hoje/previous/next.
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText('Todos os agendamentos')
    await expect
      .soft(page.getByRole('button', { name: 'Hoje', exact: true }))
      .toHaveCount(0)

    // Hoje goes back to the current date (in Month mode).
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: 'Mês' })
      .click()
    await page.getByRole('button', { name: 'Hoje', exact: true }).click()
    const now = new Date().toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Sao_Paulo',
    })
    await expect
      .soft(page.getByTestId('calendar-toolbar'))
      .toContainText(new RegExp(now.replace(' de ', ' de '), 'i'))
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CAL-004 F-CAL-005
test('VIEW-CALENDAR-01a without an end field: required fields warning; ?rowId= deep link opens the edit; mobile opens in Agenda', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await calendarClone(api)
  try {
    const title = evTitle()
    const row = await createRow(api, t.slug, {
      titulo: title,
      'data-inicio': sp('2026-11-10', '10:00'),
      'data-termino': sp('2026-11-10', '11:00'),
    })
    await gotoTable(page, t.slug, 'table-calendar-view', `?rowId=${row._id}`)
    const d = page.getByTestId('calendar-event-dialog')
    await expect(d).toBeVisible()
    await expect.soft(d.getByLabel('Título')).toHaveValue(title)
    await page.keyboard.press('Escape')

    // Mobile: the default mode becomes Agenda.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(page.getByTestId('calendar-agenda-view'))
      .toBeVisible({ timeout: 30_000 })
    await page.setViewportSize({ width: 1440, height: 900 })

    // Without `data-termino`: warning and no "Novo agendamento".
    const doc = await getTable(api, t.slug)
    const end = defined(doc.fields.find((f) => f.slug === 'data-termino'))
    await ok(await api.patch(`/tables/${t.slug}/fields/${end._id}/archive`))
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(
        page.getByText(
          /Campos obrigatórios do template Calendário não encontrados/,
        ),
      )
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByRole('button', { name: 'Novo agendamento' }))
      .toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CAL-027 F-CAL-028 F-CAL-029 F-CAL-030 F-CAL-031 F-CAL-032 F-CAL-033 F-CAL-034 F-CAL-035 F-CAL-036 F-CAL-037
// covers: F-CAL-038 F-CAL-039 F-CAL-040 F-CAL-041 F-CAL-042 F-CAL-043 F-CAL-044 F-CAL-045
test('VIEW-CALENDAR-02 form routes/_private/tables/$slug/-components/calendar/calendar-event-dialog.tsx: create, edit, delete event', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const created: Array<string> = []
  // The calendar template has no field outside the layout, so "Campos adicionais" never
  // showed on e2e-calendario: the test creates one and deletes it at the end.
  const extra = await createField(api, SLUG, {
    name: uniq('Local ').slice(0, 30),
    type: 'TEXT_SHORT',
    permissions: PUB3,
  })
  try {
    await gotoTable(page, SLUG, 'table-calendar-view')
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /Agenda/ })
      .click()
    const open = async (): Promise<void> => {
      await page
        .getByRole('button', { name: 'Novo agendamento' })
        .first()
        .click()
    }
    await exerciseDialogClose(page, open, 'Novo agendamento')
    await open()
    const d = page.getByTestId('calendar-event-dialog')
    await expect(d).toBeVisible()
    await expect.soft(d.getByText('Crie um registro na agenda.')).toBeVisible()
    await a11y('calendar-novo')
    await expect.soft(d.getByLabel('Título')).toBeFocused()
    // Start suggested at a round time (:00 or :30) and one hour long.
    await expect.soft(d.getByLabel('Início')).toHaveValue(/T\d{2}:(00|30)$/)
    // No title: the error shows on the field itself on submit.
    await d.getByTestId('calendar-event-submit-btn').click()
    await expect.soft(d.getByText('Informe o título')).toBeVisible()

    // End before start.
    const title = evTitle()
    await d.getByLabel('Título').fill(title)
    await d.getByLabel('Início').fill('2026-11-12T14:00')
    await d.getByLabel('Término').fill('2026-11-12T13:00')
    await d.getByTestId('calendar-event-submit-btn').click()
    await expect
      .soft(d.getByText('O término deve ser depois do início'))
      .toBeVisible()
    await d.getByLabel('Término').fill('2026-11-12T15:00')

    // Color, description, participants, reminders (incomplete -> warning; delete; add).
    await d.getByLabel('Cor').click()
    await page.getByRole('option', { name: 'Verde' }).click()
    await expect.soft(d.getByLabel('Cor')).toContainText('Verde')
    await d.getByLabel('Descrição').fill('Agendamento E2E')
    const participants = d
      .locator('[data-testid="table-row-user-select"]')
      .getByRole('combobox')
      .first()
    await participants.click()
    await participants.fill('Registered')
    await page.getByRole('option', { name: /Registered E2E/ }).click()
    await d.getByLabel('Título').click()
    await d.getByRole('button', { name: 'Adicionar' }).click()
    await expect.soft(d.getByText('Notificar')).toBeVisible()
    await d.getByRole('textbox', { name: 'Quantidade do lembrete' }).fill('')
    await expect
      .soft(d.getByText('Preencha ou remova os lembretes incompletos.'))
      .toBeVisible()
    await d.getByRole('button', { name: 'Excluir lembrete' }).click()
    await expect.soft(d.getByText('Notificar')).toHaveCount(0)
    await d.getByRole('button', { name: 'Adicionar' }).click()
    await d.getByRole('textbox', { name: 'Quantidade do lembrete' }).fill('15')
    await expect.soft(d.getByText('Campos adicionais')).toBeVisible()

    // Invalid: the server rejects (422) -> toast and the dialog stays open. The ALPHA_NUMERIC title
    // format has no regex on the record (payload-validator.service.ts: "free text"), so
    // the rejection is simulated; the 422 the spec saw before came from the reminder (FE-084, already fixed).
    errors.allow({
      kind: 'http',
      status: 422,
      url: /\/tables\/e2e-calendario\/rows$/,
    })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar agendamento/ })
    const rows422 = (u: URL): boolean =>
      /\/tables\/e2e-calendario\/rows$/.test(u.pathname)
    await page.route(rows422, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      await route.fulfill({
        status: 422,
        json: {
          message: 'Requisição inválida',
          status: 422,
          code: 'VALIDATION_ERROR',
          errors: { titulo: 'Valor inválido' },
        },
      })
    })
    const bad = waitApi(page, 'POST', /\/tables\/e2e-calendario\/rows$/)
    await d.getByTestId('calendar-event-submit-btn').click()
    expect.soft((await bad).status()).toBe(422)
    await expect
      .soft(toast(page, 'error', 'Erro ao criar agendamento'))
      .toBeVisible()
    await expect.soft(d).toBeVisible()
    await page.unroute(rows422)

    // Valid: POST with the calendar payload; enters the agenda without F5. The 422 flagged Titulo, and the
    // server error only clears when the field changes: fixes it like someone retyping.
    await d.getByLabel('Título').fill('')
    await d.getByLabel('Título').fill(title)
    const post = waitApi(page, 'POST', /\/tables\/e2e-calendario\/rows$/)
    await d.getByTestId('calendar-event-submit-btn').click()
    const first = await post
    expect
      .soft(
        first.status(),
        'valido com lembrete: 422 "lembrete: Deve ser uma lista de objetos" (payload do grupo lembrete)',
      )
      .toBe(201)
    const res = await createdWithoutReminder(page, d, first)
    created.push(typed<{ _id: string }>(await res.json())._id)
    const body = typed<Record<string, unknown>>(res.request().postDataJSON())
    expect.soft(body.titulo).toBe(title)
    expect.soft(body['data-inicio']).toBe(sp('2026-11-12', '14:00'))
    expect.soft(body['data-termino']).toBe(sp('2026-11-12', '15:00'))
    expect.soft(body.cor).toEqual(['verde'])
    await expect
      .soft(toast(page, 'success', 'Agendamento criado com sucesso'))
      .toBeVisible()
    const agenda = page.getByTestId('calendar-agenda-view')
    const item = agenda.getByRole('button', { name: new RegExp(title) })
    await expect(item).toBeVisible()
    await expect.soft(item).toContainText('12/11/2026, 14:00 - 15:00')
    await expect.soft(item).toContainText('Registered E2E')

    // Edit: change time -> Save -> PUT; the position changes without F5.
    await exerciseDialogClose(page, () => item.click(), 'Editar agendamento')
    await item.click()
    await expect.soft(d).toContainText('Editar agendamento')
    await expect
      .soft(d.getByText('Atualize os dados do registro na agenda selecionado.'))
      .toBeVisible()
    await d.getByLabel('Início').fill('2026-11-13T09:00')
    await d.getByLabel('Término').fill('2026-11-13T10:30')
    const put = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-calendario\/rows\/[0-9a-f]{24}$/,
    )
    await d.getByTestId('calendar-event-submit-btn').click()
    expect.soft((await put).status()).toBeLessThan(300)
    await expect
      .soft(toast(page, 'success', /atualizado com sucesso/))
      .toBeVisible()
    await expect.soft(item).toContainText('13/11/2026, 09:00 - 10:30')
    await page.reload()
    await waitHydrated(page)
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /Agenda/ })
      .click()
    await expect
      .soft(
        page
          .getByTestId('calendar-agenda-view')
          .getByRole('button', { name: new RegExp(title) }),
      )
      .toContainText('13/11/2026, 09:00 - 10:30')

    // Open record.
    await page
      .getByTestId('calendar-agenda-view')
      .getByRole('button', { name: new RegExp(title) })
      .click()
    await d.getByRole('button', { name: 'Abrir registro' }).click()
    await expect.soft(page).toHaveURL(new RegExp(`/row/${created[0]}`))
    // Waits for the record route to render: a Back before it canceled the navigation midway.
    await expect(page.getByTestId('row-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await page.goBack()
    await expect(page.getByTestId('table-calendar-view')).toBeVisible({
      timeout: 30_000,
    })

    // Delete: AlertDialog; double click on "Excluir agendamento" must not send two DELETEs.
    await page
      .getByTestId('calendar-toolbar')
      .getByRole('button', { name: /Agenda/ })
      .click()
    await page
      .getByTestId('calendar-agenda-view')
      .getByRole('button', { name: new RegExp(title) })
      .click()
    const openDel = async (): Promise<void> => {
      await d.getByRole('button', { name: 'Excluir', exact: true }).click()
    }
    const a = await exerciseAlertDialog(page, openDel, `Excluir "${title}"?`, {
      leaveOpen: true,
    })
    await expect
      .soft(
        a.getByText(
          'O agendamento sai do calendário. Essa ação não pode ser desfeita.',
        ),
      )
      .toBeVisible()
    const dels = countRequests(
      page,
      'DELETE',
      /\/tables\/e2e-calendario\/rows\/[0-9a-f]{24}$/,
    )
    errors.allow({
      kind: 'http',
      status: 404,
      url: /\/tables\/e2e-calendario\/rows\//,
    })
    await a.getByTestId('calendar-delete-btn').dblclick()
    await expect
      .soft(toast(page, 'success', /excluído com sucesso/))
      .toBeVisible()
    // The success toast comes after the response: a second DELETE would already be on the wire.
    expect
      .soft(
        dels(),
        'duplo clique em excluir mandou mais de um DELETE (table-calendar-view.tsx:365)',
      )
      .toBe(1)
    await expect
      .soft(
        page
          .getByTestId('calendar-agenda-view')
          .getByRole('button', { name: new RegExp(title) }),
      )
      .toHaveCount(0)
    expect
      .soft(
        (await listRows(api, SLUG)).data.some((r) => r._id === created[0]),
        'DELETE nao e definitivo',
      )
      .toBe(false)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, SLUG, created)
    await api
      .patch(`/tables/${SLUG}/fields/${extra._id}/archive`)
      .catch(() => null)
    await api.delete(`/tables/${SLUG}/fields/${extra._id}`).catch(() => null)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('VIEW-CALENDAR-01b switches Calendar -> List -> Calendar through "Exibição" (same URL, F5)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await calendarClone(api)
  try {
    await gotoTable(page, t.slug, 'table-calendar-view')
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Calendário', style: 'CALENDAR' },
      { label: 'Lista', style: 'LIST' },
    )
    await expect.soft(page.getByTestId('calendar-week-view')).toBeVisible()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
