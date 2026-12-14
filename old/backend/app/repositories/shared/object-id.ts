import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'

import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'

/** The Mongo id: recognizing, converting and reading it from a ref. */
export class ObjectIds {
  /** `true` for what the driver accepts as an id: `ObjectId`, or 24 hex. */
  static isObjectId(value: unknown): value is string | ObjectId {
    if (value instanceof ObjectId) return true
    return typeof value === 'string' && OBJECT_ID_REGEX.test(value)
  }

  /**
   * The `INVALID_ID` refusal (400, and not 500): it is Mongoose's CastError, which the
   * error-handler already translated into an invalid request. Whoever converts an id that
   * came from outside without validating gets the right response instead of bringing down the
   * request.
   */
  static invalidId(value: unknown): WriteRefusalError {
    return new WriteRefusalError({
      kind: WRITE_REFUSAL.INVALID_ID,
      value: String(value),
    })
  }

  /** Throws on a value that is not an id: the caller should have validated already. */
  static toObjectId(value: string | ObjectId): ObjectId {
    if (value instanceof ObjectId) return value
    if (!OBJECT_ID_REGEX.test(value)) throw ObjectIds.invalidId(value)
    return new ObjectId(value)
  }

  static toObjectIdOrNull(
    value: string | ObjectId | null | undefined,
  ): ObjectId | null {
    if (value == null) return null
    return ObjectIds.toObjectId(value)
  }

  /** The id of a document, or of a value that is already an id, as text. */
  static idOf(value: { _id: unknown } | string | ObjectId): string {
    if (typeof value === 'string') return value
    if (value instanceof ObjectId) return value.toHexString()
    return String(value._id)
  }

  /**
   * The id of any value as text, or `null` when there is no id: `ObjectId`,
   * text, or a populated document (goes down into `_id`). It is what the populate uses to
   * collect ids from a path, where garbage is not an error.
   */
  static idOfOrNull(value: unknown): string | null {
    if (value instanceof ObjectId) return value.toHexString()
    if (typeof value === 'string') return value
    if (typeof value !== 'object' || value === null) return null
    // An `ObjectId` from another copy of `bson` does not pass `instanceof`, and its
    // `_id` getter returns itself: going down into `_id` would recurse endlessly.
    if (ObjectIds.isForeignObjectId(value)) return value.toHexString()
    if ('_id' in value) return ObjectIds.idOfOrNull(value._id)
    return null
  }

  /** An `ObjectId` from another copy of `bson`: same shape, another class. */
  private static isForeignObjectId(
    value: object,
  ): value is { toHexString: () => string } {
    return (
      '_bsontype' in value &&
      (value._bsontype === 'ObjectId' || value._bsontype === 'ObjectID') &&
      'toHexString' in value &&
      typeof value.toHexString === 'function'
    )
  }

  /**
   * The id of a stored reference (row `creator`): text, a raw `ObjectId` or a
   * populated document with `_id`. `null` for missing. Lenient on purpose:
   * it does not check the format, so it does not serve where `[object Object]` needs to be
   * refused (the forum has its strict version).
   */
  static refId(value: unknown): string | null {
    if (value === null || value === undefined) return null
    if (typeof value === 'string') return value
    if (typeof value !== 'object') return null
    // Lenient on purpose (see above): the `_id` text, or that of the object
    // itself when there is no id, even if it comes out `[object Object]`.
    let subject: unknown = value
    const id: unknown = Reflect.get(value, '_id')
    if (id !== null && id !== undefined) subject = id
    return String(subject)
  }
}
