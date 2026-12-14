import { describe, expect, it } from 'vitest'

import { FieldRules, UNSAFE_PATH_REGEX } from './field-rules.js'

/**
 * Both patterns read values with no length cap: an imported spreadsheet cell
 * and a row payload (up to the 1 MiB body). A backtracking form turned one
 * crafted value into seconds of a frozen event loop for every tenant.
 */
describe('field-rules value patterns', () => {
  const LONG = 100_000
  const BUDGET_MS = 1_000

  it('FieldRules.parseLocalizedNumber keeps reading currency, sign and separators', () => {
    expect(FieldRules.parseLocalizedNumber('R$ 651,11')).toBe('651.11')
    expect(FieldRules.parseLocalizedNumber('1.234,56')).toBe('1234.56')
    expect(FieldRules.parseLocalizedNumber('31,50')).toBe('31.5')
    expect(FieldRules.parseLocalizedNumber('$ 1.234,56')).toBe('1234.56')
    expect(FieldRules.parseLocalizedNumber('1,234.56')).toBe('1234.56')
    expect(FieldRules.parseLocalizedNumber('- 12')).toBe('-12')
    expect(FieldRules.parseLocalizedNumber('R$ -  5')).toBe('-5')
    expect(FieldRules.parseLocalizedNumber('abc')).toBeNull()
  })

  it('FieldRules.parseLocalizedNumber runs in linear time on a run of blanks', () => {
    const started = performance.now()
    expect(FieldRules.parseLocalizedNumber(`$${' '.repeat(LONG)}a,`)).toBeNull()
    expect(performance.now() - started).toBeLessThan(BUDGET_MS)
  })
})

/**
 * A field slug is a schema path and a row key; the sandbox and the raw row
 * import write by it. `.` nests and `$` opens an operator, and a prototype key
 * reaches `Object.prototype` of whatever object is built from it (F4b-09).
 */
describe('UNSAFE_PATH_REGEX', () => {
  it('refuses the prototype keys as a whole path', () => {
    expect(UNSAFE_PATH_REGEX.test('__proto__')).toBe(true)
    expect(UNSAFE_PATH_REGEX.test('constructor')).toBe(true)
  })

  // An own `prototype` key is inert on a plain object, and the schema
  // builder's `in` always let it through: installed fields carry this slug.
  it('keeps prototype, which existing fields use', () => {
    expect(UNSAFE_PATH_REGEX.test('prototype')).toBe(false)
  })

  it('keeps refusing . and $, and keeps the ordinary slugs', () => {
    expect(UNSAFE_PATH_REGEX.test('a.b')).toBe(true)
    expect(UNSAFE_PATH_REGEX.test('$where')).toBe(true)
    expect(UNSAFE_PATH_REGEX.test('nome')).toBe(false)
    expect(UNSAFE_PATH_REGEX.test('_id')).toBe(false)
    expect(UNSAFE_PATH_REGEX.test('construtor')).toBe(false)
    expect(UNSAFE_PATH_REGEX.test('constructor-name')).toBe(false)
  })
})
