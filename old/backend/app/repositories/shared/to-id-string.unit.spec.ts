import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { ObjectIds } from '#repositories/shared/object-id'

/**
 * The table and menu export writes ids into the package through the core `ObjectIds.idOfOrNull`
 * (it was the `toIdString` of `tables-import-export`). A populated document with `_id`
 * as `ObjectId` (read raw from the driver) became "[object Object]", and the package
 * import lost the reference.
 */
describe('idOfOrNull (exported package ids)', () => {
  const id = new ObjectId()

  it('string passes as is', () => {
    expect(ObjectIds.idOfOrNull(id.toHexString())).toBe(id.toHexString())
  })

  it('ObjectId becomes the hex', () => {
    expect(ObjectIds.idOfOrNull(id)).toBe(id.toHexString())
  })

  it('populated document with string _id', () => {
    expect(ObjectIds.idOfOrNull({ _id: id.toHexString(), name: 'x' })).toBe(
      id.toHexString(),
    )
  })

  it('populated document with ObjectId _id', () => {
    expect(ObjectIds.idOfOrNull({ _id: id, name: 'x' })).toBe(id.toHexString())
  })

  it('empty becomes null', () => {
    expect(ObjectIds.idOfOrNull(null)).toBeNull()
  })
})
