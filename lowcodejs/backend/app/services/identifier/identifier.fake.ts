import { ObjectId } from 'mongodb'

import IdentifierService from './identifier.service'

/**
 * The real identifier service with a counter in place of randomness, for unit
 * specs (`domain.md` §10: mock only the random): `generate()` answers
 * `id-1`, `id-2`…, `objectId()` the counter in hex, and `isValid` stays the
 * real check.
 */
export class IdentifierFake extends IdentifierService {
  private sequence = 0

  override generate(): string {
    this.sequence += 1
    return `id-${this.sequence}`
  }

  override objectId(): ObjectId {
    this.sequence += 1
    return new ObjectId(this.sequence.toString(16).padStart(24, '0'))
  }
}
