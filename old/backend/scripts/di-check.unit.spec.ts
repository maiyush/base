import { describe, expect, it } from 'vitest'

import { DiCheck } from '#scripts/di-check'

/**
 * The container fails quietly: without `design:paramtypes` the injected field
 * is `undefined` and the error shows up far from its cause. The check reads
 * every resolved service for that hole.
 */
describe('DiCheck.missingDependencies', () => {
  it('names every field the container left undefined', () => {
    expect(
      DiCheck.missingDependencies({
        table: undefined,
        logger: {},
        storage: undefined,
      }),
    ).toEqual(['table', 'storage'])
  })

  it('accepts null and falsy values as resolved', () => {
    expect(
      DiCheck.missingDependencies({ cache: null, retries: 0, name: '' }),
    ).toEqual([])
  })

  it('returns nothing for a service without fields', () => {
    expect(DiCheck.missingDependencies({})).toEqual([])
  })
})
