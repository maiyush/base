// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import { describe, expect, it } from 'vitest'

import { RichTextImage, RichTextSchema } from './rich-text-schema.js'
import type { ImageAttributes } from './rich-text-schema.js'

function attributes(overrides: Partial<ImageAttributes> = {}): ImageAttributes {
  return {
    src: 'https://exemplo.test/foto.webp',
    alt: null,
    title: null,
    width: null,
    height: null,
    border: null,
    hspace: null,
    vspace: null,
    align: null,
    href: null,
    target: null,
    id: null,
    class: null,
    ...overrides,
  }
}

function parse(value: string | null): JSONContent {
  const parsed: unknown = JSON.parse(value ?? 'null')
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('not a document')
  }
  return parsed
}

/** The nodes of a document, depth first. */
function nodes(doc: JSONContent): JSONContent[] {
  return [doc, ...(doc.content ?? []).flatMap((child) => nodes(child))]
}

/**
 * The link scheme guard Tiptap consults before accepting a link.
 * `defaultValidate` returns true here because what is under test is our layer:
 * Tiptap's built-in list also accepts `ftp:`, `sms:` and `xmpp:`.
 */
describe('RichTextSchema.isAllowedLinkUri', () => {
  const ctx = { defaultValidate: (): boolean => true }

  it('accepts http, https and mailto, and refuses tel', () => {
    expect(RichTextSchema.isAllowedLinkUri('https://exemplo.test', ctx)).toBe(
      true,
    )
    expect(RichTextSchema.isAllowedLinkUri('mailto:a@b.com', ctx)).toBe(true)
    expect(RichTextSchema.isAllowedLinkUri('tel:+551199999', ctx)).toBe(false)
  })

  it('rejects javascript:, even with a tab in the middle', () => {
    expect(RichTextSchema.isAllowedLinkUri('javascript:alert(1)', ctx)).toBe(
      false,
    )
    expect(RichTextSchema.isAllowedLinkUri('java\tscript:alert(1)', ctx)).toBe(
      false,
    )
  })

  it('rejects what Tiptap would accept by default', () => {
    expect(RichTextSchema.isAllowedLinkUri('ftp://exemplo.test', ctx)).toBe(
      false,
    )
    expect(RichTextSchema.isAllowedLinkUri('sms:+551199999', ctx)).toBe(false)
  })

  it('does not override the Tiptap verdict', () => {
    expect(
      RichTextSchema.isAllowedLinkUri('https://exemplo.test', {
        defaultValidate: (): boolean => false,
      }),
    ).toBe(false)
  })
})

/**
 * The mark color enters a `style` attribute in the Markdown/HTML modes. The
 * guard lets through what the picker produces and rejects what would close
 * the attribute.
 */
describe('RichTextSchema.safeCssColor', () => {
  it('accepts hex, rgb(), hsl() and color names', () => {
    expect(RichTextSchema.safeCssColor('#ff0000')).toBe('#ff0000')
    expect(RichTextSchema.safeCssColor('rgb(255, 0, 0)')).toBe('rgb(255, 0, 0)')
    expect(RichTextSchema.safeCssColor('hsla(0, 100%, 50%, 0.5)')).toBe(
      'hsla(0, 100%, 50%, 0.5)',
    )
    expect(RichTextSchema.safeCssColor('red')).toBe('red')
  })

  it('rejects what would close the attribute or open another declaration', () => {
    expect(RichTextSchema.safeCssColor('red" onmouseover="alert(1)')).toBeNull()
    expect(RichTextSchema.safeCssColor('red; background:url(x)')).toBeNull()
    expect(RichTextSchema.safeCssColor('')).toBeNull()
    expect(RichTextSchema.safeCssColor(null)).toBeNull()
  })
})

describe('RichTextImage', () => {
  it('does not generate a style for an unformatted image', () => {
    expect(RichTextImage.buildStyle(attributes())).toBeNull()
  })

  it('translates border, alignment and spacing', () => {
    const style = RichTextImage.buildStyle(
      attributes({ border: 2, align: 'right', hspace: 16, vspace: 8 }),
    )

    expect(style).toBe(
      'border:2px solid currentColor;float:right;margin-inline:16px;margin-block:8px',
    )
  })

  it('centered ignores hspace, which the automatic margin takes', () => {
    const style = RichTextImage.buildStyle(
      attributes({ align: 'center', hspace: 16 }),
    )

    expect(style).toBe('display:block;margin-inline:auto')
  })

  it('any formatting takes the image out of plain markdown', () => {
    expect(RichTextImage.isPlain(attributes({ alt: 'Montanha' }))).toBe(true)
    expect(RichTextImage.isPlain(attributes({ border: 1 }))).toBe(false)
    expect(
      RichTextImage.isPlain(attributes({ href: 'https://exemplo.test' })),
    ).toBe(false)
  })

  it('an unformatted image stays markdown', () => {
    expect(RichTextImage.buildMarkdown(attributes({ alt: 'Montanha' }))).toBe(
      '![Montanha](https://exemplo.test/foto.webp)',
    )
  })

  it('a formatted image becomes raw <img>', () => {
    const markdown = RichTextImage.buildMarkdown(
      attributes({ alt: 'Montanha', width: 480, border: 2, align: 'left' }),
    )

    expect(markdown).toBe(
      '<img src="https://exemplo.test/foto.webp" alt="Montanha" width="480"' +
        ' style="border:2px solid currentColor;float:left">',
    )
  })

  it('with a link the style goes on the <a>, which is what floats', () => {
    const markdown = RichTextImage.buildMarkdown(
      attributes({
        align: 'right',
        href: 'https://destino.test',
        target: '_blank',
      }),
    )

    // The line break is what makes the `<a>` count as an HTML block: without it the
    // parser treats the anchor as inline HTML and drops the image, which is a block.
    expect(markdown).toBe(
      '<a href="https://destino.test" target="_blank" rel="noopener noreferrer"' +
        ' style="line-height:0;float:right">\n' +
        '<img src="https://exemplo.test/foto.webp">\n</a>',
    )
  })

  it('the height goes as an inline style on the <img>, even with a link', () => {
    // Tailwind's preflight puts `height: auto` on every <img>, and the attribute
    // loses to any CSS: without the inline style, the chosen height never applied.
    expect(
      RichTextImage.buildMarkdown(attributes({ width: 300, height: 50 })),
    ).toBe(
      '<img src="https://exemplo.test/foto.webp" width="300" height="50"' +
        ' style="height:50px">',
    )

    const linked = RichTextImage.buildMarkdown(
      attributes({ height: 50, align: 'right', href: 'https://destino.test' }),
    )
    expect(linked).toContain('<a href="https://destino.test"')
    expect(linked).toContain(' style="line-height:0;float:right">')
    expect(linked).toContain(
      '<img src="https://exemplo.test/foto.webp" height="50" style="height:50px">',
    )
  })

  it('escapes quotes in alt so the attribute does not break', () => {
    const markdown = RichTextImage.buildMarkdown(
      attributes({ alt: 'Foto "boa"', border: 1 }),
    )

    expect(markdown).toContain('alt="Foto &quot;boa&quot;"')
  })

  it('declares every attribute the dialog edits', () => {
    // The toolbar's `insertContent({ type: 'image', attrs })` rejects an attribute
    // the node does not declare. A new dialog field without its pair here would break
    // insertion, and without this assertion it would break silently.
    const schema = getSchema(RichTextSchema.extensions())
    const declared = Object.keys(schema.nodes.image?.spec.attrs ?? {})

    expect(declared.sort()).toEqual(Object.keys(attributes()).sort())
  })
})

/**
 * Migration 89 rewrites legacy Markdown and HTML as the Tiptap document. The
 * schema is the editor's, so what the editor keeps survives the conversion.
 */
describe('RichTextSchema.toDocument', () => {
  it('leaves empty values and documents alone, which makes it idempotent', () => {
    expect(RichTextSchema.toDocument('')).toBeNull()
    expect(RichTextSchema.toDocument('   ')).toBeNull()

    const converted = RichTextSchema.toDocument('**negrito**')
    expect(converted).not.toBeNull()
    expect(RichTextSchema.toDocument(converted ?? '')).toBeNull()
  })

  it('turns Markdown into the document, with marks', () => {
    const doc = parse(RichTextSchema.toDocument('# Titulo\n\n**negrito**'))

    expect(doc.type).toBe('doc')
    expect(doc.content?.[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 1 },
    })
    expect(doc.content?.[1]?.content?.[0]).toMatchObject({
      text: 'negrito',
      marks: [{ type: 'bold' }],
    })
  })

  it('keeps the HTML islands: mention and formatted image', () => {
    const markdown =
      'Oi <span class="mention" data-id="u1" data-label="Ana">@Ana</span>\n\n' +
      '<img src="https://exemplo.test/foto.webp" width="480" style="border:2px solid currentColor;float:left">'
    const all = nodes(parse(RichTextSchema.toDocument(markdown)))

    expect(all.find((node) => node.type === 'mention')?.attrs).toMatchObject({
      id: 'u1',
      label: 'Ana',
    })
    expect(all.find((node) => node.type === 'image')?.attrs).toMatchObject({
      src: 'https://exemplo.test/foto.webp',
      width: 480,
      border: 2,
      align: 'left',
    })
  })

  it('reads legacy HTML', () => {
    const doc = parse(
      RichTextSchema.toDocument('<h2>Titulo</h2><p>Ola <u>mundo</u></p>'),
    )

    expect(doc.content?.[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 2 },
    })
    expect(doc.content?.[1]?.content?.[1]).toMatchObject({
      text: 'mundo',
      marks: [{ type: 'underline' }],
    })
  })
})
