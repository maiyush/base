import { describe, expect, it } from 'vitest'

import { buildMentionMarkdown } from './mention'

/**
 * The mention is stored as raw HTML inside the markdown, and both `id` and
 * `label` come from the mentioned account. The account name is chosen at
 * sign-up, which is open, so it is attacker input.
 */
describe('buildMentionMarkdown', () => {
  it('does not let the account name close the attribute and open a tag', () => {
    const markdown = buildMentionMarkdown({
      id: 'u1',
      label: 'a"><script>alert(1)</script>',
    })

    expect(markdown).not.toContain('<script')
    expect(markdown).not.toContain('"><')
    expect(markdown).toContain('&quot;&gt;&lt;script&gt;')
  })

  it('escapes the id, which today goes raw into the attribute', () => {
    const markdown = buildMentionMarkdown({
      id: '1"><img src=x onerror=alert(1)>',
      label: 'Ana',
    })

    expect(markdown).not.toContain('<img')
    expect(markdown).not.toContain('onerror=alert(1)>')
    expect(markdown).toContain('data-id="1&quot;&gt;&lt;img')
  })

  it('escapes & before the others, without double escaping', () => {
    const markdown = buildMentionMarkdown({ id: 'u1', label: 'A & B' })

    expect(markdown).toContain('data-label="A &amp; B"')
    expect(markdown).not.toContain('&amp;amp;')
  })

  it('keeps a plain mention intact', () => {
    const markdown = buildMentionMarkdown({ id: 'u1', label: 'Ana Silva' })

    expect(markdown).toBe(
      '<span class="mention" data-id="u1" data-label="Ana Silva">@Ana Silva</span>',
    )
  })

  it('keeps markdown escaping in the visible text, not in the attribute', () => {
    const markdown = buildMentionMarkdown({ id: 'u1', label: 'Ana]Silva' })

    expect(markdown).toContain('data-label="Ana]Silva"')
    expect(markdown).toContain('>@Ana\\]Silva<')
  })
})
