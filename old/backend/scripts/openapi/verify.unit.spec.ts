import { describe, expect, it } from 'vitest'

import { Verify } from '#scripts/openapi/verify'

/**
 * `fast-json-stringify` coerces quietly: a populated document under
 * `type: 'string'` becomes `"[object Object]"` and an undeclared key is
 * dropped. The verify compares the value before and after serialization.
 */
describe('Verify', () => {
  describe('jsonTypeOf', () => {
    it('tells arrays and null apart from objects', () => {
      expect(Verify.jsonTypeOf([])).toBe('array')
      expect(Verify.jsonTypeOf(null)).toBe('null')
      expect(Verify.jsonTypeOf({})).toBe('object')
      expect(Verify.jsonTypeOf('x')).toBe('string')
    })
  })

  describe('isSerializedDate', () => {
    it('accepts a Date turned into the same ISO text', () => {
      const date = new Date('2026-10-16T12:00:00.000Z')

      expect(Verify.isSerializedDate(date, date.toISOString())).toBe(true)
    })

    it('rejects a Date that came out with another value', () => {
      const date = new Date('2026-10-16T12:00:00.000Z')

      expect(Verify.isSerializedDate(date, '2026-10-16')).toBe(false)
      expect(Verify.isSerializedDate(date, '[object Object]')).toBe(false)
    })
  })

  describe('divergences', () => {
    it('finds nothing when serialization keeps the value', () => {
      const value = { name: 'Tabela', tags: ['a'], createdAt: new Date(0) }
      const serialized = {
        name: 'Tabela',
        tags: ['a'],
        createdAt: new Date(0).toISOString(),
      }

      expect(Verify.divergences(value, serialized)).toEqual([])
    })

    it('reports a type coerced by the schema', () => {
      expect(
        Verify.divergences(
          { owner: { _id: '1', name: 'Ana' } },
          { owner: '[object Object]' },
        ),
      ).toEqual(['owner: object -> string'])
    })

    it('reports a key the schema dropped', () => {
      expect(
        Verify.divergences({ name: 'x', secret: 'y' }, { name: 'x' }),
      ).toEqual(['secret: removido'])
    })

    it('ignores an undefined key, which JSON never carries', () => {
      expect(Verify.divergences({ a: undefined }, {})).toEqual([])
    })

    it('checks every item of a list, not only the first', () => {
      expect(
        Verify.divergences(
          [{ ref: '1' }, { ref: { _id: '2' } }],
          [{ ref: '1' }, { ref: '[object Object]' }],
        ),
      ).toEqual(['[1].ref: object -> string'])
    })

    it('names the root when the whole value changed type', () => {
      expect(Verify.divergences([], {})).toEqual(['(raiz): array -> object'])
    })
  })
})
