import type { Document } from 'mongodb'

import type { FieldSpec } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelValidation } from '#repositories/shared/model-validation'

/** The update in the shape the driver stores. */
export class ModelUpdate {
  /**
   * The caller's update as both drivers execute it: cast of the values through the
   * shape, an implicit `$set` for an update without an operator (the Mongo driver refuses;
   * Mongoose accepted), `strict` over `$set`/`$setOnInsert` (on by
   * default in every definition; `strict: false` turns it off), and the validation of
   * `required`/`enum`.
   *
   * It was private to `ScopedCollection`, and the Postgres collection compiled the
   * raw update: a key outside the shape, which Mongo silently discarded, became
   * `Update num path que a tabela nao tem` and 500. A pipeline update (list)
   * comes back as it is — only Mongo understands it.
   */
  static normalizeUpdate(
    fields: Record<string, FieldSpec>,
    update: Document,
    options: { strict: boolean; touchSubdocuments?: boolean },
  ): Document | Document[] {
    let cast = ModelCast.castUpdate(fields, update)
    if (Array.isArray(cast)) {
      const pipeline: unknown[] = cast
      return pipeline
    }
    const hasOperator = Object.keys(cast).some((key) => key.startsWith('$'))
    if (!hasOperator) cast = { $set: cast }
    if (options.strict) {
      for (const operator of ['$set', '$setOnInsert']) {
        const operand: unknown = cast[operator]
        if (ModelCast.isPlainObject(operand))
          cast[operator] = ModelCast.strictDocument(fields, operand)
      }
    }
    // The `updatedAt` of the subdocuments rewritten by `$set` (`Table.groups`),
    // as Mongoose stamped on update. Rows not: `RowService` stamps only
    // the edited item, as the document `save()` did.
    const set: unknown = cast.$set
    if (options.touchSubdocuments !== false && ModelCast.isPlainObject(set))
      cast.$set = ModelCast.touchSubdocuments(fields, set)
    ModelValidation.validateUpdate(fields, cast)
    return cast
  }
}
