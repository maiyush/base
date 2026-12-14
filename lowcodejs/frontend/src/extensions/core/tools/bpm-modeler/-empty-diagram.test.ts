// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { emptyDmn } from './-empty-diagram'

/**
 * The element name goes into an attribute of the initial DMN XML. Only quotes
 * were escaped: `&` or `<` in the name generated invalid XML, and the editor opened
 * blank.
 */
describe('emptyDmn', () => {
  it('generates valid XML with & and < in the name', () => {
    const xml = emptyDmn('Aprovação & Compra <urgente>')
    const parsed = new DOMParser().parseFromString(xml, 'application/xml')

    expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)
    const decision = parsed.getElementsByTagName('decision')[0]
    expect(decision?.getAttribute('name')).toBe('Aprovação & Compra <urgente>')
  })

  it('still escapes quotes', () => {
    const xml = emptyDmn('Decisão "A"')
    const parsed = new DOMParser().parseFromString(xml, 'application/xml')

    expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)
  })
})
