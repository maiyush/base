import { randomUUID } from 'node:crypto'

import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId } from 'mongodb'

@Service()
export default class IdentifierService {
  // Reads from `OBJECT_ID_REGEX` instead of `ObjectId.isValid`: the driver also
  // accepts any 12-char string, so a label like "Maria Silva!"
  // passed as a valid id.
  isValid(id: string): boolean {
    return OBJECT_ID_REGEX.test(id)
  }

  generate(): string {
    return randomUUID()
  }

  objectId(): ObjectId {
    return new ObjectId()
  }
}
