import { describe, expect, it } from 'vitest'

import { VALIDATION_TOKEN_MODEL } from '#models/validation-token'

/**
 * The recovery code is valid for 10 minutes, and the document (with the code in
 * clear text) stayed forever in the collection.
 */
describe('validation-token > faxina', () => {
  it('has a TTL on createdAt, above the code validity', () => {
    const ttl = VALIDATION_TOKEN_MODEL.indexes?.find(
      (index) => 'createdAt' in index.keys,
    )
    const seconds = ttl?.options?.expireAfterSeconds ?? 0
    expect(seconds).toBeGreaterThan(10 * 60)
  })
})
