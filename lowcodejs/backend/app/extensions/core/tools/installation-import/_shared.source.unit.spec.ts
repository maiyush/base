import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { isOptionFieldType, parseSourceFilter } from './_shared.source'

describe('parseSourceFilter', () => {
  it('returns no filter for an empty value', () => {
    expect(parseSourceFilter(null)).toEqual({})
    expect(parseSourceFilter(undefined)).toEqual({})
    expect(parseSourceFilter('')).toEqual({})
  })

  it('returns no filter for invalid JSON instead of failing the job', () => {
    expect(parseSourceFilter('{status:')).toEqual({})
  })

  it('returns no filter for JSON that is not an object', () => {
    expect(parseSourceFilter('null')).toEqual({})
    expect(parseSourceFilter('[1, 2]')).toEqual({})
    expect(parseSourceFilter('"texto"')).toEqual({})
    expect(parseSourceFilter('42')).toEqual({})
  })

  it('drops top-level operators that run code on the source server', () => {
    const filter = JSON.stringify({
      $where: 'sleep(1000)',
      $expr: { $eq: [1, 1] },
      status: 'ativo',
    })

    expect(parseSourceFilter(filter)).toEqual({ status: 'ativo' })
  })

  it('keeps a per-field predicate with operators inside it', () => {
    const filter = JSON.stringify({ status: { $ne: null } })

    expect(parseSourceFilter(filter)).toEqual({ status: { $ne: null } })
  })
})

describe('isOptionFieldType', () => {
  it('is true for the types that store option ids', () => {
    expect(isOptionFieldType(FIELD_TYPE.DROPDOWN)).toBe(true)
    expect(isOptionFieldType(FIELD_TYPE.CATEGORY)).toBe(true)
  })

  it('is false for other types, including unknown ones from an old source', () => {
    expect(isOptionFieldType(FIELD_TYPE.TEXT_SHORT)).toBe(false)
    expect(isOptionFieldType('LEGACY_TYPE')).toBe(false)
  })
})
