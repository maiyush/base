import { readFileSync, readdirSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

/**
 * The filter label is interface text (_standards/i18n.md §2): a literal in
 * `name` of a `FilterField` stayed in pt-BR in es and en. It comes from `m.*()`,
 * read on render.
 */
const SRC = new URL('..', import.meta.url)
const LITERAL_FILTER_NAME = /name: '[^']*',\s*\n\s*type: FIELD_TYPE\./

function sourceFiles(): Array<string> {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
    (path) => path.endsWith('.tsx') && !path.includes('.test.'),
  )
}

describe('FilterField labels', () => {
  it('no filter name is a literal', () => {
    const offenders = sourceFiles().filter((path) =>
      LITERAL_FILTER_NAME.test(readFileSync(new URL(path, SRC), 'utf8')),
    )
    expect(offenders).toEqual([])
  })
})
