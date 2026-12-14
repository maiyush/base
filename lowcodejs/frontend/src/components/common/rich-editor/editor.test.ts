// @vitest-environment jsdom
//
// Required, not a detail: the HTML parser embedded in markdown uses
// `window.DOMParser`. Without it the content's `<img>`/`<span>`/`<mark>` come
// back as literal text, the round-trip "passes" by accident and the test stops
// guarding exactly what it exists to guard.
import { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import { MarkdownManager } from '@tiptap/markdown'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { RichTextRenderer } from '#/components/common/rich-text'

import { buildEditorExtensions } from './editor'
import { buildMentionExtension } from './extensions/mention'

/**
 * The Markdown of the editor's Markdown/HTML modes (the stored value is JSON,
 * see "stored JSON round-trip" below).
 *
 * The editor's markdown has **islands of raw HTML**: formatted image, image
 * with link and mention only survive this way, and color, highlight and
 * underline travel the same path because `++x++` and `==x==` are not GFM and
 * `textStyle` has no built-in serializer.
 *
 * What is asserted here is **stability**, not a literal text: the first
 * serialization normalizes (list marker, table spacing), and the second one must
 * match the first. That is the invariant the user feels (opening and saving
 * without editing must not touch the content) and the only one that does not
 * depend on guessing the normalized form of each construct.
 *
 * Along with it comes the list of what must **survive**: that is what catches
 * the dropped image, the color silently erased and `++x++` leaking literally.
 */
describe('stored markdown round-trip', () => {
  const SOURCE = [
    '## Titulo da secao',
    '',
    'Texto com **negrito**, *italico*, <u>sublinhado</u>, ' +
      '<span style="color: rgb(255, 0, 0)">vermelho</span>, ' +
      '<mark data-color="#ffee00" style="background-color: #ffee00; color: inherit">destaque</mark>, ' +
      '<span class="mention" data-id="u1" data-label="Ana">@Ana</span> ' +
      'e [link](https://exemplo.test) e ' +
      '<a href="https://nova.test" target="_blank" rel="noopener noreferrer">nova aba</a>.',
    '',
    '<img src="https://exemplo.test/a.webp" alt="Foto" width="480" style="border:2px solid currentColor;float:left">',
    '',
    '<a href="https://destino.test" target="_blank" rel="noopener noreferrer" style="line-height:0">',
    '<img src="https://exemplo.test/b.webp">',
    '</a>',
    '',
    '![Simples](https://exemplo.test/c.webp)',
    '',
    '| a | b |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '- um',
    '- dois',
  ].join('\n')

  function serialize(markdown: string): string {
    const editor = new Editor({
      extensions: buildEditorExtensions('', buildMentionExtension()),
      content: markdown,
      contentType: 'markdown',
    })
    const output = editor.getMarkdown().trim()
    editor.destroy()
    return output
  }

  const once = serialize(SOURCE)

  it('opening and saving without editing does not touch the content', () => {
    expect(serialize(once)).toBe(once)
  })

  it('keeps the image with link, which is the one the parser would drop', () => {
    // `<a ...><img ...></a>` on a single line is not an HTML block: it would become
    // a paragraph with inline HTML and the `image` node, which is a block, would be dropped.
    expect(once).toContain('https://exemplo.test/b.webp')
    expect(once).toContain('href="https://destino.test"')
  })

  it('keeps the formatted image and the plain image', () => {
    expect(once).toContain('width="480"')
    expect(once).toContain('border:2px solid currentColor')
    expect(once).toContain('![Simples](https://exemplo.test/c.webp)')
  })

  it('keeps the mention with the id the notification reads', () => {
    expect(once).toContain('class="mention"')
    expect(once).toContain('data-id="u1"')
  })

  it('keeps the new-tab link with target and rel (RTE-03)', () => {
    expect(once).toContain(
      '<a href="https://nova.test" target="_blank" rel="noopener noreferrer">nova aba</a>',
    )
  })

  it('keeps color, highlight and underline as HTML, not as non-GFM syntax', () => {
    expect(once).toContain('<u>sublinhado</u>')
    expect(once).toContain('color: rgb(255, 0, 0)')
    expect(once).toContain('<mark data-color="#ffee00"')
    expect(once).not.toContain('++')
    expect(once).not.toContain('==destaque==')
  })

  it('keeps the quote (blockquote) and the horizontal rule', () => {
    const out = serialize('> citado\n\n---\n\ndepois')
    expect(out).toMatch(/^> citado$/m)
    expect(out).toMatch(/^(---|\*\*\*|___)$/m)
    expect(out).toContain('depois')
  })

  it('keeps table, list and markdown link', () => {
    // The serializer aligns the columns (`| a   | b   |`), so the comparison
    // collapses spacing before looking. What is under test is the table
    // surviving the round-trip, not the cell width; requiring the exact spelling
    // tied the test to a formatting decision of the serializer.
    const withoutAlignment = once.replace(/ {2,}/g, ' ')

    expect(withoutAlignment).toContain('| a | b |')
    expect(withoutAlignment).toContain('| 1 | 2 |')
    expect(once).toContain('[link](https://exemplo.test)')
    expect(once).toContain('um')
    expect(once).toContain('dois')
  })
})

/**
 * The stored value is Tiptap JSON. What the editor writes must read back
 * through the static renderer, and Markdown from outside must reach the
 * same JSON shape through `MarkdownManager` without an editor.
 */
describe('stored JSON round-trip', () => {
  const MARKDOWN =
    'Text with **bold**, <u>underline</u> and ' +
    '<span class="mention" data-id="u1" data-label="Ana">@Ana</span>.'

  function editorDoc(markdown: string): JSONContent {
    const editor = new Editor({
      extensions: buildEditorExtensions(''),
      content: markdown,
      contentType: 'markdown',
    })
    const doc = editor.getJSON()
    editor.destroy()
    return doc
  }

  it('renders the JSON the editor emits through the static renderer', () => {
    const doc = editorDoc(MARKDOWN)
    const html = renderToStaticMarkup(RichTextRenderer.render(doc))

    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<u>underline</u>')
    expect(html).toContain('data-id="u1"')
  })

  it('converts Markdown to JSON and back without an editor', () => {
    const manager = new MarkdownManager({
      extensions: buildEditorExtensions(''),
    })
    const json = manager.parse(MARKDOWN)

    // The editor fills default attrs (`textAlign: null`); the rendered
    // output is what has to match.
    expect(renderToStaticMarkup(RichTextRenderer.render(json))).toBe(
      renderToStaticMarkup(RichTextRenderer.render(editorDoc(MARKDOWN))),
    )
    const markdown = manager.serialize(json)
    expect(markdown).toContain('**bold**')
    expect(markdown).toContain('<u>underline</u>')
    expect(markdown).toContain('data-id="u1"')
  })
})
