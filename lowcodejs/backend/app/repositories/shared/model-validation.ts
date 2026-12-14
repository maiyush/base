import type { Document } from 'mongodb'

import type { FieldSpec } from '#core/define-model'
import { type Message, I18nText } from '#core/i18n'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import { ModelCast } from '#repositories/shared/model-cast'

type Specs = Record<string, FieldSpec>

/** The model definition rules (`ModelValidation.required`, `enum`, `validate`) before the write. */
export class ModelValidation {
  /**
   * What Mongoose checked on `save()` and the switch to the driver had
   * dropped: the definition's `ModelValidation.required` and `enum`. Zod covers the HTTP edge, but
   * service, extension, seeder and script write straight to the store — and a
   * `status: 'PENDNG'` stored by one of them only showed up in the filter that never
   * matched.
   *
   * The same rules as Mongoose: `null`/`undefined` only fail on a
   * `ModelValidation.required` field; `enum` does not run over null; a list item is checked through `of`;
   * `object`/`subdocument` go down into `fields`. A key the shape does not declare is
   * `strict`'s business, not this one's.
   *
   * It throws the `MODEL_VALIDATION` refusal with `errors[path]`, and the use-case that
   * translates it (`knownException`) answers 422; the others fall into the 500 that
   * Mongoose's `ValidationError` also produced.
   */
  static validateDocument(fields: Specs, doc: Document, prefix = ''): void {
    for (const [key, spec] of Object.entries(fields)) {
      if (spec.virtual) continue
      ModelValidation.validateValue(spec, doc[key], prefix + key)
    }
  }

  /**
   * `ModelValidation.required` as Mongoose checked it per type: an empty string does not satisfy
   * a required `String` (`checkRequired` looks at `length`), and an empty list
   * does not satisfy a required list.
   */
  private static isMissing(spec: FieldSpec, value: unknown): boolean {
    if (value === undefined || value === null) return true
    if (spec.kind === 'string') return value === ''
    if (spec.kind === 'array') return Array.isArray(value) && value.length === 0
    return false
  }

  /**
   * The operators of an update: `$set`/`$setOnInsert` check the value through the
   * path (dotted included), `$unset` refuses a required field. The
   * list operators (`$push`, `$addToSet`) check the item through `of`.
   */
  static validateUpdate(fields: Specs, update: Document): void {
    for (const operator of ['$set', '$setOnInsert']) {
      const operand: unknown = update[operator]
      if (!ModelCast.isPlainObject(operand)) continue
      for (const [path, value] of Object.entries(operand)) {
        const spec = ModelCast.specAt(fields, path)
        if (spec) ModelValidation.validateValue(spec, value, path)
      }
    }

    const unset: unknown = update.$unset
    if (ModelCast.isPlainObject(unset)) {
      for (const path of Object.keys(unset)) {
        if (ModelCast.specAt(fields, path)?.required)
          throw ModelValidation.required(path)
      }
    }

    for (const operator of ['$push', '$addToSet']) {
      const operand: unknown = update[operator]
      if (!ModelCast.isPlainObject(operand)) continue
      for (const [path, value] of Object.entries(operand)) {
        const spec = ModelCast.specAt(fields, path)
        if (spec?.kind !== 'array') continue
        let items: unknown[] = [value]
        if (ModelCast.isPlainObject(value) && Array.isArray(value.$each))
          items = value.$each
        for (const item of items)
          ModelValidation.validateValue(
            ModelValidation.itemSpec(spec),
            item,
            path,
          )
      }
    }
  }

  private static validateValue(
    spec: FieldSpec,
    value: unknown,
    path: string,
  ): void {
    if (ModelValidation.isMissing(spec, value)) {
      if (spec.required) throw ModelValidation.required(path)
      // A missing inline nested object (`relationship.table`, `source.table`)
      // still has its required children checked: in Mongoose a nested
      // path is validated whenever the document that contains it exists, and
      // `{ relationship: { order: 'asc' } }` without `table` failed on
      // `relationship.table._id`. A missing subdocument (`subdocument`) does not
      // go down — it is its own schema, which only validates when it exists.
      if (value === undefined && spec.kind === 'object' && spec.fields) {
        ModelValidation.validateDocument(spec.fields, {}, `${path}.`)
      }
      return
    }

    if (spec.kind === 'array') {
      if (!Array.isArray(value)) return
      const of = ModelValidation.itemSpec(spec)
      value.forEach((item, index) =>
        ModelValidation.validateValue(of, item, `${path}.${index}`),
      )
      ModelValidation.custom(spec, value, path)
      return
    }

    if (spec.enum && !spec.enum.includes(String(value))) {
      throw ModelValidation.modelValidation(
        { key: 'http.model_enum', params: { path } },
        {
          [path]: `Valor "${String(value)}" não é uma opção válida`,
        },
      )
    }

    if (
      (spec.kind === 'object' || spec.kind === 'subdocument') &&
      spec.fields &&
      ModelCast.isPlainObject(value)
    ) {
      ModelValidation.validateDocument(spec.fields, value, `${path}.`)
    }

    ModelValidation.custom(spec, value, path)
  }

  /** The definition `validate`, over the present value. */
  private static custom(spec: FieldSpec, value: unknown, path: string): void {
    if (!spec.validate) return
    const message = spec.validate(value)
    if (message === null) return
    throw ModelValidation.modelValidation(I18nText.untranslated(message), {
      [path]: message,
    })
  }

  /** The item spec: an `enum` on a list holds for each item, as in `[String]`. */
  private static itemSpec(spec: FieldSpec): FieldSpec {
    const of: FieldSpec = { ...spec.of, kind: spec.of?.kind ?? 'mixed' }
    if (spec.enum && !of.enum) of.enum = spec.enum
    return of
  }

  private static required(path: string): WriteRefusalError {
    return ModelValidation.modelValidation(
      { key: 'http.model_required', params: { path } },
      { [path]: 'Campo obrigatório' },
    )
  }

  private static modelValidation(
    message: Message,
    errors: Record<string, string>,
  ): WriteRefusalError {
    return new WriteRefusalError({
      kind: WRITE_REFUSAL.MODEL_VALIDATION,
      message,
      errors,
    })
  }
}
