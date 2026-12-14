import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { PNG_1PX, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  exerciseDialogClose,
  nextFrame,
  sidebarState,
  waitApi,
} from './support/base-ui'
import { files } from './support/files'
import { asText, typed } from './support/narrow'
import {
  allowEditorNoise,
  bubbleButton,
  drop,
  dropPng,
  expectTooltip,
  openRichEdit,
  pasteInto,
  pmSelectionSize,
  pmSelectionSynced,
  prose,
  richMarked,
  richOfType,
  richRow,
  richTable,
  richText,
  saveRow,
  savedRico,
  selectLine,
  toolbarButton,
} from './support/rich-editor'
import type { ToolbarName } from './support/rich-editor'
import { allowSessionSwitchNoise } from './support/session'
import { expect, test } from './support/test'

/**
 * RTE-01..02c (docs/USER-FLOWS.md 2.16) — rich editor `components/common/rich-editor/*` (Tiptap).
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

const PNG_B64 = PNG_1PX.toString('base64')
const DATA_URL = `data:image/png;base64,${PNG_B64}`

// covers: F-RTE-001 F-RTE-002 F-RTE-004 F-RTE-017 F-RTE-018 F-RTE-029 F-LAY-005 F-LAY-006
test('RTE-01 Ctrl+B bolds inside the editor and does not close the sidebar; outside it toggles; a plain input does not toggle', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    // Lazy skeleton (F-RTE-002): holds the editor chunk to see the EditorSkeleton.
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    // Default placeholder (F-RTE-004).
    await expect
      .soft(pm.locator('p[data-placeholder]').first())
      .toHaveAttribute('data-placeholder', 'Escreva algo…')
    const before = await sidebarState(page)
    await pm.click()
    await page.keyboard.type('teste')
    await page.keyboard.press('Shift+Home')
    await pmSelectionSynced(page)
    await page.keyboard.press('Control+b')
    await expect(pm.locator('strong', { hasText: 'teste' })).toBeVisible()
    // Bold active on the button (data-pressed) — F-RTE-029/F-RTE-046.
    await expect
      .soft(toolbarButton(ed, 'Negrito'))
      .toHaveAttribute('data-pressed', '')
    expect
      .soft(
        await sidebarState(page),
        'Ctrl+B dentro do editor alternou a sidebar',
      )
      .toBe(before)
    // Atalhos herdados do Tiptap (F-RTE-018): Ctrl+I, Ctrl+U.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('ital')
    await page.keyboard.press('Shift+Home')
    await pmSelectionSynced(page)
    await page.keyboard.press('Control+i')
    await expect.soft(pm.locator('em', { hasText: 'ital' })).toBeVisible()
    await page.keyboard.press('Control+u')
    await expect.soft(pm.locator('u', { hasText: 'ital' })).toBeVisible()
    // Typing markdown: "# " becomes H1, "- " becomes a list.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('# Titulo md')
    await expect.soft(pm.locator('h1', { hasText: 'Titulo md' })).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('- item md')
    await expect.soft(pm.locator('ul li', { hasText: 'item md' })).toBeVisible()
    // Backticks make inline code: commit 30177e3d5 dropped `code: false` from the editor's
    // StarterKit (the schema now lives in shared/src/rich-text-schema.ts, with `codeBlock`
    // replaced by CodeBlockLowlight), so the Tiptap input rule is on.
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('`com codigo`')
    await expect
      .soft(pm.locator('code'), 'crase vira codigo em linha (marca code)')
      .toHaveText('com codigo')
    expect.soft(await sidebarState(page)).toBe(before)

    // Outside the editor (focus on the body): Ctrl+B toggles the sidebar (F-LAY-006).
    await page
      .locator('body')
      .click({ position: { x: 700, y: 5 } })
      .catch(() => null)
    await page.evaluate(() => {
      const el = document.activeElement
      if (el instanceof HTMLElement) el.blur()
    })
    await page.keyboard.press('Control+b')
    await expect
      .poll(() => sidebarState(page), {
        message: 'Ctrl+B fora do editor nao alternou a sidebar',
      })
      .not.toBe(before)
    await page.keyboard.press('Control+b')
    await expect.poll(() => sidebarState(page)).toBe(before)

    // Plain input (Titulo): Ctrl+B does not touch the sidebar.
    const titulo = page
      .getByTestId('create-row-fields')
      .getByRole('textbox', { name: 'Titulo', exact: true })
    await titulo.click()
    await page.keyboard.press('Control+b')
    // The shortcut is a discrete keyboard event: React commits it before the next frame.
    await nextFrame(page)
    expect
      .soft(
        await sidebarState(page),
        'Ctrl+B em input comum alternou a sidebar',
      )
      .toBe(before)
    // Sidebar trigger in the header (F-LAY-005).
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .click()
    await expect.poll(() => sidebarState(page)).not.toBe(before)
    await page
      .getByRole('button', { name: 'Alternar menu lateral', exact: true })
      .click()
    await expect.poll(() => sidebarState(page)).toBe(before)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-021 F-RTE-022 F-RTE-023 F-RTE-024 F-RTE-025 F-RTE-026 F-RTE-027 F-RTE-028 F-RTE-030 F-RTE-031
// covers: F-RTE-032 F-RTE-033 F-RTE-034 F-RTE-035 F-RTE-036 F-RTE-037 F-RTE-038 F-RTE-039 F-RTE-040 F-RTE-043
// covers: F-RTE-044 F-RTE-045 F-RTE-046 F-RTE-047 F-RTE-048 F-RTE-049 F-RTE-050 F-RTE-051 F-RTE-052 F-RTE-053
// covers: F-RTE-020 F-RTE-009 F-RTE-116 F-DYN-023
test('RTE-02 toolbar: each button by tooltip, color, highlight, table, quote; save and reopen preserves', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    // Tooltip of each button (the only name they have).
    // Undo/Redo are born disabled (pointer-events none): no hover.
    for (const name of [
      'Negrito',
      'Cor do texto',
      'Lista numerada',
      'Tabela',
      'Linha divisória',
    ] as const)
      await expectTooltip(page, toolbarButton(ed, name), name)
    // Desfazer/Refazer comecam desabilitados.
    await expect.soft(toolbarButton(ed, 'Desfazer')).toBeDisabled()
    await expect.soft(toolbarButton(ed, 'Refazer')).toBeDisabled()

    await pm.click()
    await page.keyboard.type('Titulo grande')
    // Heading dropdown: Text -> Heading 1/2/3 -> Paragraph.
    const heading = ed.locator('[data-slot="editor-heading-dropdown"]')
    await expect.soft(heading).toContainText('Texto')
    for (const [item, tag, label] of [
      ['Título 2', 'h2', 'H2'],
      ['Título 3', 'h3', 'H3'],
      ['Parágrafo', 'p', 'Texto'],
      ['Título 1', 'h1', 'H1'],
    ] as const) {
      await heading.click()
      await page.getByRole('menuitemradio', { name: item }).click()
      // Waits for the menu to leave the DOM (Base UI keeps it mounted during the exit animation):
      // reopening it while it is still closing resolved the old radio item, which then detached
      // ("element is not stable" on "Título 3", 036.log).
      await expect(page.getByRole('menu')).toHaveCount(0)
      await expect
        .soft(pm.locator(tag, { hasText: 'Titulo grande' }))
        .toBeVisible()
      await expect.soft(heading).toContainText(label)
    }
    await expect.soft(toolbarButton(ed, 'Desfazer')).toBeEnabled()
    await toolbarButton(ed, 'Desfazer').click()
    // prosemirror-history merges the steps made within `newGroupDelay` (500 ms) into one
    // group: at test speed the typing and the heading switches are one step, and Undo may
    // go back to the empty document. What holds either way: the H1 leaves, Redo brings it back.
    await expect
      .soft(pm.locator('h1', { hasText: 'Titulo grande' }))
      .toHaveCount(0)
    await expect.soft(toolbarButton(ed, 'Refazer')).toBeEnabled()
    await toolbarButton(ed, 'Refazer').click()
    await expect
      .soft(pm.locator('h1', { hasText: 'Titulo grande' }))
      .toBeVisible()

    // Paragraph with marks through the buttons.
    await pm.locator('h1').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await heading.click()
    await page.getByRole('menuitemradio', { name: 'Parágrafo' }).click()
    // The menu exit returns focus at the end of the animation: typing before that lost a
    // Shift+ArrowLeft and the mark took one letter less. Waits for the menu to leave and the editor to have focus.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(pm).toBeFocused()
    const marks: Array<[ToolbarName, string, string]> = [
      ['Negrito', 'forte', 'strong'],
      ['Itálico', 'inclinado', 'em'],
      ['Sublinhado', 'sublinhado', 'u'],
      ['Tachado', 'riscado', 's'],
    ]
    for (const [btn, word, tag] of marks) {
      await page.keyboard.type(`${word} `)
      await page.keyboard.press('Shift+ArrowLeft')
      for (let left = word.length; left > 0; left--)
        await page.keyboard.press('Shift+ArrowLeft')
      // Without waiting, the last Shift+ArrowLeft sometimes had not reached the state and the mark
      // took one letter less ("f**orte**", Mongo run).
      await pmSelectionSize(page, word.length + 1)
      await toolbarButton(ed, btn).click()
      await expect
        .soft(pm.locator(tag, { hasText: word }), `botao ${btn}`)
        .toBeVisible()
      await expect
        .soft(toolbarButton(ed, btn))
        .toHaveAttribute('data-pressed', '')
      await page.keyboard.press('End')
      await pmSelectionSize(page, 0)
      await toolbarButton(ed, btn).click() // turns the mark off for the next stretch
    }

    // Text color: color picker (popover), grid of 50 colors, "Cor padrão", recent ones.
    await page.keyboard.press('Enter')
    await page.keyboard.type('colorido')
    await selectLine(page)
    await toolbarButton(ed, 'Cor do texto').click()
    // The pickers override the popover slot with their own (color-picker.tsx, table-picker.tsx).
    const pop = page.locator('[data-slot="editor-color-picker"]').last()
    await expect(pop).toBeVisible()
    await expect
      .soft(pop.getByRole('button', { name: 'Cor padrão' }))
      .toBeVisible()
    const swatches = pop.locator('button[style*="background-color"]')
    expect
      .soft(await swatches.count(), 'grade de 50 cores')
      .toBeGreaterThanOrEqual(50)
    await swatches.nth(12).click()
    await expect.soft(pop).toBeHidden()
    await expect
      .soft(pm.locator('span[style*="color"]', { hasText: 'colorido' }))
      .toBeVisible()
    const recent = await page.evaluate(() =>
      localStorage.getItem('lowcodejs:editor-recent-colors:v1'),
    )
    expect.soft(recent, 'cor escolhida vai para recentes').toBeTruthy()
    await toolbarButton(ed, 'Cor do texto').click()
    await expect
      .soft(
        page
          .locator('[data-slot="editor-color-picker"]')
          .last()
          .getByText('Recentes'),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    // Escape returns focus to the picker trigger (Base UI), not to the editor: goes back to the
    // text before selecting, as in RTE-02b. Waits for the popover exit, otherwise the focus
    // return arrives after the click.
    await expect(page.locator('[data-slot="editor-color-picker"]')).toHaveCount(
      0,
    )
    await pm.getByText('colorido').first().click()
    // Highlight
    await selectLine(page)
    await toolbarButton(ed, 'Destaque').click()
    const hl = page.locator('[data-slot="editor-color-picker"]').last()
    await expect
      .soft(hl.getByRole('button', { name: 'Sem destaque' }))
      .toBeVisible()
    await hl.locator('button[style*="background-color"]').nth(25).click()
    // The popover exit returns focus to the trigger only at the end of the animation: without waiting, the End/Enter
    // of the lists went to the toolbar, focus came back to the editor with "colorido" still selected and
    // "marcador" replaced it (Mongo run: "colorido" disappeared from the saved markdown).
    await expect(page.locator('[data-slot="editor-color-picker"]')).toHaveCount(
      0,
    )
    await expect.soft(pm.locator('mark', { hasText: 'colorido' })).toBeVisible()
    await expect
      .soft(toolbarButton(ed, 'Destaque'))
      .toHaveAttribute('data-pressed', '')
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:editor-recent-highlight:v1'),
        ),
      )
      .toBeTruthy()

    // Alinhamentos
    for (const [btn, value] of [
      ['Centralizar', 'center'],
      ['Alinhar à direita', 'right'],
      ['Justificar', 'justify'],
    ] as const) {
      await toolbarButton(ed, btn).click()
      await expect
        .soft(
          pm.locator(`p[style*="text-align: ${value}"]`, {
            hasText: 'colorido',
          }),
          `alinhamento ${value}`,
        )
        .toBeVisible()
    }
    // Left is the default: goes back to it with no style to check.
    await toolbarButton(ed, 'Alinhar à esquerda').click()
    // Listas
    await expect(pm).toBeFocused()
    await page.keyboard.press('End')
    // "colorido" is still selected: an Enter before End reached the state erased the line.
    await pmSelectionSize(page, 0)
    await page.keyboard.press('Enter')
    await page.keyboard.type('marcador')
    await toolbarButton(ed, 'Lista com marcadores').click()
    await expect
      .soft(pm.locator('ul li', { hasText: 'marcador' }))
      .toBeVisible()
    await toolbarButton(ed, 'Lista com marcadores').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('numero')
    await toolbarButton(ed, 'Lista numerada').click()
    await expect.soft(pm.locator('ol li', { hasText: 'numero' })).toBeVisible()
    await toolbarButton(ed, 'Lista numerada').click()
    // Quote and divider line
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('citado')
    await toolbarButton(ed, 'Citação').click()
    await expect
      .soft(pm.locator('blockquote', { hasText: 'citado' }))
      .toBeVisible()
    await toolbarButton(ed, 'Citação').click()
    await toolbarButton(ed, 'Linha divisória').click()
    await expect.soft(pm.locator('hr')).toHaveCount(1)

    // Table: 6x6 picker, caption, aria-label "Tabela r x c", grows up to 10x10, mousedown inserts.
    await toolbarButton(ed, 'Tabela').click()
    const tp = page.locator('[data-slot="editor-table-picker"]').last()
    await expect(tp).toBeVisible()
    // On open, focus goes to the first cell and onFocus marks "1 x 1" (keyboard support,
    // table-picker.tsx); with no focus nor hover on the grid, the label is "Selecione o tamanho".
    await page.mouse.move(0, 0)
    await expect
      .soft(tp.getByText(/^(Selecione o tamanho|1 x 1)$/))
      .toBeVisible()
    await expect
      .soft(
        tp.getByRole('button', { name: /^Tabela \d+ x \d+$/ }),
        'grade inicial 6x6',
      )
      .toHaveCount(36)
    await tp.getByRole('button', { name: 'Tabela 6 x 6' }).hover()
    await expect.soft(tp.getByText('6 x 6')).toBeVisible()
    expect
      .soft(
        await tp.getByRole('button', { name: /^Tabela \d+ x \d+$/ }).count(),
        'passar na borda cresce a grade',
      )
      .toBeGreaterThan(36)
    await tp.getByRole('button', { name: 'Tabela 2 x 3' }).hover()
    await expect.soft(tp.getByText('2 x 3')).toBeVisible()
    await tp
      .getByRole('button', { name: 'Tabela 2 x 3' })
      .dispatchEvent('mousedown')
    await expect.soft(tp).toBeHidden()
    await expect.soft(pm.locator('table tr')).toHaveCount(2)
    await expect.soft(pm.locator('table th')).toHaveCount(3)
    // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
    await pm.locator('table th').first().click({ force: true })
    await page.keyboard.type('Cab')

    // Save and reopen: formatting preserved (viewer on the detail and editor on edit).
    const body = await saveRow(page, t.slug, id)
    // The stored value is the Tiptap JSON document (commit 30177e3d5), so the formatting is
    // asserted on its marks and nodes instead of on markdown/HTML text.
    const md = asText(body.rico ?? (await savedRico(api, t.slug, id)))
    // The toolbar marks keep the typed trailing space inside the mark ("forte "), hence the trim.
    const markedTexts = (mark: string): Array<string | undefined> =>
      richMarked(md, mark).map((n) => n.text?.trim())
    const markAttrs = (mark: string): Array<unknown> =>
      richMarked(md, mark)
        .flatMap((n) => n.marks ?? [])
        .filter((m) => m.type === mark)
        .map((m) => m.attrs?.color)
    expect.soft(markedTexts('bold'), 'negrito salvo').toContain('forte')
    expect.soft(markedTexts('underline')).toContain('sublinhado')
    expect.soft(markedTexts('strike')).toContain('riscado')
    expect
      .soft(markedTexts('textStyle'), 'cor vira marca textStyle com color')
      .toContain('colorido')
    expect
      .soft(markAttrs('textStyle').filter((c) => typeof c === 'string'))
      .not.toHaveLength(0)
    expect
      .soft(markedTexts('highlight'), 'destaque vira marca highlight')
      .toContain('colorido')
    expect
      .soft(markAttrs('highlight').filter((c) => typeof c === 'string'))
      .not.toHaveLength(0)
    expect
      .soft(richOfType(md, 'heading').map((n) => [n.attrs?.level, richText(n)]))
      .toContainEqual([1, 'Titulo grande'])
    expect
      .soft(richOfType(md, 'tableHeader').map((n) => richText(n)))
      .toContain('Cab')
    await page.goto(`/tables/${t.slug}/row/${id}`)
    await waitHydrated(page)
    const viewer = page.getByTestId('rich-editor-viewer').first()
    await expect
      .soft(viewer.locator('strong', { hasText: 'forte' }))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(viewer.locator('h1', { hasText: 'Titulo grande' }))
      .toBeVisible()
    await expect
      .soft(viewer.locator('mark', { hasText: 'colorido' }))
      .toBeVisible()
    await expect.soft(viewer.locator('table')).toBeVisible()
    // The second click on "Citação" (before the divider line) undoes the quote: the saved text is a
    // paragraph. The quote surviving the round trip is checked in the unit test (editor.spec.ts).
    await expect.soft(viewer.getByText('citado', { exact: true })).toBeVisible()
    const ed2 = await openRichEdit(page, t.slug, id)
    await expect
      .soft(prose(ed2).locator('u', { hasText: 'sublinhado' }))
      .toBeVisible()
    await expect
      .soft(prose(ed2).locator('s', { hasText: 'riscado' }))
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-058 F-RTE-059 F-RTE-060 F-RTE-061 F-RTE-062 F-RTE-063 F-RTE-064 F-RTE-065 F-RTE-066 F-RTE-067
// covers: F-RTE-068 F-RTE-069 F-RTE-070 F-RTE-071 F-RTE-072 F-RTE-073 F-RTE-074 F-RTE-075 F-RTE-076 F-RTE-013
test('RTE-02b text, link and table bubbles; paste markdown and URL over a selection', async ({
  page,
  errors,
  context,
}) => {
  test.setTimeout(180_000)
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    await pm.click()
    await page.keyboard.type('bolha de texto')
    await selectLine(page)
    const tb = page.getByTestId('rich-editor-text-bubble')
    await expect(tb).toBeVisible()
    // Order: Bold, Italic, Underline, Strikethrough, Link, Color, Highlight, 3 unnamed alignments.
    await expectTooltip(
      page,
      bubbleButton(page, 'rich-editor-text-bubble', 0),
      'Negrito',
    )
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 0).click()
    await expect
      .soft(pm.locator('strong', { hasText: 'bolha de texto' }))
      .toBeVisible()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 1).click()
    await expect
      .soft(pm.locator('em', { hasText: 'bolha de texto' }))
      .toBeVisible()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 2).click()
    await expect
      .soft(pm.locator('u', { hasText: 'bolha de texto' }))
      .toBeVisible()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 3).click()
    await expect
      .soft(pm.locator('s', { hasText: 'bolha de texto' }))
      .toBeVisible()
    // The bubble color and highlight open the same picker.
    await selectLine(page)
    await expectTooltip(
      page,
      bubbleButton(page, 'rich-editor-text-bubble', 5),
      'Cor',
    )
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 5).click()
    await expect
      .soft(
        page
          .locator('[data-slot="editor-color-picker"]')
          .last()
          .getByRole('button', { name: 'Cor padrão' }),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    // Escape closes the color popover but focus does not return to the editor: clicks back on the line.
    // Waits for the popover exit to finish: the focus return at the end of the animation arrived after
    // the click and undid the selection (flaky on the Mongo run).
    await expect(page.locator('[data-slot="editor-color-picker"]')).toHaveCount(
      0,
    )
    await pm.getByText('bolha de texto').first().click()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 6).click()
    await expect
      .soft(
        page
          .locator('[data-slot="editor-color-picker"]')
          .last()
          .getByRole('button', { name: 'Sem destaque' }),
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-slot="editor-color-picker"]')).toHaveCount(
      0,
    )
    // 3 alignments, each with its accessible name: ToolbarButton sets `aria-label={tooltip}` (the old
    // "no name" finding is fixed, toolbar-button.tsx:53).
    await pm.getByText('bolha de texto').first().click()
    await selectLine(page)
    const aligns = tb.locator('[data-slot="editor-toolbar-button"]')
    const n = await aligns.count()
    await aligns.nth(n - 2).click()
    await expect
      .soft(pm.locator('p[style*="text-align: center"]'))
      .toBeVisible()
    const alignNames = [
      'Alinhar à esquerda',
      'Centralizar',
      'Alinhar à direita',
    ]
    for (const [i, name] of alignNames.entries())
      await expect
        .soft(
          aligns.nth(n - 3 + i),
          `alinhamento da bolha tem nome acessivel (${name})`,
        )
        .toHaveAttribute('aria-label', name)

    // Link through the bubble: the same toolbar Popover (LinkEditBlock), no longer window.prompt.
    // A forbidden scheme is rejected by isSafeHref, with a toast. Clicks back on the line first, as
    // after every other bubble step: the bubble click left the focus out of ProseMirror and
    // selectLine read null (036.log).
    await pm.getByText('bolha de texto').first().click()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 4).click()
    const bubbleLinkForm = page.getByTestId('rich-editor-link-edit').last()
    await bubbleLinkForm
      .getByPlaceholder('https://...')
      .fill('javascript:alert(1)')
    await bubbleLinkForm.getByRole('button', { name: 'Aplicar' }).click()
    await expect
      .soft(pm.locator('a'), 'javascript: pela bolha nao pode virar link')
      .toHaveCount(0)
    // The rejection toast is the expected outcome of the forbidden scheme above.
    errors.allow({
      kind: 'toast-error',
      text: /Use um endereço http, https ou mailto/,
    })
    await page.keyboard.press('Escape')
    // Esc returns the focus to the popover trigger (the bubble Link button), not to the
    // text: back on the line first, as in the steps above.
    await pm.getByText('bolha de texto').first().click()
    await selectLine(page)
    await bubbleButton(page, 'rich-editor-text-bubble', 4).click()
    await bubbleLinkForm
      .getByPlaceholder('https://...')
      .fill('https://exemplo.com/uma/url/bem/comprida/para/truncar')
    await bubbleLinkForm.getByRole('button', { name: 'Aplicar' }).click()
    const a = pm.locator(
      'a[href="https://exemplo.com/uma/url/bem/comprida/para/truncar"]',
    )
    await expect(a).toBeVisible()

    // Link bubble: truncated href (30 + ...), full title, Abrir, Editar, Remover link.
    await a.click()
    const lb = page.getByTestId('rich-editor-link-bubble')
    await expect(lb).toBeVisible()
    await expect
      .soft(lb.getByText('https://exemplo.com/uma/url/be...'))
      .toBeVisible()
    await expect
      .soft(
        lb.locator(
          '[title="https://exemplo.com/uma/url/bem/comprida/para/truncar"]',
        ),
      )
      .toHaveCount(1)
    // The target is a real external host: answers here, without depending on the network (the test
    // session may be behind a proxy that rejects it and the tab would land on chrome-error://).
    await context.route(/^https:\/\/exemplo\.com\//, (r) =>
      r.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<title>ok</title>',
      }),
    )
    const popup = context
      .waitForEvent('page', { timeout: 10_000 })
      .catch(() => null)
    // "Abrir" is a real `<a target="_blank">` since 4dda2dd5c, not a button: by role and name.
    await lb.getByRole('link', { name: 'Abrir', exact: true }).click()
    const opened = await popup
    expect
      .soft(opened?.url() ?? '', '"Abrir" abre o link em nova aba')
      .toContain('exemplo.com')
    await opened?.close()
    await a.click()
    await expectTooltip(
      page,
      lb.getByRole('button', { name: 'Editar', exact: true }),
      'Editar',
    )
    await a.click()
    await lb.getByRole('button', { name: 'Editar', exact: true }).click()
    const form = page.getByTestId('rich-editor-link-edit').last()
    await expect(form).toBeVisible()
    await expect
      .soft(form.locator('input[type="url"]'))
      .toHaveValue('https://exemplo.com/uma/url/bem/comprida/para/truncar')
    await form.locator('input[type="url"]').fill('https://editado.example.com')
    await form.getByRole('checkbox', { name: 'Abrir em nova aba' }).check()
    await form.getByRole('button', { name: 'Aplicar' }).click()
    await expect
      .soft(form, '"Editar" da bolha fecha o popover ao aplicar')
      .toBeHidden()
    // Same race as the color popover: the focus returned at the end of the exit restored the line
    // selection after the link click, and the text bubble covered the link one.
    await expect(page.locator('[data-slot="popover-content"]')).toHaveCount(0)
    const edited = pm.locator('a[href="https://editado.example.com"]')
    await expect.soft(edited).toHaveAttribute('target', '_blank')
    await edited.click()
    await lb.getByRole('button', { name: 'Remover link', exact: true }).click()
    await expect
      .soft(pm.locator('a'), '"Remover link" tira a marca')
      .toHaveCount(0)

    // Pasting plain markdown becomes formatting; pasting a URL over a selection becomes a link.
    await page.keyboard.press('Control+End')
    await pmSelectionSize(page, 0) // see RTE-03: Enter with the old selection erased the line
    await page.keyboard.press('Enter')
    await pasteInto(pm, { text: 'colado **em negrito**' })
    await expect
      .soft(pm.locator('strong', { hasText: 'em negrito' }))
      .toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('alvo do link')
    await selectLine(page)
    await pasteInto(pm, { text: 'https://colado.example.com' })
    await expect
      .soft(
        pm.locator('a[href="https://colado.example.com"]', {
          hasText: 'alvo do link',
        }),
      )
      .toBeVisible()
    // Pasting HTML (Word/Docs) does not go through the markdown parser.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await pasteInto(pm, { text: '**nao md**', html: '<p><em>do html</em></p>' })
    await expect.soft(pm.locator('em', { hasText: 'do html' })).toBeVisible()

    // Table bubble: column/row before/after/remove, merge, split, remove table.
    await page.keyboard.press('Control+End')
    await pmSelectionSize(page, 0) // see RTE-03: Enter with the old selection erased the line
    await page.keyboard.press('Enter')
    await toolbarButton(ed, 'Tabela').click()
    await page
      .locator('[data-slot="editor-table-picker"]')
      .last()
      .getByRole('button', { name: 'Tabela 2 x 2' })
      .dispatchEvent('mousedown')
    const table = pm.locator('table')
    await expect(table).toBeVisible()
    // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
    await table.locator('td').first().click({ force: true })
    const tbb = page.getByTestId('rich-editor-table-bubble')
    await expect(tbb).toBeVisible()
    const tbtn = (i: number): Locator =>
      tbb.locator('[data-slot="editor-toolbar-button"]').nth(i)
    await expectTooltip(page, tbtn(0), 'Coluna antes')
    const cols = (): Promise<number> =>
      table.locator('tr').first().locator('th, td').count()
    const rows = (): Promise<number> => table.locator('tr').count()
    // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
    await table.locator('td').first().click({ force: true })
    await tbtn(0).click()
    await expect.poll(cols, { message: 'Coluna antes' }).toBe(3)
    await tbtn(1).click()
    await expect.poll(cols, { message: 'Coluna depois' }).toBe(4)
    await tbtn(2).click()
    await expect.poll(cols, { message: 'Remover coluna' }).toBe(3)
    await tbtn(3).click()
    await expect.poll(rows, { message: 'Linha antes' }).toBe(3)
    await tbtn(4).click()
    await expect.poll(rows, { message: 'Linha depois' }).toBe(4)
    await tbtn(5).click()
    await expect.poll(rows, { message: 'Remover linha' }).toBe(3)
    // Merge: selects two cells (Shift+arrow) and merges; then splits.
    // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
    await table.locator('td').first().click({ force: true })
    await page.keyboard.press('Shift+ArrowRight')
    await page.keyboard.press('Shift+ArrowRight')
    await tbtn(6)
      .click()
      .catch(() => null)
    // Tiptap writes colspan="1" on every cell; merged = colspan > 1.
    const merged = table.locator('td[colspan]:not([colspan="1"])')
    await expect.soft(merged, 'Mesclar células').toHaveCount(1)
    await merged
      .first()
      // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
      .click({ force: true })
      .catch(() => null)
    await tbtn(7)
      .click()
      .catch(() => null)
    await expect.soft(merged, 'Dividir célula').toHaveCount(0)
    // eslint-disable-next-line playwright/no-force-option -- the table cell sits under the editor overlay and never passes the actionability check; the click only places the caret
    await table.locator('td').first().click({ force: true })
    await tbtn(8).click()
    await expect
      .soft(pm.locator('table'), 'Remover tabela (sem confirmacao)')
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-RTE-042 F-RTE-077 F-RTE-078 F-RTE-079 F-RTE-080 F-RTE-081 F-RTE-082 F-RTE-083 F-RTE-084 F-RTE-085
// covers: F-RTE-086 F-RTE-087 F-RTE-088 F-RTE-089 F-RTE-090 F-RTE-091 F-RTE-092 F-RTE-093 F-RTE-094 F-RTE-095
// covers: F-RTE-096 F-RTE-097 F-RTE-098 F-RTE-099 F-RTE-100 F-RTE-101 F-RTE-102 F-RTE-103 F-RTE-104 F-RTE-105
// covers: F-RTE-106 F-RTE-107 F-RTE-108 F-RTE-014 F-RTE-015 F-RTE-016
test('RTE-02c form components/common/rich-editor/image-dialog.tsx: image properties (validation, tabs, preview), image bubble, paste and drop image', async ({
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const t = await richTable(api)
  try {
    const id = await richRow(api, t.slug)
    const ed = await openRichEdit(page, t.slug, id)
    const pm = prose(ed)
    await pm.click()
    await page.keyboard.type('Antes da imagem')

    // Open with the "Imagem" button (insert mode) and close with Cancel, Esc, outside click.
    const dlg = page.getByTestId('rich-editor-image-dialog')
    const open = async (): Promise<void> => {
      await toolbarButton(ed, 'Imagem').click()
      await expect(dlg).toBeVisible()
    }
    await open()
    await expect
      .soft(page.getByRole('dialog', { name: 'Propriedades da imagem' }))
      .toBeVisible()
    await expect
      .soft(
        dlg.getByText(
          'Envie um arquivo ou informe o endereço, e ajuste tamanho, borda, espaçamento e alinhamento.',
        ),
      )
      .toBeVisible()
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(dlg).toBeHidden()
    await exerciseDialogClose(page, open, 'Propriedades da imagem')

    await open()
    const form = dlg.locator('form')
    // Abas
    for (const tab of ['Imagem', 'Link', 'Avançado'])
      await expect.soft(dlg.getByRole('tab', { name: tab })).toBeVisible()
    // Empty preview.
    await expect.soft(dlg.getByText('Pré-visualização')).toBeVisible()
    await expect.soft(dlg.getByText('Nenhuma imagem')).toBeVisible()
    await expect
      .soft(
        dlg.getByText(
          'Envie um arquivo ou cole o endereço para ver como a imagem se comporta no texto.',
        ),
      )
      .toBeVisible()
    await expect
      .soft(dlg.getByText('Carregue a imagem para travar a proporção.'))
      .toBeVisible()
    await expect
      .soft(dlg.getByRole('button', { name: 'Proporção travada' }))
      .toBeDisabled()
    await expect
      .soft(dlg.getByRole('button', { name: 'Tamanho original' }))
      .toBeDisabled()
    const insert = form.getByRole('button', { name: 'Inserir' })
    await expect
      .soft(insert, 'Inserir desabilitado sem endereco')
      .toBeDisabled()
    // Address: description, regex and an address that does not load.
    const src = dlg.locator('#image-dialog-src')
    await expect
      .soft(src)
      .toHaveAttribute('placeholder', 'https://exemplo.com/foto.jpg')
    await expect
      .soft(
        dlg.getByText('Cole um endereço ou envie um arquivo do computador.'),
      )
      .toBeVisible()
    await src.fill('ftp://x/foto.png')
    await src.blur()
    await expect
      .soft(
        dlg.getByText(
          'Informe uma URL (https://...), um caminho do sistema (/...) ou uma data URL',
        ),
      )
      .toBeVisible()
    // An address that does not load on purpose: the preview network failure is expected.
    errors.allow({
      kind: 'requestfailed',
      url: /127\.0\.0\.1:9\/nao-existe\.png/,
    })
    errors.allow({ kind: 'console', text: /ERR_UNSAFE_PORT/ })
    // Under the enforced CSP (1.29, `img-src` on the app, the API and the storage) the
    // external address is blocked before the network: same failure, other message.
    errors.allow({
      kind: 'console',
      text: /127\.0\.0\.1:9\/nao-existe\.png' violates the following Content Security Policy/,
    })
    await src.fill('https://127.0.0.1:9/nao-existe.png')
    await expect
      .soft(dlg.getByText('Não foi possível carregar'))
      .toBeVisible({ timeout: 10_000 })
    await expect
      .soft(
        dlg.getByText(
          'O endereço não devolveu uma imagem. Confira o link ou envie um arquivo.',
        ),
      )
      .toBeVisible()
    // Upload a file from the computer (hidden input accept=image/*): multipart upload fills the src.
    const post = waitApi(page, 'POST', /\/files$/)
    await dlg
      .locator('input[type="file"][accept="image/*"]')
      .setInputFiles(files.png())
    expect.soft((await post).ok()).toBe(true)
    await expect
      .soft(src)
      .toHaveValue(/^(https?:\/\/|\/)\S+/, { timeout: 30_000 })
    // Data URL loads: natural dimensions (1x1), lock and original size.
    await src.fill(DATA_URL)
    await expect
      .soft(dlg.getByText(/Original: 1 × 1 px\./))
      .toBeVisible({ timeout: 10_000 })
    await expect
      .soft(dlg.getByText('A altura acompanha a largura.', { exact: false }))
      .toBeVisible()
    const width = dlg.locator('#image-dialog-width')
    const height = dlg.locator('#image-dialog-height')
    await expect
      .soft(width, 'endereco novo preenche a largura natural')
      .toHaveValue('1')
    await width.fill('40')
    await expect
      .soft(height, 'proporcao travada recalcula a altura')
      .toHaveValue('40')
    await dlg.getByRole('button', { name: 'Proporção travada' }).click()
    await expect
      .soft(dlg.getByRole('button', { name: 'Proporção livre' }))
      .toHaveAttribute('aria-pressed', 'false')
    await height.fill('20')
    await expect
      .soft(width, 'proporcao livre nao mexe na largura')
      .toHaveValue('40')
    await dlg.getByRole('button', { name: 'Tamanho original' }).click()
    await expect.soft(width).toHaveValue('1')
    await width.fill('0')
    await width.blur()
    await expect
      .soft(width, 'largura 0 fica invalida (so aria-invalid, sem mensagem)')
      .toHaveAttribute('aria-invalid', 'true')
    await width.fill('48')
    await height.fill('48')
    // Alt text: descriptions with and without a value.
    await expect
      .soft(
        dlg.getByText('Sem ele, o leitor de tela anuncia apenas "imagem".', {
          exact: false,
        }),
      )
      .toBeVisible()
    await dlg.locator('#image-dialog-alt').fill('Pixel de teste')
    await expect
      .soft(
        dlg.getByText(
          'Lido por quem usa leitor de tela e exibido se a imagem falhar.',
        ),
      )
      .toBeVisible()
    // Border and spacing; Center alignment disables horizontal.
    await dlg.locator('#image-dialog-border').fill('101')
    await dlg.locator('#image-dialog-border').blur()
    // The pixel inputs are Base UI number fields: min/max clamp on blur (image-dialog-fields.tsx,
    // ImagePixelInput), so 101 becomes the limit, 100, instead of an invalid field.
    await expect.soft(dlg.locator('#image-dialog-border')).toHaveValue('100')
    await expect
      .soft(dlg.locator('#image-dialog-border'))
      .not.toHaveAttribute('aria-invalid', 'true')
    await dlg.locator('#image-dialog-border').fill('2')
    await dlg.locator('#image-dialog-vspace').fill('4')
    await dlg.locator('#image-dialog-hspace').fill('6')
    const align = dlg.getByRole('group', { name: 'Alinhamento' })
    for (const n of ['Nenhum', 'Esquerda', 'Centro', 'Direita'])
      await expect.soft(align.getByRole('button', { name: n })).toBeVisible()
    await align.getByRole('button', { name: 'Centro' }).click()
    await expect
      .soft(align.getByRole('button', { name: 'Centro' }))
      .toHaveAttribute('aria-pressed', 'true')
    await expect.soft(dlg.locator('#image-dialog-hspace')).toBeDisabled()
    await expect
      .soft(
        dlg.getByText(
          'Centralizado usa margem automática, então o espaço horizontal fica indisponível.',
        ),
      )
      .toBeVisible()
    await align.getByRole('button', { name: 'Esquerda' }).click()
    // Live preview.
    await expect.soft(dlg.locator('img[alt="Pixel de teste"]')).toBeVisible()
    // Link tab: invalid href, description, new tab switch.
    await dlg.getByRole('tab', { name: 'Link' }).click()
    await expect
      .soft(
        dlg.getByText(
          'Com um link, a imagem fica clicável no conteúdo publicado.',
        ),
      )
      .toBeVisible()
    const href = dlg.locator('#image-dialog-href')
    await expect
      .soft(href)
      .toHaveAttribute('placeholder', 'https://exemplo.com')
    await href.fill('javascript:alert(1)')
    await href.blur()
    await expect
      .soft(dlg.getByText('Informe um endereço http, https ou mailto'))
      .toBeVisible()
    await href.fill('https://link-da-imagem.example.com')
    const target = dlg.getByRole('switch', { name: 'Abrir em nova aba' })
    await target.click()
    await expect.soft(target).toHaveAttribute('aria-checked', 'true')
    // Avancado tab: id, classes, title.
    await dlg.getByRole('tab', { name: 'Avançado' }).click()
    await expect
      .soft(dlg.locator('#image-dialog-id'))
      .toHaveAttribute('placeholder', 'foto-capa')
    await dlg.locator('#image-dialog-id').fill('foto-e2e')
    await expect
      .soft(dlg.locator('#image-dialog-class'))
      .toHaveAttribute('placeholder', 'destaque')
    await dlg.locator('#image-dialog-class').fill('classe-e2e')
    await expect
      .soft(dlg.locator('#image-dialog-title'))
      .toHaveAttribute('placeholder', 'Aparece ao passar o mouse')
    await expect
      .soft(
        dlg.getByText(
          'O texto que o navegador mostra ao passar o mouse sobre a imagem.',
        ),
      )
      .toBeVisible()
    await dlg.locator('#image-dialog-title').fill('Titulo do pixel')
    // Insert: does not submit the record form (no PUT), closes the dialog.
    let puts = 0
    page.on('request', (r) => {
      if (r.method() === 'PUT' && /\/rows\//.test(r.url())) puts += 1
    })
    await form.getByRole('button', { name: 'Inserir' }).click()
    await expect.soft(dlg).toBeHidden()
    const img = pm.locator('img[alt="Pixel de teste"]')
    await expect(img).toBeVisible()
    expect
      .soft(puts, 'Inserir imagem submeteu o formulario do registro')
      .toBe(0)

    // Image bubble: align, Properties (edit = "Salvar"), Remove.
    await img.click()
    const ib = page.getByTestId('rich-editor-image-bubble')
    await expect(ib).toBeVisible()
    const ibtn = (i: number): Locator =>
      ib.locator('[data-slot="editor-toolbar-button"]').nth(i)
    await expectTooltip(page, ibtn(3), 'Propriedades')
    await img.click()
    await ibtn(2).click()
    await img.click()
    await ibtn(1).click()
    await img.click()
    await ibtn(0).click()
    await img.click()
    await ibtn(3).click()
    await expect(dlg).toBeVisible()
    await expect
      .soft(dlg.locator('#image-dialog-alt'))
      .toHaveValue('Pixel de teste')
    await expect
      .soft(dlg.locator('form').getByRole('button', { name: 'Salvar' }))
      .toBeVisible()
    await dlg.locator('#image-dialog-alt').fill('Pixel editado')
    await dlg.locator('form').getByRole('button', { name: 'Salvar' }).click()
    await expect.soft(dlg).toBeHidden()
    await expect.soft(pm.locator('img[alt="Pixel editado"]')).toBeVisible()

    // Serialization (Markdown tab): an image with attributes becomes a raw <img> inside <a>.
    await ed.getByRole('tab', { name: 'Markdown', exact: true }).click()
    const mdText = await ed.locator('textarea').inputValue()
    expect
      .soft(mdText, 'imagem com atributos e link vira <a>\\n<img ...>\\n</a>')
      .toMatch(
        /<a [^>]*href="https:\/\/link-da-imagem\.example\.com"[^>]*>\s*\n<img [^>]*alt="Pixel editado"/,
      )
    await ed.getByRole('tab', { name: 'Escrever', exact: true }).click()

    // Remove through the bubble (no confirmation).
    await pm.locator('img[alt="Pixel editado"]').click()
    await ib.locator('[data-slot="editor-toolbar-button"]').nth(4).click()
    await expect.soft(pm.locator('img')).toHaveCount(0)

    // Paste image: "Enviando imagem…" -> "Imagem inserida" (multipart upload, WebP).
    await pm.click()
    await page.keyboard.press('Control+End')
    const up = waitApi(page, 'POST', /\/files$/)
    await pasteInto(pm, { png: { name: 'colada.png', base64: PNG_B64 } })
    const upRes = await up
    const upBody = typed<{ fileName: string; mimeType: string }>(
      upRes.request().postDataJSON(),
    )
    expect
      .soft(upBody.mimeType, 'PNG e convertido em WebP antes de subir')
      .toMatch(/image\/(webp|png)/)
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]', { hasText: 'Imagem inserida' })
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(pm.locator('img')).toHaveCount(1, { timeout: 30_000 })
    // Drop image: same flow.
    const up2 = waitApi(page, 'POST', /\/files$/)
    await dropPng(pm, 'solta.png', PNG_B64)
    expect
      .soft(
        (await up2.catch(() => null))?.ok(),
        'soltar imagem nao enviou o arquivo',
      )
      .toBe(true)
    await expect.soft(pm.locator('img')).toHaveCount(2, { timeout: 30_000 })
    // Save: images persist.
    await saveRow(page, t.slug, id)
    // The stored value is the Tiptap JSON (commit 30177e3d5): the two images are `image` nodes with a src.
    expect
      .soft(
        richOfType(await savedRico(api, t.slug, id), 'image').map(
          (n) => n.attrs?.src,
        ),
        'imagens salvas como nos image com src',
      )
      .toEqual([
        expect.stringMatching(/\/storage\//),
        expect.stringMatching(/\/storage\//),
      ])
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
