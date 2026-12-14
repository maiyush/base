import { describe, expect, it } from 'vitest'

import { resolveEntryHref } from './entry-list'

/**
 * The `url` of a vault entry is free text: any channel member
 * writes whatever they want, and the list renders it for everyone who opens the vault.
 * A `javascript:` saved there was stored XSS on click.
 *
 * The guard lives in the resolver because the list shows the address in two places
 * (table and card) and nothing prevents a third; one of them forgetting the
 * check would give no symptom at all until someone clicked.
 */
describe('resolveEntryHref', () => {
  it('lets the legitimate navigation address through', () => {
    expect(resolveEntryHref('https://exemplo.test/painel')).toBe(
      'https://exemplo.test/painel',
    )
    expect(resolveEntryHref('http://exemplo.test')).toBe('http://exemplo.test')
  })

  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['javascript com caixa trocada', 'JaVaScRiPt:alert(1)'],
    ['javascript com espaco antes', '  javascript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['vbscript:', 'vbscript:msgbox(1)'],
  ])('rejects %s', (_caso, url) => {
    expect(resolveEntryHref(url)).toBeNull()
  })
})
