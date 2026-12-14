import type { JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

@Service()
export default class TypeGuardService {
  /**
   * An object **or array**, and the raw `typeof value === 'object' && value !== null`
   * that was repeated in 12 files. An array passes; whoever needs to exclude arrays
   * uses `isPlainObject`.
   */
  isRecord(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null
  }

  /** Like `isRecord`, but an array does not pass. */
  isPlainObject(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }
}
