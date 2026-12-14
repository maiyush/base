import { describe, expect, it } from 'vitest'

import { IdentifierFake } from './identifier.fake'
import IdentifierService from './identifier.service'

describe('IdentifierService', () => {
  it('accepts only hex ObjectId, not a 12-character label', () => {
    const ids = new IdentifierService()

    expect(ids.isValid('00000000000000000000aa01')).toBe(true)
    expect(ids.isValid('Maria Silva!')).toBe(false)
  })

  it('generates new UUID and ObjectId on every call', () => {
    const ids = new IdentifierService()

    expect(ids.generate()).not.toBe(ids.generate())
    expect(ids.isValid(ids.objectId().toHexString())).toBe(true)
  })
})

describe('IdentifierFake', () => {
  it('honors the contract and swaps the random for a counter', () => {
    // The service `implements` the contract: conformity is the type check.
    const ids: IdentifierService = new IdentifierFake()

    expect([ids.generate(), ids.generate()]).toEqual(['id-1', 'id-2'])
    expect(ids.objectId().toHexString()).toBe('000000000000000000000003')
  })

  it('mantem a validacao real', () => {
    const ids = new IdentifierFake()

    expect(ids.isValid(ids.objectId().toHexString())).toBe(true)
    expect(ids.isValid('id-1')).toBe(false)
  })
})
