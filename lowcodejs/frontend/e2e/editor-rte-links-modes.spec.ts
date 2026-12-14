import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { createRow, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, escapeIfOpen, waitApi } from './support/base-ui'
import { alnum } from './support/env'
import { asText, typed } from './support/narrow'
import {
  allowEditorNoise,
  drop,
  openRichEdit,
  pasteInto,
  pmSelectionSize,
  prose,
  richDoc,
  richMarked,
  richOfType,
  richRow,
  richTable,
  richText,
  saveRow,
  savedRico,
  selectLine,
} from './support/rich-editor'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * RTE-02a..05a (docs/USER-FLOWS.md 2.16; RTE-01..02c in `editor-rte.spec.ts`) — rich editor `components/common/rich-editor/*` (Tiptap).
 * Surface: the record TEXT_LONG "Editor rico" field (`table-row-rich-text`) on a disposable
 * table (`Rico`), and the forum composer (mentions). Nothing touches the seeded records.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ errors }) => {
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowEditorNoise(errors)
})

// covers: F-RTE-003 F-RTE-021
test('RTE-02a toolbar without accessible name (axe button-name) and tabs/footer in English', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    await a11y('editor-rico-toolbar')
    const buttons = ed
      .getByTestId('rich-editor-toolbar')
      .locator('[data-slot="editor-toolbar-button"]')
    const n = await buttons.count()
    const names: Array<string> = []
    for (let i = 0; i < n; i++) {
      const b = buttons.nth(i)
      names.push(
        (await b.getAttribute('aria-label')) ?? (await b.innerText()).trim(),
      )
    }
    const unnamed = names.filter((name) => !name).length
    expect
      .soft(
        unnamed,
        `${unnamed} de ${n} botoes da barra sem nome acessivel (toolbar-button.tsx:11-31)`,
      )
      .toBe(0)
    const tabs = ed.locator('[data-slot="editor-mode-tabs"] button')
    await expect
      .soft(tabs)
      .toHaveText(['Escrever', 'Markdown', 'HTML', 'Visualizar'], {
        timeout: 2_000,
      })
    // The mode switch is a real tablist (editor.tsx ModeTabsView), not loose buttons.
    await ed.getByRole('tab', { name: 'Markdown', exact: true }).click()
    await expect
      .soft(
        ed.getByText('Markdown is supported'),
        'rodape em ingles (editor.tsx:44-49)',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-041 F-RTE-054 F-RTE-055 F-RTE-056 F-RTE-057 F-RTE-019
test('RTE-03 link: http/https/mailto accepted, unsafe scheme rejected with toast, no scheme blocked by the browser', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  errors.allow({
    kind: 'toast-error',
    text: /Use um endereço http, https ou mailto/,
  })
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    await pm.click()
    const linkForm = (): Locator =>
      page.getByTestId('rich-editor-link-edit').last()
    const openLink = async (): Promise<void> => {
      await ed.locator('[data-testid="editor-link-popover"]').click()
      await expect(linkForm()).toBeVisible()
    }
    // Aplicar disabled when empty; placeholders; checkbox.
    await page.keyboard.type('texto do link')
    await selectLine(page)
    await openLink()
    const url = linkForm().locator('input[type="url"]')
    await expect.soft(url).toHaveAttribute('placeholder', 'https://...')
    await expect.soft(url).toBeFocused()
    await expect
      .soft(linkForm().getByPlaceholder('Texto (opcional)'))
      .toBeVisible()
    await expect
      .soft(linkForm().getByRole('button', { name: 'Aplicar' }))
      .toBeDisabled()
    await url.fill('   ')
    await expect
      .soft(
        linkForm().getByRole('button', { name: 'Aplicar' }),
        'so espacos continua desabilitado',
      )
      .toBeDisabled()

    // Unsafe schemes -> toast; nothing becomes a link. `tel:` left the allowed set (commit 582826af7).
    for (const bad of [
      'javascript:alert(1)',
      'ftp://x',
      'tel:+5511999999999',
    ]) {
      await url.fill(bad)
      await linkForm().getByRole('button', { name: 'Aplicar' }).click()
      await expect
        .soft(
          page
            .locator('[data-sonner-toast][data-type="error"]', {
              hasText: 'Use um endereço http, https ou mailto',
            })
            .first(),
          `esquema ${bad}`,
        )
        .toBeVisible()
      await expect.soft(pm.locator('a')).toHaveCount(0)
    }
    // No scheme: native validation (type=url), no toast.
    const toasts = await page
      .locator('[data-sonner-toast][data-type="error"]')
      .count()
    await url.fill('exemplo.com')
    await linkForm().getByRole('button', { name: 'Aplicar' }).click()
    expect
      .soft(
        await url.evaluate((el: HTMLInputElement) => el.validity.typeMismatch),
        'navegador bloqueia URL sem esquema',
      )
      .toBe(true)
    // The browser blocked the submit (typeMismatch above): nothing reached the API to answer.
    await expect
      .soft(
        page.locator('[data-sonner-toast][data-type="error"]'),
        'sem esquema nao gera toast',
      )
      .toHaveCount(toasts)

    // https on the selection, with a new tab.
    await url.fill('  https://seguro.example.com  ')
    await linkForm()
      .getByRole('checkbox', { name: 'Abrir em nova aba' })
      .check()
    await linkForm().getByRole('button', { name: 'Aplicar' }).click()
    const a = pm.locator('a[href="https://seguro.example.com"]').first()
    await expect.soft(a).toBeVisible()
    await expect.soft(a).toHaveAttribute('target', '_blank')
    await expect.soft(a).toHaveAttribute('rel', /noopener/)
    await expect
      .soft(
        linkForm(),
        'popover do link nao fecha depois de Aplicar (toolbar.tsx:352-390, baixa)',
      )
      .toBeHidden()
    await escapeIfOpen(page, linkForm())

    // Filled text inserts a new link; mailto and http accepted, no new tab = no target.
    for (const [href, text] of [
      ['mailto:a@b.com', 'email'],
      ['http://inseguro-mas-ok.example.com', 'http'],
    ] as const) {
      await pm.click()
      await page.keyboard.press('Control+End')
      // Aplicar leaves the link line selected: an Enter before Ctrl+End reached the ProseMirror
      // state erased the https link (failed 1/2 in the editor folder).
      await pmSelectionSize(page, 0)
      await page.keyboard.press('Enter')
      await openLink()
      await linkForm().locator('input[type="url"]').fill(href)
      await linkForm().getByPlaceholder('Texto (opcional)').fill(text)
      await linkForm().getByRole('button', { name: 'Aplicar' }).click()
      const link = pm.locator(`a[href="${href}"]`, { hasText: text })
      await expect.soft(link, `${href} aceito`).toBeVisible()
      expect.soft(await link.getAttribute('target')).toBeNull()
      await escapeIfOpen(page, linkForm())
    }
    // Pre-filled with the current href when the cursor is on a link; button active.
    await a.click()
    await expect
      .soft(ed.locator('[data-testid="editor-link-popover"]'))
      .toHaveAttribute('data-pressed', '')
    await openLink()
    await expect
      .soft(linkForm().locator('input[type="url"]'))
      .toHaveValue('https://seguro.example.com')
    await page.keyboard.press('Escape')

    // Salvo: rel/target coerentes no viewer.
    await saveRow(page, t.slug, id)
    const md = await savedRico(api, t.slug, id)
    expect.soft(md).toContain('https://seguro.example.com')
    expect.soft(md).not.toMatch(/javascript:|ftp:\/\/|tel:/)
    await page.goto(`/tables/${t.slug}/row/${id}`)
    await waitHydrated(page)
    const va = page
      .getByTestId('rich-editor-viewer')
      .first()
      .locator('a[href="https://seguro.example.com"]')
    await expect.soft(va).toBeVisible({ timeout: 30_000 })
    await expect.soft(va).toHaveAttribute('target', '_blank')
    await expect.soft(va).toHaveAttribute('rel', /noopener|noreferrer/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-005 F-RTE-006 F-RTE-007 F-RTE-008 F-RTE-009 F-RTE-116
test('RTE-04 Write/Markdown/HTML/Preview round trip: content stored as the Tiptap JSON and each switch keeps the previous one', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    const tab = (name: string): Locator =>
      ed.locator('[data-slot="editor-mode-tabs"] button', {
        hasText: new RegExp(`^${name}$`),
      })
    await expect
      .soft(ed.locator('[data-slot="editor-mode-tabs"] button'))
      .toHaveCount(4)
    // The mode switch is a real tablist (editor.tsx ModeTabsView): the active one is aria-selected.
    await expect.soft(tab('Escrever')).toHaveAttribute('aria-selected', 'true')
    // Write: bold, list, link, table.
    await pm.click()
    await page.keyboard.type('base ')
    await page.keyboard.press('Control+b')
    await page.keyboard.type('forte')
    await page.keyboard.press('Control+b')
    await page.keyboard.press('Enter')
    await page.keyboard.type('- um')
    await page.keyboard.press('Enter')
    await page.keyboard.type('dois')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await pasteInto(pm, { text: '[site](https://site.example.com)' })
    // Markdown
    await tab('Markdown').click()
    await expect.soft(tab('Markdown')).toHaveAttribute('aria-selected', 'true')
    const mdArea = ed.getByPlaceholder('Escreva em Markdown…')
    await expect(mdArea).toBeVisible()
    await expect.soft(ed.getByText('Markdown suportado')).toBeVisible()
    await expect
      .soft(ed.getByTestId('rich-editor-toolbar'), 'barra so no modo Write')
      .toHaveCount(0)
    const md = await mdArea.inputValue()
    expect.soft(md).toContain('**forte**')
    expect.soft(md).toMatch(/^[-*] um$/m)
    // Editing in markdown and going to Write: edit applied.
    await mdArea.fill(`${md}\n\n## Do markdown`)
    await tab('Escrever').click()
    await expect
      .soft(
        pm.locator('h2', { hasText: 'Do markdown' }),
        'Markdown -> Write aplica a edicao',
      )
      .toBeVisible()
    // HTML
    await tab('HTML').click()
    const htmlArea = ed.getByPlaceholder('<p>HTML aqui…</p>')
    await expect(htmlArea).toBeVisible()
    await expect.soft(ed.getByText('Editando HTML bruto')).toBeVisible()
    expect.soft(await htmlArea.inputValue()).toContain('<strong>forte</strong>')
    await htmlArea.fill(`${await htmlArea.inputValue()}<p><em>do html</em></p>`)
    // HTML -> Markdown
    await tab('Markdown').click()
    expect
      .soft(await mdArea.inputValue(), 'HTML -> Markdown aplica a edicao')
      .toContain('*do html*')
    // Markdown -> HTML
    await mdArea.fill(`${await mdArea.inputValue()}\n\nultima linha md`)
    await tab('HTML').click()
    expect
      .soft(await htmlArea.inputValue(), 'Markdown -> HTML aplica a edicao')
      .toContain('ultima linha md')
    // HTML -> Preview shows the HTML; Preview -> Write without side effects.
    await tab('Visualizar').click()
    const pv = ed.getByTestId('rich-editor-viewer')
    await expect.soft(pv).toContainText('ultima linha md')
    await expect.soft(pv.locator('strong', { hasText: 'forte' })).toBeVisible()
    await tab('Escrever').click()
    await expect.soft(pm).toContainText('ultima linha md')
    // Clicking the active tab does nothing.
    await tab('Escrever').click()
    await expect.soft(pm).toContainText('ultima linha md')
    // Save: the value is the Tiptap JSON document, not markdown nor HTML (commit 30177e3d5, "editor
    // grava o json do tiptap"); the markdown/HTML tabs above are only views of it.
    const body = await saveRow(page, t.slug, id)
    const saved = asText(body.rico ?? '')
    expect
      .soft(richDoc(saved).type, 'armazenado como documento Tiptap')
      .toBe('doc')
    expect
      .soft(
        richMarked(saved, 'bold').map((n) => n.text),
        'negrito vira marca bold em "forte"',
      )
      .toContain('forte')
    expect
      .soft(richMarked(saved, 'italic').map((n) => n.text))
      .toContain('do html')
    expect
      .soft(
        richMarked(saved, 'link')
          .flatMap((n) => n.marks ?? [])
          .map((m) => m.attrs?.href),
      )
      .toContain('https://site.example.com')
    expect.soft(richOfType(saved, 'bulletList')).toHaveLength(1)
    expect
      .soft(
        richOfType(saved, 'heading').map((n) => [n.attrs?.level, richText(n)]),
      )
      .toEqual([[2, 'Do markdown']])
    expect.soft(richText(richDoc(saved))).toContain('ultima linha md')
    // Reopen: external value applied in the editor.
    const ed2 = await openRichEdit(page, t.slug, id)
    await expect
      .soft(prose(ed2).locator('strong', { hasText: 'forte' }))
      .toBeVisible()
    await expect
      .soft(prose(ed2).locator('h2', { hasText: 'Do markdown' }))
      .toBeVisible()
    await expect
      .soft(prose(ed2).locator('a[href="https://site.example.com"]'))
      .toBeVisible()

    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-008
test('RTE-04a Write -> Preview -> Markdown shows old text and Markdown -> Preview -> Write loses the edits', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    const tab = (name: string): Locator =>
      ed.locator('[data-slot="editor-mode-tabs"] button', {
        hasText: new RegExp(`^${name}$`),
      })
    await pm.click()
    await page.keyboard.type('versao um')
    await tab('Markdown').click()
    await tab('Escrever').click()
    await prose(ed).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' e dois')
    await tab('Visualizar').click()
    await tab('Markdown').click()
    const mdArea = ed.getByPlaceholder('Escreva em Markdown…')
    expect
      .soft(
        await mdArea.inputValue(),
        'Write -> Preview -> Markdown mostrou texto velho (editor.tsx:620-676, alta)',
      )
      .toContain('e dois')
    await mdArea.fill('versao do markdown')
    await tab('Visualizar').click()
    await tab('Escrever').click()
    await expect
      .soft(
        prose(ed),
        'Markdown -> Preview -> Write perdeu a edicao (editor.tsx:620-676, alta)',
      )
      .toContainText('versao do markdown')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-109 F-RTE-110 F-RTE-111 F-RTE-112 F-RTE-113 F-RTE-114 F-RTE-115 F-RTE-012 F-RTE-010
test('RTE-05 mentions in the forum composer: @ opens the list, arrows/Enter, Load more, empty, persists span.mention[data-id]', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const name = alnum('Canal')
  const ch = await createRow(api, 'e2e-forum', {
    canal: name,
    privacidade: ['publico'],
  })
  // Button inside a button on the forum screen (hydration): forum view defect, reported in VIEW-FORUM.
  errors.allow({
    kind: 'hydration',
    text: /cannot contain a nested|cannot be a descendant/,
  })
  errors.allow({
    kind: 'console',
    text: /cannot contain a nested|cannot be a descendant|hydration error/,
  })
  try {
    await page.goto('/tables/e2e-forum')
    await waitHydrated(page)
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByTestId('forum-sidebar')
      .getByRole('button', { name: new RegExp(`^#?\\s*${name}`) })
      .first()
      .click()
    await expect(page.getByTestId('forum-header')).toContainText(name)
    const composer = page.getByTestId('forum-composer')
    const ed = composer.getByTestId('rich-editor')
    await expect
      .soft(ed, 'compositor usa a variante compacta')
      .toHaveClass(/editor-compact/)
    const pm = prose(ed)
    await expect
      .soft(pm, 'autoFocus/focusKey: compositor focado ao abrir o canal')
      .toBeFocused({ timeout: 5_000 })
    await pm.click()

    // "@" alone: list (10 per page) + Load more. The mention search reads /users/lookup.
    const first = waitApi(page, 'GET', /\/users\/lookup$/)
    await page.keyboard.type('@')
    const firstRes = await first
    const q = new URL(firstRes.url()).searchParams
    expect.soft(q.get('perPage')).toBe('10')
    // The lookup already returns only active members: status no longer goes in the query.
    expect.soft(q.get('status')).toBeNull()
    const list = page.getByTestId('mention-list')
    await expect(list).toBeVisible()
    await expect
      .soft(page.locator('[data-slot="mention-popup-root"]'))
      .toHaveCount(1)
    const items = list.getByTestId('mention-list-item')
    const n1 = await items.count()
    expect.soft(n1).toBeGreaterThan(0)
    // "Carregar mais" is RTE-05a, below.
    // Arrows cycle the active item (cmdk marks it aria-selected, mention-list.tsx), Escape closes.
    await expect.soft(items.first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown')
    await expect.soft(items.nth(1)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect
      .soft(items.last(), 'ArrowUp no primeiro vai para o ultimo')
      .toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
    await expect.soft(list).toBeHidden()
    await page.keyboard.press('Backspace')

    // Term with no result.
    await page.keyboard.type('@zzqqsemninguem')
    await expect
      .soft(page.getByTestId('mention-list-empty'))
      .toHaveText('Nenhum usuário encontrado. Tente outro nome.')
    for (let left = '@zzqqsemninguem'.length; left > 0; left--)
      await page.keyboard.press('Backspace')

    // Real term: Enter inserts the selected one.
    await page.keyboard.type('Oi @Regis')
    const reg = page
      .getByTestId('mention-list-item')
      .filter({ hasText: 'Registered E2E' })
      .first()
    await expect(reg).toBeVisible()
    // The list comes from /users/lookup, which only exposes name and id (VIEW-FORUM-01a): no e-mail.
    await expect.soft(reg).not.toContainText('@e2e.local')
    await reg.hover()
    await page.keyboard.press('Enter')
    const mention = pm.locator('span.mention[data-testid="mention"]')
    await expect(mention).toHaveText('@Registered E2E')
    // Second mention through the item mousedown.
    await page.keyboard.type(' e @Mast')
    await page
      .getByTestId('mention-list-item')
      .filter({ hasText: 'Master E2E' })
      .first()
      .dispatchEvent('mousedown')
    await expect.soft(pm.locator('span.mention')).toHaveCount(2)
    const send = waitApi(page, 'POST', /\/forum\/messages$/)
    await page.getByTestId('forum-send-btn').click()
    const sent = typed<{ text: string; mentions: Array<string> }>(
      (await send).request().postDataJSON(),
    )
    const { seed } = await import('./support/api')
    const regId = seed().users.registered
    expect
      .soft(sent.mentions, 'ids das mencoes (extractMentionIds)')
      .toEqual(expect.arrayContaining([regId, seed().users.master]))
    // The message text is the Tiptap JSON document (commit 30177e3d5): the mention is a `mention`
    // node with the user id and label, not a `span.mention` in markdown.
    expect
      .soft(
        richOfType(sent.text, 'mention').map((n) => [
          n.attrs?.id,
          n.attrs?.label,
        ]),
      )
      .toContainEqual([regId, 'Registered E2E'])
    // Persists: reloading shows the mention rendered in the viewer.
    await page.reload()
    await waitHydrated(page)
    await page
      .getByTestId('forum-sidebar')
      .getByRole('button', { name: new RegExp(`^#?\\s*${name}`) })
      .first()
      .click()
    await expect
      .soft(
        page
          .getByTestId('forum-messages-list')
          .locator(`span.mention[data-id="${regId}"]`)
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await api
      .patch(`/tables/e2e-forum/rows/${ch._id}/archive`)
      .catch(() => null)
    await api.delete(`/tables/e2e-forum/rows/${ch._id}`).catch(() => null)
    void ok
  }
})

test('RTE-05a mentions: "Carregar mais" brings page 2 of users', async ({
  page,
  errors,
}) => {
  const api = await master()
  const name = alnum('Canal')
  const ch = await createRow(api, 'e2e-forum', {
    canal: name,
    privacidade: ['publico'],
  })
  // Button inside a button on the forum screen (hydration): forum view defect, reported in VIEW-FORUM.
  errors.allow({
    kind: 'hydration',
    text: /cannot contain a nested|cannot be a descendant/,
  })
  errors.allow({
    kind: 'console',
    text: /cannot contain a nested|cannot be a descendant|hydration error/,
  })
  try {
    await page.goto('/tables/e2e-forum')
    await waitHydrated(page)
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByTestId('forum-sidebar')
      .getByRole('button', { name: new RegExp(`^#?\\s*${name}`) })
      .first()
      .click()
    await expect(page.getByTestId('forum-header')).toContainText(name)
    const pm = prose(
      page.getByTestId('forum-composer').getByTestId('rich-editor'),
    )
    await pm.click()
    const first = waitApi(page, 'GET', /\/users\/lookup$/)
    await page.keyboard.type('@')
    await first
    const list = page.getByTestId('mention-list')
    await expect(list).toBeVisible()
    const items = list.getByTestId('mention-list-item')
    const n1 = await items.count()
    const more = list.getByTestId('mention-list-load-more')
    test.skip(
      !(await more.isVisible()),
      'menos de 11 usuarios ativos: sem "Carregar mais"',
    )
    await expect.soft(more).toHaveText('Carregar mais')
    const page2 = waitApi(page, 'GET', /\/users\/lookup$/)
    await more.dispatchEvent('mousedown')
    expect.soft(new URL((await page2).url()).searchParams.get('page')).toBe('2')
    await expect
      .poll(() => items.count(), {
        message: 'Carregar mais acrescenta itens',
      })
      .toBeGreaterThan(n1)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await api
      .patch(`/tables/e2e-forum/rows/${ch._id}/archive`)
      .catch(() => null)
    await api.delete(`/tables/e2e-forum/rows/${ch._id}`).catch(() => null)
  }
})
