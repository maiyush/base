import { ANON, statePath } from './support/actors'
import { archiveWorkspace, createTempWorkspace } from './support/admin'
import { apiAsActor, createField, createTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import { expectScreenSettled } from './support/base-ui'
import { resetRateLimit, uniq } from './support/env'
import { files } from './support/files'
import { mobileChecks } from './support/mobile'
import { defined } from './support/narrow'
import { allowRowNoise, drop, scratch } from './support/rows'
import { allowAnon, setWorkspaceCookie, tempUser } from './support/session'
import { annotateWhen, expect, test } from './support/test'

/**
 * Mobile (docs/USER-FLOWS.md 2.20 MOB-* and X-07; MAP 13.13): `mobile` project (375x812, touch, Android
 * UA). On each screen: no horizontal scroll, touch targets >= 24 px and no collected error.
 */

test.describe('MOB anonymous', () => {
  test.use({ storageState: ANON })

  // covers: F-MOB-009
  test('MOB-01 sign-in, sign-up and password recovery on the phone', async ({
    page,
    errors,
  }) => {
    allowAnon(errors)
    for (const [path, name] of [
      ['/sign-up', 'cadastro'],
      ['/forgot-password', 'recuperar senha'],
      ['/', 'login'],
    ] as const) {
      await page.goto(path)
      await waitHydrated(page)
      await mobileChecks(page, name)
    }
    await expect
      .soft(page.locator('meta[name="viewport"]'))
      .toHaveAttribute('content', 'width=device-width, initial-scale=1')
    const u = await tempUser('mob')
    resetRateLimit()
    await page.getByLabel('E-mail', { exact: true }).fill(u.email)
    await page.getByLabel('Senha', { exact: true }).fill(u.password)
    await page.getByRole('button', { name: 'Entrar' }).tap()
    await expect(page).toHaveURL(/\/tables/, { timeout: 30_000 })
    await mobileChecks(page, 'lista de tabelas apos login')
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('MOB signed in (master)', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-MOB-001 F-IDIOMA-005
  test('MOB-02 sidebar becomes a sheet through sidebar-trigger-btn and navigating closes it', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/profile')
    await waitHydrated(page)
    await expect(
      page.getByRole('button', { name: 'Alternar menu lateral', exact: true }),
    ).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .tap()
    const sheet = page.locator('[data-mobile="true"]').first()
    await expect(sheet).toBeVisible()
    const box = await sheet.boundingBox()
    expect.soft(Math.round(box?.width ?? 0), 'sheet de 18rem').toBe(288)
    const sr = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '[data-mobile="true"] .sr-only, [data-mobile="true"] [data-slot="sheet-title"], [data-mobile="true"] [data-slot="sheet-description"]',
        ),
      ]
        .map((e) => e.textContent?.trim())
        .filter(Boolean),
    )
    annotateWhen(
      sr.some((t) => /Sidebar|Displays the mobile sidebar/.test(t ?? '')),
      {
        type: 'achado-baixa',
        description: `MOB-02: titulo/descricao sr-only da sidebar mobile em ingles: ${sr.join(' / ')}`,
      },
    )
    await mobileChecks(page, 'sidebar aberta')
    await page.getByTestId('sidebar-menu-tabelas').tap()
    await expect(page).toHaveURL(/\/tables/)
    await expect.soft(sheet, 'navegar fecha o sheet').toBeHidden()
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MOB-002 F-MOB-003
  test('MOB-03 list becomes table-card-<i> cards and the filters open in a Sheet', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/tables')
    await waitHydrated(page)
    await expect(page.getByTestId('tables-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect(page.getByTestId('table-card-0')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.locator('table').first(), 'tabela de desktop escondida')
      .toBeHidden()
    await mobileChecks(page, 'lista de tabelas (cartoes)')
    // The card opens through the button stretched over it (the card itself
    // is a `div`, which takes no focus).
    await page
      .getByTestId('table-card-0')
      .locator('button[aria-labelledby]')
      .first()
      .focus()
    await page.keyboard.press('Enter')
    await expect.soft(page).toHaveURL(/\/tables\/[^/?]+/, { timeout: 15_000 })
    // Records: cards and filters in a Sheet.
    await page.goto('/tables/e2e-todos-campos')
    await waitHydrated(page)
    await expect(page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByTestId('table-card-0'))
      .toBeVisible({ timeout: 30_000 })
    const trigger = page.getByRole('button', { name: /^Filtros/ })
    await expect(trigger).toBeVisible()
    await expect.soft(trigger).toContainText('Filtros')
    await trigger.tap()
    const fs = page.getByTestId('filter-sidebar')
    await expect(fs).toBeVisible()
    await expect
      .soft(fs.getByText('Filtros', { exact: true }).first())
      .toBeVisible()
    await mobileChecks(page, 'filtros em sheet')
    await page.keyboard.press('Escape')
    await mobileChecks(page, 'registros (cartoes)')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MOB-008
  test('MOB-04 create and edit a record on the phone (4 types) with upload through setInputFiles', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    const api = await master()
    const t = await scratch(api, 'Mob', [
      { name: 'Texto', type: 'TEXT_SHORT' },
      { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
      { name: 'Longo', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
      { name: 'Arquivo', type: 'FILE' },
    ])
    try {
      await page.goto(`/tables/${t.slug}`)
      await waitHydrated(page)
      await page.getByRole('link', { name: 'Registro', exact: true }).tap()
      const fields = page.getByTestId('create-row-fields')
      await expect(fields).toBeVisible({ timeout: 30_000 })
      await mobileChecks(page, 'form de registro')
      const w = await fields.getByRole('textbox').first().boundingBox()
      expect.soft(w?.width ?? 0, 'campo w-full no mobile').toBeGreaterThan(280)
      await fields
        .getByRole('textbox', { name: /^Nome/ })
        .first()
        .fill('Registro mobile')
      await fields
        .getByRole('textbox', { name: /^Texto/ })
        .first()
        .fill('Texto mobile')
      await fields
        .getByRole('textbox', { name: /^Inteiro/ })
        .first()
        .fill('42')
      await fields
        .getByRole('textbox', { name: /^Longo/ })
        .first()
        .fill('Longo mobile')
      await fields
        .locator('input[type="file"]')
        .first()
        .setInputFiles(files.png())
      await expect
        .soft(fields.getByText(/pequeno\.png/))
        .toBeVisible({ timeout: 30_000 })
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await page.waitForTimeout(1500)
      await page.getByRole('button', { name: 'Salvar', exact: true }).tap()
      await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`), {
        timeout: 30_000,
      })
      await expect
        .soft(page.getByText('Registro mobile').first())
        .toBeVisible({ timeout: 30_000 })
      // Edit.
      await page.getByText('Registro mobile').first().tap()
      await expect(page).toHaveURL(/\/row/, { timeout: 15_000 })
      const edit = page.getByTestId('row-edit-btn')
      expect.soft(errors.unexpected()).toEqual([])
      // The tap may open the record already in the form, without the Editar button on the detail.
      test.skip(
        !(await edit.isVisible().catch(() => false)),
        'o toque abriu o registro sem o botao Editar',
      )
      await edit.tap()
      await expect(
        page
          .getByTestId('create-row-fields')
          .or(page.getByTestId('auto-save-row-form'))
          .first(),
      ).toBeVisible({ timeout: 30_000 })
      await mobileChecks(page, 'edicao de registro')
    } finally {
      await drop(api, t.slug)
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MOB-005 F-MOB-006 F-MOB-007
  test('MOB-05 kanban (touch), calendar in Agenda, document with Indice in a sheet and forum', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    // Kanban: drag by touch.
    await page.goto('/tables/e2e-kanban')
    await waitHydrated(page)
    const card = page.locator('[data-slot="kanban-card"]').first()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await mobileChecks(page, 'kanban')
    // The card is already visible (above): it has a box.
    const b = defined(await card.boundingBox(), 'caixa do cartao do kanban')
    const puts: Array<string> = []
    page.on('request', (r) => {
      if (['PUT', 'PATCH'].includes(r.method()) && /\/rows\//.test(r.url()))
        puts.push(r.url())
    })
    await page.touchscreen.tap(b.x + b.width / 2, b.y + 10)
    await page.keyboard.press('Escape').catch(() => null)
    test.info().annotations.push({
      type: 'observacao',
      description:
        'MOB-05: o Playwright nao simula arrasto por toque longo (touchscreen so tem tap); arrastar card no celular fica registrado como "so mouse" (dnd-kit com PointerSensor).',
    })
    // Calendar: Agenda by default on mobile.
    await page.goto('/tables/e2e-calendario')
    await waitHydrated(page)
    await expect(page.getByTestId('table-calendar-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByTestId('calendar-agenda-view'),
        'Agenda e o modo padrao no mobile',
      )
      .toBeVisible({ timeout: 15_000 })
    await mobileChecks(page, 'calendario')
    // Document: "Indice" button opens a Sheet.
    await page.goto('/tables/e2e-documento')
    await waitHydrated(page)
    await expect(page.getByTestId('table-document-view')).toBeVisible({
      timeout: 30_000,
    })
    const indice = page.getByRole('button', { name: /Índice/ }).first()
    await expect(indice).toBeVisible()
    await indice.tap()
    await expect
      .soft(page.getByRole('dialog').first(), 'indice em sheet')
      .toBeVisible()
    await expect
      .soft(page.getByText('Navegue pelas seções do documento.'))
      .toBeAttached()
    await page.keyboard.press('Escape')
    await mobileChecks(page, 'documento')
    // Forum: composer at the bottom and channels collapsed.
    await page.evaluate(() =>
      localStorage.setItem('lowcodejs:forum-composer:v1', 'side'),
    )
    await page.goto('/tables/e2e-forum')
    await waitHydrated(page)
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    await mobileChecks(page, 'forum')
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:forum-composer:v1'),
        ),
        'mobile nao apaga a preferencia side',
      )
      .toBe('side')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MOB-004
  test('MOB-06 chat in the "Assistente IA" Sheet (AI enabled only in a disposable workspace)', async ({
    page,
    context,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    const M = await apiAsActor('master')
    const ws = await createTempWorkspace(M, 'e2e-mchat')
    const W = await apiAsActor('master', ws.slug)
    try {
      await ok(
        await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: true } }),
      )
      const tb = await createTable(W, uniq('Chat Mob ').slice(0, 40))
      await createField(W, tb.slug, {
        name: 'Titulo',
        type: 'TEXT_SHORT',
        permissions: {
          list: { kind: 'PUBLIC', group: null },
          form: { kind: 'PUBLIC', group: null },
          detail: { kind: 'PUBLIC', group: null },
        },
      })
      await setWorkspaceCookie(context, ws.slug)
      await page.goto('/tables')
      await waitHydrated(page)
      // Below `sm` the Assistant sits behind the action bar "Mais" (T2.5).
      await page.getByTestId('list-shell-more-btn').tap()
      const trigger = page.getByRole('button', {
        name: 'Assistente',
        exact: true,
      })
      await expect(trigger).toBeVisible({ timeout: 30_000 })
      await expect.soft(trigger).toContainText('Assistente')
      await trigger.tap()
      const sheet = page.getByTestId('chat-sidebar')
      await expect(sheet).toBeVisible()
      await expect
        .soft(page.getByRole('dialog', { name: 'Assistente IA' }))
        .toBeVisible()
      await mobileChecks(page, 'chat em sheet')
      await page.keyboard.press('Escape')
      await expect.soft(sheet).toBeHidden()
    } finally {
      await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: false } }).catch(
        () => null,
      )
      await W.dispose()
      await archiveWorkspace(M, ws._id)
      await M.dispose()
      await setWorkspaceCookie(context, 'ambiente-e2e')
    }
    errors.allow({
      kind: 'console',
      text: /socket|WebSocket|AI_NOT_CONFIGURED/i,
    })
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('MOB-07 dialogs and alert dialogs fit on screen and the virtual keyboard does not hide the submit button', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.setViewportSize({ width: 375, height: 500 })
    await page.goto('/workspaces')
    await waitHydrated(page)
    await page.getByTestId('workspace-create-trigger').tap()
    const dlg = page.getByRole('dialog')
    await expect(dlg).toBeVisible()
    const box = await dlg.boundingBox()
    expect
      .soft(
        (box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 999) <= 375,
        'dialog cabe na largura',
      )
      .toBe(true)
    await dlg.getByRole('textbox').first().tap()
    const submit = dlg.getByRole('button', { name: /Criar|Salvar/ }).last()
    await submit.scrollIntoViewIfNeeded()
    await expect
      .soft(submit, 'botao de enviar alcancavel com o teclado virtual (500 px)')
      .toBeInViewport()
    await page.keyboard.press('Escape')
    // AlertDialog: sign out of the account.
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .tap()
    await page.getByTestId('sidebar-logout-btn').tap()
    const ad = page.getByRole('alertdialog')
    await expect(ad).toBeVisible()
    const ab = await ad.boundingBox()
    expect
      .soft(
        (ab?.y ?? -1) >= 0 && (ab?.y ?? 0) + (ab?.height ?? 999) <= 500,
        'alert dialog cabe na altura',
      )
      .toBe(true)
    await ad.getByRole('button', { name: 'Cancelar' }).tap()
    await expect.soft(ad).toBeHidden()
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('X-07 mobile sweep: no horizontal scroll nor cut-off content on the visited screens', async ({
    page,
    errors,
  }) => {
    test.setTimeout(300_000)
    allowRowNoise(errors)
    const screens = [
      '/tables',
      '/tables/e2e-alvo',
      '/tables/e2e-galeria',
      '/tables/e2e-card',
      '/tables/e2e-mosaico',
      '/tables/e2e-gantt',
      '/users',
      '/users/new',
      '/groups',
      '/menus',
      '/menus/new',
      '/settings',
      '/profile',
      '/notifications',
      '/workspaces',
      '/extensions',
      '/tools',
      '/logs',
      '/tables/new',
      '/tables/new/blank',
    ]
    const widths: Array<[string, number]> = []
    for (const path of screens) {
      await page.goto(path)
      await waitHydrated(page)
      await expectScreenSettled(page, path)
      const w = await page.evaluate(() => document.documentElement.scrollWidth)
      widths.push([path, w])
      expect.soft(w, `${path}: sem rolagem horizontal`).toBeLessThanOrEqual(375)
    }
    const offenders = widths
      .filter(([, w]) => w > 375)
      .map(([path, w]) => `${path}: scrollWidth ${w}`)
    await test.info().attach('x07.txt', {
      body: offenders.join('\n') || '(nenhuma)',
      contentType: 'text/plain',
    })
    expect.soft(errors.unexpected()).toEqual([])
  })
})
