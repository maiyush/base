import { describe, expect, it } from 'vitest'

import FieldFilterService from '#services/field-filter/field-filter.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * Rich TEXT_LONG stores the Tiptap JSON document as a string. A plain regex
 * over it matched the structure: searching "paragraph" or "type" found every
 * row. The rich filter matches the text nodes of a document, and the whole
 * value of a legacy (Markdown) one.
 */
const service = fromContainer<FieldFilterService>(FieldFilterService)

function matches(search: string, stored: string): boolean {
  const { $regex, $options } = service().richText(search)
  return new RegExp($regex, $options).test(stored)
}

const doc = JSON.stringify({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Reunião com "Ana"' },
        { type: 'text', marks: [{ type: 'bold' }], text: 'amanhã' },
      ],
    },
  ],
})

describe('field-filter > richText', () => {
  it('finds a word of a text node, ignoring case and accents', () => {
    expect(matches('reuniao', doc)).toBe(true)
    expect(matches('AMANHÃ', doc)).toBe(true)
  })

  it('finds text after an escaped quote', () => {
    expect(matches('Ana', doc)).toBe(true)
  })

  it('does not match the document structure', () => {
    expect(matches('paragraph', doc)).toBe(false)
    expect(matches('type', doc)).toBe(false)
    expect(matches('bold', doc)).toBe(false)
  })

  it('still finds text in a legacy Markdown value, across lines', () => {
    expect(matches('mundo', '# Olá\n\n**mundo**')).toBe(true)
    expect(matches('ausente', '# Olá\n\n**mundo**')).toBe(false)
  })
})
