import { describe, expect, it } from 'vitest'

import { RichText } from './rich-text.js'

/**
 * Rich content is stored as the Tiptap JSON document (`frontend.md` §8);
 * rows written before that still hold Markdown with HTML islands. Every
 * consumer that shows the text outside the viewer (CSV cell, notification
 * excerpt, empty-message check) reads both.
 */
const doc = JSON.stringify({
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Title' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Hello ' },
        { type: 'text', marks: [{ type: 'bold' }], text: 'world' },
        { type: 'mention', attrs: { id: 'u1', label: 'Ana' } },
      ],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'line' },
        { type: 'hardBreak' },
        { type: 'text', text: 'break' },
      ],
    },
  ],
})

describe('RichText.toPlainText', () => {
  it('reads the text nodes of a Tiptap document', () => {
    expect(RichText.toPlainText(doc)).toBe('Title Hello world@Ana line break')
  })

  it('keeps one line per block when asked', () => {
    expect(RichText.toPlainText(doc, { keepLines: true })).toBe(
      'Title\nHello world@Ana\nline\nbreak',
    )
  })

  it('still strips legacy Markdown with HTML islands', () => {
    expect(
      RichText.toPlainText('## Hi **there** <span class="mention">@Ana</span>'),
    ).toBe('Hi there @Ana')
  })

  it('treats a JSON that is not a document as text', () => {
    expect(RichText.toPlainText('{"a":1}')).toBe('{"a":1}')
  })

  it('reads an empty document as empty', () => {
    expect(RichText.toPlainText('{"type":"doc","content":[]}')).toBe('')
  })
})

describe('RichText.excerpt', () => {
  it('cuts the plain text and adds the ellipsis on a full cut', () => {
    expect(RichText.excerpt(doc, 5, { ellipsis: true })).toBe('Title...')
  })
})

describe('RichText.fromPlainText', () => {
  it('builds one paragraph per line, as a stored document', () => {
    expect(JSON.parse(RichText.fromPlainText('a\n\nb'))).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
      ],
    })
  })
})

/**
 * Legacy text reaches the stripper with large bounds: a forum message up to
 * 1 MiB (empty-message check), a TEXT_LONG cell in the CSV export. The global
 * regexes it used rescanned to the end of the string from every `<` or `[`.
 */
describe('RichText legacy stripping cost', () => {
  const LONG = 200_000
  const BUDGET_MS = 1_000

  it.each([
    ['a run of `<`', '<'.repeat(LONG)],
    ['a run of `[`', '['.repeat(LONG)],
    ['a run of image openers', '![]('.repeat(LONG / 4)],
    ['openers closed once at the end', `${'['.repeat(LONG)}]x)`],
  ])('reads %s in linear time', (_label, value) => {
    const started = performance.now()
    RichText.toPlainText(value)
    expect(performance.now() - started).toBeLessThan(BUDGET_MS)
  })

  it('keeps the result of the regexes it replaced', () => {
    expect(RichText.toPlainText('a <b>b</b> <c')).toBe('a b <c')
    expect(RichText.toPlainText('x ![alt](src) [txt](href) [y]z')).toBe(
      'x txt [y]z',
    )
    expect(RichText.toPlainText('[a [b](c) d')).toBe('a [b d')
    expect(RichText.stripTags('<p>oi</p> <', '')).toBe('oi <')
  })
})

/**
 * Every destination a rich text value links to, in the stored document or in
 * the legacy Markdown and HTML, so the writer can refuse an unsafe one
 * (`frontend.md` §8, "Link em conteúdo rico").
 */
describe('RichText.hrefs', () => {
  const doc = (content: ReadonlyArray<object>) =>
    JSON.stringify({ type: 'doc', content })

  it('reads the link marks and the image link of a document', () => {
    const value = doc([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'oi',
            marks: [{ type: 'link', attrs: { href: 'https://a.test' } }],
          },
        ],
      },
      { type: 'image', attrs: { src: '/x.png', href: 'mailto:a@b.test' } },
    ])

    expect(RichText.hrefs(value)).toEqual(['https://a.test', 'mailto:a@b.test'])
  })

  it('reads the legacy Markdown and HTML links', () => {
    expect(
      RichText.hrefs('[a](https://a.test) <a href="javascript:alert(1)">b</a>'),
    ).toEqual(['javascript:alert(1)', 'https://a.test'])
  })

  it('has none in plain text', () => {
    expect(RichText.hrefs('sem link')).toEqual([])
    expect(RichText.hrefs(doc([{ type: 'paragraph' }]))).toEqual([])
  })
})
