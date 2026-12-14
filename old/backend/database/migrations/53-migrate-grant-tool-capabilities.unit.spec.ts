import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Capability } from './_shared.capability'

/** The pure part of the capability grants (53, 55, 58). */
describe('migration 53: granted capabilities', () => {
  it('reads the seeder name and description and rejects a slug outside it', () => {
    expect(Capability.capabilityOf('USE_CLONE_TABLE')).toEqual({
      slug: 'USE_CLONE_TABLE',
      name: expect.any(String),
      description: expect.anything(),
    })
    expect(() => Capability.capabilityOf('NAO_EXISTE')).toThrow()
  })

  it('toObjectIds drops the invalid id', () => {
    const id = new ObjectId()
    expect(Capability.toObjectIds([String(id), 'lixo'])).toEqual([id])
  })

  it('channelHolders merges the channel owner and members (55)', () => {
    expect(
      [
        ...Capability.channelHolders({ owner: 'a', members: ['b', 'a'] }),
      ].sort(),
    ).toEqual(['a', 'b'])
    expect(Capability.channelHolders({}).size).toBe(0)
  })
})
