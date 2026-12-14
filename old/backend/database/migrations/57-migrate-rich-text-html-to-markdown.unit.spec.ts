import { describe, expect, it } from 'vitest'

import { RichTextHtml } from './_shared.rich-text-html'

const turndown = RichTextHtml.buildTurndown()
const convert = (value: string): string | null =>
  RichTextHtml.htmlToMarkdown(turndown, value)

/** 57's converter: only HTML with a block tag changes. */
describe('migration 57: legacy HTML converter', () => {
  it('returns null for what is already markdown or has only inline tags', () => {
    expect(convert('**negrito** e _italico_')).toBeNull()
    expect(convert('texto com <u>sublinhado</u>')).toBeNull()
  })

  it('converts blocks, keeping the inline islands of the new format', () => {
    expect(convert('<p>a <u>b</u> <mark>c</mark></p>')).toBe(
      'a <u>b</u> <mark>c</mark>',
    )
    expect(
      convert('<p><span class="mention" data-id="1">@ana</span></p>'),
    ).toBe('<span class="mention" data-id="1">@ana</span>')
  })

  it('a plain image becomes markdown and a formatted one stays HTML', () => {
    expect(convert('<p><img src="/a.png" alt="A" title="T"></p>')).toBe(
      '![A](/a.png "T")',
    )
    expect(convert('<p><img src="/a.png" style="float:left"></p>')).toBe(
      '<img src="/a.png" style="float:left">',
    )
  })

  it('a linked image becomes an HTML block with a line break', () => {
    expect(convert('<p><a href="/x"><img src="/a.png"></a></p>')).toBe(
      '<a href="/x">\n<img src="/a.png">\n</a>',
    )
  })
})
