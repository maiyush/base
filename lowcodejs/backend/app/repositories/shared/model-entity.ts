import { ObjectId, type Document } from 'mongodb'

import type { Derive, FieldSpec } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'

/** The document read in the model read shape. */
export class ModelEntity {
  /**
   * Document -> domain entity: what `toJSON: { flattenObjectIds: true }`
   * did. Every `ObjectId` becomes text, at any depth (populated refs
   * included); `Date` stays; `__v` and the `hidden` fields vanish.
   */
  private static flatten(value: unknown): unknown {
    if (value instanceof ObjectId) return value.toHexString()
    if (value instanceof Date) return value
    if (Array.isArray(value))
      return value.map((item) => ModelEntity.flatten(item))
    if (typeof value === 'object' && value !== null) {
      if (!ModelCast.isPlainObject(value)) return value
      const out: Record<string, unknown> = {}
      for (const [key, item] of Object.entries(value))
        out[key] = ModelEntity.flatten(item)
      return out
    }
    return value
  }

  static toEntity<T>(
    fields: Record<string, FieldSpec>,
    doc: Document,
    options: { keepHidden?: boolean; derive?: Derive } = {},
  ): T {
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(doc)) {
      if (key === '__v') continue
      if (fields[key]?.hidden && !options.keepHidden) continue
      out[key] = ModelEntity.flatten(value)
    }
    // The virtuals (Storage `url`), as `toJSON: { virtuals: true }` did.
    if (options.derive) Object.assign(out, options.derive(doc))
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: the driver Document becomes the domain entity, the same conversion as the old `toJSON<T>()`
    return out as T
  }
}
