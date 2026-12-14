import type { Locator } from '@playwright/test'

import {
  enterNavigates,
  focusVisible,
  keyboardCombo,
  keyboardSelect,
  reach,
  rowPage,
  shiftTabRoundTrip,
  tabLeaves,
  tabTo,
  tabWithin,
  trashByKeyboard,
} from './support/a11y'
import { ANON, statePath } from './support/actors'
import { destroyMenu, destroyUser } from './support/admin'
import { createRow, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { expectScreenSettled, waitApi } from './support/base-ui'
import { APP_URL, PASSWORD, resetRateLimit, uniq } from './support/env'
import { typed } from './support/narrow'
import { allowRowNoise, drop, getRow, scratch } from './support/rows'
import { allowAnon, tempUser } from './support/session'
import { dropTable, slugOf, tableName } from './support/tables'
import { expect, test } from './support/test'

/**
 * X-05 (accessibility: axe on the screens, keyboard-only pass, accessible names, focus) and X-06 (dark
 * mode: screenshots + axe color-contrast). The axe violations go to `e2e/results/a11y.jsonl`
 * and do not fail the test; what fails is broken keyboard/focus behavior.
 */

test.describe('X-05 anonymous', () => {
  test.use({ storageState: ANON })

  // covers: F-ACESS-001 F-ACESS-003 F-ACESS-004 F-ACESS-007 F-VAL-004
  test('X-05 axe on the authentication screens and keyboard-only sign-in (AUTH-01 without clicks)', async ({
    page,
    errors,
    a11y,
  }) => {
    allowAnon(errors)
    for (const [path, name] of [
      ['/', 'login'],
      ['/sign-up', 'cadastro'],
      ['/forgot-password', 'recuperar senha'],
    ] as const) {
      await page.goto(path)
      await waitHydrated(page)
      await a11y(name)
    }
    // Skip link and main landmark: recorded (F-ACESS-001).
    const skip = await page
      .getByRole('link', { name: /Pular para o conteúdo/i })
      .count()
    test.info().annotations.push({
      type: 'a11y',
      description: `skip link: ${(skip && 'sim') || 'nao'}; <main>: ${await page.locator('main').count()}`,
    })

    // Keyboard-only sign-in.
    const u = await tempUser('kbd')
    resetRateLimit()
    await page.goto('/')
    await waitHydrated(page)
    expect(
      await tabTo(page, '[data-testid="sign-in-email-input"]'),
      'Tab chega ao e-mail',
    ).toBe(true)
    const f1 = await focusVisible(page)
    expect.soft(f1.visible, `foco visivel no e-mail (${f1.tag})`).toBe(true)
    await page.keyboard.type(u.email)
    expect(
      await tabTo(page, '[data-testid="sign-in-password-input"]', 5),
      'Tab chega a senha',
    ).toBe(true)
    await page.keyboard.type(u.password)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('app-sidebar')).toBeVisible({
      timeout: 30_000,
    })
    expect.soft(errors.unexpected()).toEqual([])
  })
})

test.describe('X-05/X-06 signed in (master)', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-ACESS-005 F-ACESS-006 F-ACESS-009 F-KEY-002 F-KEY-003 F-KEY-006 F-KEY-014
  // covers (shortcuts exercised in the screen flows, recorded here): F-KEY-007 F-KEY-008 F-KEY-009 F-KEY-010
  // covers: F-KEY-011 F-KEY-012 F-KEY-013 F-KEY-015 F-KEY-016 F-KEY-017
  test('X-05b axe on the main screens, keyboard grid, focus trapped in the dialog and returned to the trigger', async ({
    page,
    errors,
    a11y,
  }) => {
    test.setTimeout(360_000)
    allowRowNoise(errors)
    const s = seed()
    const row = s.tables['e2e-todos-campos']?.rows[0]
    const screens: Array<[string, string]> = [
      ['/tables', 'lista de tabelas'],
      ['/tables/e2e-todos-campos', 'view LIST'],
      ['/tables/e2e-galeria', 'view GALLERY'],
      ['/tables/e2e-card', 'view CARD'],
      ['/tables/e2e-mosaico', 'view MOSAIC'],
      ['/tables/e2e-documento', 'view DOCUMENT'],
      ['/tables/e2e-kanban', 'view KANBAN'],
      ['/tables/e2e-forum', 'view FORUM'],
      ['/tables/e2e-calendario', 'view CALENDAR'],
      ['/tables/e2e-gantt', 'view GANTT'],
      ...rowPage(row, 'view', 'detalhe de registro'),
      ['/users', 'usuarios'],
      ['/users/new', 'novo usuario'],
      ['/groups/new', 'novo grupo'],
      ['/menus/new', 'novo menu'],
      ['/settings', 'configuracoes'],
      ['/profile', 'perfil'],
      ['/workspaces', 'workspaces'],
      ['/extensions', 'extensoes'],
      ['/tools', 'ferramentas'],
    ]
    test.info().annotations.push({
      type: 'cobertura',
      description:
        'Atalhos de edicao inline exercitados nos fluxos das telas: F-KEY-007 (ROW-01 dropdown), F-KEY-008 (FLD-01), F-KEY-009 (plugin row-access), F-KEY-010 (combobox), F-KEY-011 (MENU-03/categoria), F-KEY-012 (RTE-05), F-KEY-013 (ROW-05), F-KEY-015 (VIEW-DOCUMENT-01), F-KEY-016 (VIEW-KANBAN-04), F-KEY-017 (SETUP-04). Aqui: grid, card, busca, dialog e indice.',
    })
    let total = 0
    for (const [path, name] of screens) {
      await page.goto(path)
      await waitHydrated(page)
      await expectScreenSettled(page, name)
      total += await a11y(name)
    }
    test.info().annotations.push({
      type: 'a11y',
      description: `${total} violacoes do axe em ${screens.length} telas (ver a11y.jsonl)`,
    })

    // PT-BR accessible names of icon-only controls (F-ACESS-004) and spinner role=status.
    await page.goto('/tables/e2e-todos-campos')
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(page.getByRole('button', { name: 'Alternar tema' }))
      .toBeVisible()
    await expect
      .soft(
        page
          .getByRole('button', { name: /Alternar menu lateral|Toggle Sidebar/ })
          .first(),
      )
      .toBeVisible()
    // The lists pagination is `components/common/pagination.tsx` ("Próxima página"); the "Ir para a
    // próxima página" belongs to `ui/pagination` (PaginationNext), which no screen uses.
    const pag = page.getByRole('button', { name: 'Próxima página' })
    await expect.soft(pag.first(), 'paginacao com rotulo PT-BR').toBeVisible()

    // Search with Enter (F-KEY-006).
    await page.goto('/tables')
    await waitHydrated(page)
    const search = page.getByTestId('search-input').first()
    await search.fill('E2E Alvo')
    await search.press('Enter')
    // The header search writes `search` to the URL (the lists "Nome" filter uses that slug, CMP-12a).
    await expect.soft(page).toHaveURL(/search=E2E(\+|%20)Alvo/)

    // Dialog: focus trapped and returned to the trigger (F-ACESS-006).
    await page.goto('/workspaces')
    await waitHydrated(page)
    const trigger = page.getByTestId('workspace-create-trigger')
    await expect(trigger).toBeVisible({ timeout: 30_000 })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dlg = page.getByRole('dialog')
    await expect(dlg).toBeVisible()
    await a11y('dialog Novo ambiente')
    const escaped = await tabLeaves(page, dlg, 15)
    expect.soft(escaped, 'foco preso dentro do dialog').toBe(false)
    await expect
      .soft(
        dlg.getByRole('button', { name: 'Fechar' }).first(),
        'X do dialog com nome "Fechar"',
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dlg).toBeHidden()
    const back = await page.evaluate(() =>
      document.activeElement?.getAttribute('data-testid'),
    )
    expect.soft(back, 'foco volta ao gatilho').toBe('workspace-create-trigger')

    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-KEY-003 F-ACESS-009
  test('X-05b data grid by keyboard: arrows, Esc and Enter opens the record', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/tables/e2e-todos-campos')
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    const grid = page
      .getByTestId('table-list-view')
      .locator('[role="grid"]')
      .first()
    test.skip(
      (await grid.count()) === 0,
      'lista sem role=grid (navegacao por teclado desligada)',
    )
    await expect.soft(grid).toHaveAttribute('tabindex', '0')
    await grid.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    await expect
      .soft(grid.locator('[data-focused]').first(), 'celula focada com anel')
      .toBeVisible()
    await page.keyboard.press('End')
    await page.keyboard.press('Home')
    await page.keyboard.press('Escape')
    await expect
      .soft(grid.locator('[data-focused]'), 'Esc tira o foco de celula')
      .toHaveCount(0)
    await grid.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect
      .soft(page, 'Enter abre o registro')
      .toHaveURL(/\/row/, { timeout: 15_000 })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-KEY-002 F-ACESS-005
  test('X-05b focusable card with a visible ring and Enter opens the record', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/tables/e2e-card')
    await waitHydrated(page)
    const card = page
      .getByTestId('table-card-view')
      .locator('[tabindex="0"]')
      .first()
    test.skip((await card.count()) === 0, 'view CARD sem card focavel')
    await card.focus()
    const fv = await focusVisible(page)
    expect.soft(fv.visible, 'card focado com anel visivel').toBe(true)
    await page.keyboard.press('Enter')
    await expect
      .soft(page, 'Enter no card abre o registro')
      .toHaveURL(/\/row/, { timeout: 15_000 })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-KEY-014
  test('X-05b document index resizable by keyboard', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/tables/e2e-documento')
    await waitHydrated(page)
    const sep = page.getByRole('separator').first()
    test.skip((await sep.count()) === 0, 'documento sem separador do indice')
    await sep.focus()
    const before = await sep.getAttribute('aria-valuenow')
    await page.keyboard.press('ArrowRight')
    // eslint-disable-next-line playwright/prefer-web-first-assertions -- compares with a value read from the page earlier, which can be null
    expect
      .soft(
        await sep.getAttribute('aria-valuenow'),
        'seta muda a largura do indice',
      )
      .not.toBe(before)
    await page.keyboard.press('Escape')
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-TOAST-002 F-THEME-006
  test('X-06 dark mode: screenshots and color-contrast on the main screens, dialogs and toasts', async ({
    page,
    context,
    errors,
    a11y,
  }) => {
    test.setTimeout(300_000)
    allowRowNoise(errors)
    // The theme lives in the `theme` cookie, read on SSR (DECISIONS #46).
    await context.addCookies([{ name: 'theme', value: 'dark', url: APP_URL }])
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const row = seed().tables['e2e-todos-campos']?.rows[0]
    // networkidle released before the client queries: the test left with the file field
    // still downloading the preview, and navigation aborted the fetch ("Erro ao carregar arquivos").
    const formReady = [
      page.getByTestId('row-detail-page'),
      page.getByTestId('table-row-file-upload').first(),
    ]
    const shots: Array<{ path: string; name: string; ready: Array<Locator> }> =
      [
        { path: '/tables', name: 'tabelas', ready: [] },
        { path: '/tables/e2e-alvo', name: 'tabela LIST', ready: [] },
        { path: '/tables/e2e-kanban', name: 'kanban', ready: [] },
        { path: '/tables/e2e-forum', name: 'forum', ready: [] },
        ...rowPage(row, 'edit', 'form de registro').map(([path, name]) => ({
          path,
          name,
          ready: formReady,
        })),
      ]
    for (const { path, name, ready } of shots) {
      await page.goto(path)
      await waitHydrated(page)
      await expectScreenSettled(page, name)
      for (const loc of ready) {
        await expect(loc).toBeVisible({ timeout: 30_000 })
      }
      await expectScreenSettled(page, name)
      expect
        .soft(
          await page.evaluate(() =>
            document.documentElement.classList.contains('dark'),
          ),
          `${name} em dark`,
        )
        .toBe(true)
      await test.info().attach(`dark-${name}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
      await a11y(`${name} (dark)`)
    }
    // Dialog and toast in dark.
    await page.goto('/workspaces')
    await waitHydrated(page)
    await page.getByTestId('workspace-create-trigger').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await test.info().attach('dark-dialog.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    await a11y('dialog (dark)')
    await page.keyboard.press('Escape')
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    await page
      .getByTestId('table-detail-page')
      .getByRole('button', { name: /Compartilhar/ })
      .first()
      .click()
    await expect
      .soft(page.locator('[data-sonner-toast]').first())
      .toBeVisible({ timeout: 10_000 })
    expect
      .soft(
        await page
          .locator('[data-sonner-toaster]')
          .first()
          .getAttribute('data-sonner-theme')
          .catch(() => null),
        'toast em dark',
      )
      .toBe('dark')
    await test.info().attach('dark-toast.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    // Restores the context theme (this context only; there is no global preference).
    await context.addCookies([{ name: 'theme', value: 'light', url: APP_URL }])
    expect.soft(errors.unexpected()).toEqual([])
  })
})

/**
 * X-05c: keyboard-only pass on the main flows (docs/USER-FLOWS.md section 3, X-05). No clicks:
 * only Tab/Shift+Tab/Enter/Space/arrows/Esc; `page.goto` only to open the flow's first screen.
 */
test.describe('X-05c keyboard only on the main flows (master)', () => {
  test.use({ storageState: statePath('master') })

  test.beforeEach(({ errors }) => allowRowNoise(errors))

  test('X-05c TBL-01 create a blank table by keyboard only', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const api = await master()
    const name = tableName('E2E Kbd')
    try {
      await page.goto('/tables')
      await waitHydrated(page)
      await reach(
        page,
        page.getByTestId('create-table-btn'),
        'botao "Nova tabela" (create-table-btn)',
      )
      await enterNavigates(
        page,
        /\/tables\/new$/,
        'botao "Nova tabela"',
        '/tables/new',
      )
      await reach(
        page,
        page.getByTestId('new-table-create-card'),
        'cartao "Criar nova Tabela" (new-table-create-card)',
        60,
      )
      await enterNavigates(
        page,
        /\/tables\/new\/blank$/,
        'cartao "Criar nova Tabela"',
        '/tables/new/blank',
      )
      const nameValue = page
        .getByTestId('create-table-page')
        .getByLabel(/^Nome/)
      await reach(page, nameValue, 'campo Nome da tabela')
      await page.keyboard.type(name)
      // URL: born from the name while untouched (form-fields.tsx, onChangeTransform of `name`), so it is only reached
      // and checked. Typing the slug by hand is not an option: the URL field normalizes on every keystroke and drops a
      // trailing hyphen, so a hyphenated slug cannot be typed key by key (suspected app bug, see report).
      const urlField = page.getByTestId('create-table-page').getByLabel('URL')
      await reach(page, urlField, 'campo URL', 10)
      await expect(urlField).toHaveValue(slugOf(name))
      const submit = page.getByTestId('create-table-submit-btn')
      await reach(page, submit, 'botao "Criar" (create-table-submit-btn)', 30)
      await shiftTabRoundTrip(page, submit, 'botao "Criar"')
      const res = waitApi(page, 'POST', /\/tables$/)
      await page.keyboard.press('Enter')
      expect((await res).status()).toBeLessThan(300)
      await expect(page).toHaveURL(
        new RegExp(`/tables/${slugOf(name)}(\\?|$)`),
        { timeout: 30_000 },
      )
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    } finally {
      await dropTable(api, slugOf(name))
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('X-05c ROW-01 create a record with 5 types (text, long text, list, date, user) by keyboard only', async ({
    page,
    errors,
  }) => {
    test.setTimeout(240_000)
    const api = await master()
    const t = await scratch(api, 'Kbd', [
      { name: 'Longo', type: 'TEXT_LONG' },
      {
        name: 'Situacao',
        type: 'DROPDOWN',
        dropdown: [
          { id: 'aberto', label: 'Aberto' },
          { id: 'fechado', label: 'Fechado' },
        ],
      },
      { name: 'Data', type: 'DATE', format: 'dd/MM/yyyy' },
      { name: 'Resp', type: 'USER' },
    ])
    const textValue = `Kbd${uniq('').replace(/[^a-zA-Z0-9]/g, '')}`
    try {
      await page.goto(`/tables/${t.slug}`)
      await waitHydrated(page)
      await expect(page.getByTestId('table-detail-page')).toBeVisible({
        timeout: 30_000,
      })
      await reach(
        page,
        page.getByRole('link', { name: 'Registro', exact: true }),
        'botao "Registro"',
      )
      await enterNavigates(
        page,
        new RegExp(`/tables/${t.slug}/row/new$`),
        'botao "Registro"',
        `/tables/${t.slug}/row`,
      )
      const fields = page.getByTestId('create-row-fields')
      await expect(fields).toBeVisible({ timeout: 20_000 })
      const group = (label: string): Locator =>
        fields
          .getByRole('group')
          .filter({
            has: page.locator('[data-slot="field-label"]', { hasText: label }),
          })
          .first()

      await reach(
        page,
        fields.getByRole('textbox', {
          name: 'Nome (obrigatório)',
          exact: true,
        }),
        'campo Nome (TEXT_SHORT)',
      )
      // No eager-create (V-04, rows-create.spec.ts ROW-01): opening the form saves nothing and the draft is born on
      // the first auto-save, i.e. when the required field loses focus.
      const draft = waitApi(page, 'PATCH', /\/rows\/auto-save$/)
      await page.keyboard.type(textValue)
      await reach(
        page,
        fields.getByRole('textbox', { name: 'Longo', exact: true }),
        'campo Longo (TEXT_LONG)',
      )
      const rowId = typed<{ _id: string }>(await (await draft).json())._id
      await page.keyboard.type('Texto longo so teclado')
      await reach(
        page,
        // A field combobox is named by its label (`id` + `FieldLabel`, see
        // pickComboOption in support/base-ui.ts); the placeholder is only a hint.
        group('Situacao').getByRole('combobox').first(),
        'combobox Situacao (DROPDOWN)',
      )
      await keyboardCombo(page, 'Abe', 'Aberto')
      await reach(page, group('Data').getByRole('textbox'), 'campo Data (DATE)')
      await page.keyboard.type('15/03/2026')
      await reach(
        page,
        group('Resp').getByRole('combobox').first(),
        'combobox Resp (USER)',
      )
      await keyboardCombo(page, 'Master', /Master E2E/)
      await page.keyboard.press('Escape')

      const salvar = page.getByRole('button', { name: 'Salvar', exact: true })
      await reach(page, salvar, 'botao "Salvar"')
      const put = waitApi(
        page,
        'PUT',
        new RegExp(`/tables/${t.slug}/rows/${rowId}$`),
      )
      await page.keyboard.press('Enter')
      expect((await put).status()).toBe(200)
      const saved = await getRow(api, t.slug, rowId)
      expect.soft(saved.nome, 'TEXT_SHORT gravado').toBe(textValue)
      expect
        .soft(saved.longo, 'TEXT_LONG gravado')
        .toBe('Texto longo so teclado')
      expect
        .soft(JSON.stringify(saved.situacao), 'DROPDOWN gravado')
        .toMatch(/aberto|Aberto/)
      expect.soft(String(saved.data), 'DATE gravado').toMatch(/2026-03-15/)
      expect
        .soft(JSON.stringify(saved.resp), 'USER gravado')
        .toMatch(/[0-9a-f]{24}/)
    } finally {
      await drop(api, t.slug)
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('X-05c ROW-08 send a record to the trash with confirmation by keyboard only', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const api = await master()
    const t = await scratch(api, 'KbdLix', [])
    const nameItem = `KbdLix${uniq('').replace(/[^a-zA-Z0-9]/g, '')}`
    try {
      await createRow(api, t.slug, { nome: nameItem })
      await page.goto(`/tables/${t.slug}`)
      await waitHydrated(page)
      const line = page
        .getByTestId('table-list-view')
        .locator('tbody tr', { hasText: nameItem })
        .first()
      await expect(line).toBeVisible({ timeout: 30_000 })
      const actions = line.getByRole('button', { name: 'Ações' })
      await reach(page, actions, 'botao "Ações" da linha', 120)
      await page.keyboard.press('Enter')
      const item = page
        .getByRole('menuitem', { name: 'Enviar para lixeira' })
        .first()
      const opened = await item.waitFor({ timeout: 5_000 }).then(
        () => true,
        () => false,
      )
      // Finding: the grid onKeyDown (hooks/use-table-keyboard-navigation.ts:78-88) does not look at
      // e.target and calls preventDefault on the Enter/Space coming from the "Ações" button — Enter opens the record,
      // Space checks the row, and the row menu is left to the mouse only.
      expect
        .soft(
          opened,
          'Enter no botao "Ações" da linha nao abre o menu (o keydown do grid captura o Enter e abre o registro)',
        )
        .toBe(true)
      const onItem = await trashByKeyboard(page, item, opened)
      expect
        .soft(onItem, 'setas chegam ao item "Enviar para lixeira"')
        .toBe(true)
      await page.keyboard.press('Enter')
      const dlg = page
        .getByRole('alertdialog')
        .filter({ hasText: /lixeira/i })
        .first()
      await expect(dlg).toBeVisible()
      expect
        .soft(
          await dlg.evaluate((d) => d.contains(document.activeElement)),
          'foco entra no alertdialog',
        )
        .toBe(true)
      const confirmar = dlg.getByRole('button', { name: 'Confirmar' })
      const { reached: onConfirm, leaked } = await tabWithin(
        page,
        confirmar,
        dlg,
        6,
      )
      expect.soft(leaked, 'foco preso no alertdialog').toBe(false)
      expect
        .soft(onConfirm, 'Tab chega ao "Confirmar" do alertdialog')
        .toBe(true)
      // Already focused, focus() changes nothing; otherwise it moves focus so the flow continues.
      await confirmar.focus()
      const f = await focusVisible(page)
      expect
        .soft(f.visible, `foco visivel no "Confirmar" (${f.tag})`)
        .toBe(true)
      const trash = waitApi(page, 'PATCH', /\/rows\/[^/]+\/archive$/)
      await page.keyboard.press('Enter')
      expect((await trash).ok()).toBe(true)
      await expect(dlg).toBeHidden()
      await expect
        .soft(
          page.locator('[data-sonner-toast]', {
            hasText: 'Registro enviado para lixeira.',
          }),
        )
        .toBeVisible()
      const tag = await page.evaluate(
        () => document.activeElement?.tagName.toLowerCase() ?? 'body',
      )
      expect
        .soft(tag, 'foco nao se perde no <body> ao fechar a confirmacao')
        .not.toBe('body')
    } finally {
      await drop(api, t.slug)
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('X-05c USR-01 create a user with group by keyboard only', async ({
    page,
    errors,
    cleanup,
  }) => {
    test.setTimeout(180_000)
    const api = await master()
    const tag = uniq('')
    const email = `kbd-${tag}@e2e-b.local`.toLowerCase()
    await page.goto('/users')
    await waitHydrated(page)
    await reach(
      page,
      page.getByTestId('create-user-btn'),
      'botao "Novo usuario" (create-user-btn)',
    )
    await enterNavigates(
      page,
      /\/users\/new$/,
      'botao "Novo usuario"',
      '/users/new',
    )
    const form = page.getByTestId('create-user-form')
    await reach(page, form.locator('#name'), 'campo Nome')
    await page.keyboard.type(`E2E Kbd ${tag}`)
    await reach(page, form.locator('#email'), 'campo Email', 10)
    await page.keyboard.type(email)
    await reach(page, form.locator('#password'), 'campo Senha', 10)
    await page.keyboard.type(PASSWORD)
    await reach(
      page,
      form.getByTestId('field-group-combobox').getByRole('combobox'),
      'combobox Grupo',
      15,
    )
    await keyboardCombo(page, 'Regis', /^Registrado/)
    const create = page.getByRole('button', { name: 'Criar', exact: true })
    await reach(page, create, 'botao "Criar"', 20)
    await shiftTabRoundTrip(page, create, 'botao "Criar"')
    const res = waitApi(page, 'POST', /\/users$/)
    await page.keyboard.press('Enter')
    const r = await res
    expect(r.status()).toBe(201)
    const createdId = typed<{ _id: string }>(await r.json())._id
    cleanup(() => destroyUser(api, createdId))
    await expect.soft(page).toHaveURL(/\/users(\?|$)/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('X-05c MENU-01 create a menu (separator) by keyboard only', async ({
    page,
    errors,
    cleanup,
  }) => {
    test.setTimeout(180_000)
    const api = await master()
    const name = `E2E KB ${uniq('')}`
    await page.goto('/menus')
    await waitHydrated(page)
    await reach(
      page,
      page.getByTestId('create-menu-btn'),
      'botao "Novo menu" (create-menu-btn)',
    )
    await enterNavigates(
      page,
      /\/menus\/new$/,
      'botao "Novo menu"',
      '/menus/new',
    )
    const form = page.getByTestId('create-menu-form')
    await reach(page, form.locator('#name'), 'campo Nome do menu')
    await page.keyboard.type(name)
    // The default type is Tabela (form-fields.tsx menuFormDefaultValues: "Table, not Separator"), so the
    // separator has to be chosen; without it the submit stops on the missing table and no POST goes out.
    await reach(
      page,
      form.getByTestId('field-menu-type-select').getByRole('combobox'),
      'select Tipo do menu',
    )
    await keyboardSelect(page, 'Separador')
    const createValue = page.getByRole('button', { name: 'Criar' })
    await reach(page, createValue, 'botao "Criar"', 40)
    await shiftTabRoundTrip(page, createValue, 'botao "Criar"')
    const res = waitApi(page, 'POST', /\/menu$/)
    await page.keyboard.press('Enter')
    const r = await res
    expect(r.status()).toBe(201)
    const createdId = typed<{ _id: string }>(await r.json())._id
    cleanup(() => destroyMenu(api, createdId))
    await expect.soft(page).toHaveURL(/\/menus(\?|$)/)
    expect.soft(errors.unexpected()).toEqual([])
  })
})
