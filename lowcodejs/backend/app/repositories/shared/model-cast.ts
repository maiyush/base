import { ObjectId, type Document } from 'mongodb'

import type { FieldSpec } from '#core/define-model'
import { ObjectIds } from '#repositories/shared/object-id'

/**
 * The casting Mongoose did on its own and the driver does not: the id arrives
 * as text from the use-case and from the payload, and in the database it is an `ObjectId`. Without this
 * `{ _id: '...' }` silently matches zero documents. The shape comes from the model's
 * `FieldSpec`, and only the fields declared as `objectId` (or `date`,
 * or `number`) are converted — the rest passes as it is.
 */

type Specs = Record<string, FieldSpec>

/**
 * `strictIds`: text that is not an ObjectId in an `objectId` field **throws**
 * (400 `INVALID_ID`), like the CastError Mongoose threw when storing. It is
 * the write mode (insert and update); read and filter let it pass — a
 * filter with a crooked id matches nothing, and an old document with garbage in a ref
 * field still needs to be read.
 */
export type CastOptions = { strictIds?: boolean }

export const WRITE: CastOptions = { strictIds: true }

const SUBDOCUMENT_BASE = new Set(['_id', 'createdAt', 'updatedAt'])

const LOGICAL = new Set(['$and', '$or', '$nor'])
const ELEMENT_OPERATORS = new Set(['$eq', '$ne', '$gt', '$gte', '$lt', '$lte'])
const LIST_OPERATORS = new Set(['$in', '$nin', '$all'])

const FIELD_OPERATORS = new Set([
  '$set',
  '$setOnInsert',
  '$min',
  '$max',
  '$inc',
])
const LIST_UPDATE_OPERATORS = new Set(['$push', '$addToSet'])

/** The document and the filter in the shape the model declares (the old ODM casting). */
export class ModelCast {
  /**
   * The value as a document, the same object (whoever mutates the result mutates the
   * original), or `{}` for what is not an object: JS's `Object(value)` without the
   * `any` TypeScript gives it.
   */
  static documentOf(value: unknown): Document {
    if (typeof value === 'object' && value !== null) return value
    return {}
  }

  static isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) return false
    const proto: unknown = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
  }

  /**
   * The spec of a dotted path (`members.user`, `groups.0`,
   * `relationship.table._id`). A numeric list index is skipped; a list without an
   * index goes down to `of`.
   */
  static specAt(fields: Specs, path: string): FieldSpec | undefined {
    const segments = path.split('.')
    let current: FieldSpec | undefined
    let scope: Specs | undefined = fields

    for (const segment of segments) {
      if (/^\d+$/.test(segment) && current?.kind === 'array') {
        current = current.of
        scope = current?.fields
        continue
      }

      // Inside `mixed` there is no shape: any path belongs to the field
      // (`_schema.nome`, `tableSettings.<id>`), as Mongoose treated a
      // path under `Schema.Types.Mixed`. Without this `strict` would discard the `$set`.
      if (current?.kind === 'mixed') return current

      if (!scope) return undefined
      current = scope[segment]
      if (!current) return undefined

      // `members.user`: the subdocument list is crossed through the item.
      let inner = current
      while (inner.kind === 'array' && inner.of) inner = inner.of
      scope = inner.fields
    }

    return current
  }

  /** The spec of a document key: direct, or through the path when dotted. */
  private static specOfKey(fields: Specs, key: string): FieldSpec | undefined {
    if (key.includes('.')) return ModelCast.specAt(fields, key)
    return fields[key]
  }

  static castValue(
    spec: FieldSpec | undefined,
    value: unknown,
    options: CastOptions = {},
  ): unknown {
    if (!spec || value === null || value === undefined) return value

    switch (spec.kind) {
      case 'objectId':
        if (value instanceof ObjectId) return value
        if (typeof value === 'string' && ObjectIds.isObjectId(value))
          return ObjectIds.toObjectId(value)
        // A populated document in place of the id (`groups[].fields` of a table
        // read and rewritten): Mongoose stored the `_id`, and that is what is wanted.
        if (ModelCast.isPlainObject(value) && '_id' in value)
          return ModelCast.castValue(spec, value._id, options)
        if (options.strictIds) throw ObjectIds.invalidId(value)
        return value
      case 'date': {
        if (value instanceof Date) return value
        if (typeof value === 'string' || typeof value === 'number') {
          const date = new Date(value)
          if (!Number.isNaN(date.getTime())) return date
        }
        return value
      }
      case 'number': {
        if (typeof value === 'string' && value.trim() !== '') {
          const number = Number(value)
          if (!Number.isNaN(number)) return number
        }
        return value
      }
      case 'boolean': {
        // The Mongoose cast to `Boolean`: `'true'`/`'false'`, `1`/`0`.
        if (typeof value === 'boolean') return value
        if (value === 'true' || value === 1 || value === '1') return true
        if (value === 'false' || value === 0 || value === '0') return false
        return value
      }
      case 'string': {
        // A number and a boolean in a `String` path became text in Mongoose (the kanban
        // order, a `private` sent as `'true'`); an object did not.
        if (typeof value === 'number' || typeof value === 'boolean')
          return String(value)
        return value
      }
      case 'array':
        if (Array.isArray(value))
          return value.map((item) =>
            ModelCast.castValue(spec.of, item, options),
          )
        // A loose element: it is what a `{ groups: id }` filter means.
        return ModelCast.castValue(spec.of, value, options)
      case 'object':
        if (ModelCast.isPlainObject(value) && spec.fields) {
          return ModelCast.castDocument(spec.fields, value, options)
        }
        return value
      case 'subdocument':
        if (ModelCast.isPlainObject(value) && spec.fields) {
          return ModelCast.stampSubdocument(
            spec,
            ModelCast.castDocument(spec.fields, value, options),
            options,
          )
        }
        return value
      case 'mixed':
        return value
      default: {
        const unreachable: never = spec.kind
        return unreachable
      }
    }
  }

  /**
   * What Mongoose gave a new subdocument: its own `_id` and the
   * timestamps, when the schema declares them. It only fills what is missing — the item
   * that came from a read already has them.
   */
  private static stampSubdocument(
    spec: FieldSpec,
    doc: Document,
    options: CastOptions = {},
  ): Document {
    const out: Document = { ...doc }
    if (spec.withId) {
      // The item `_id` is not in `spec.fields`, so `ModelCast.castDocument` does not
      // see it: the hex the screen returns on an existing item needs to become an ObjectId
      // here, otherwise the `$pull`/`$set` by `_id` silently matches zero items.
      if (out._id === undefined) out._id = new ObjectId()
      else out._id = ModelCast.castValue({ kind: 'objectId' }, out._id, options)
    }
    if (spec.timestamps) {
      const now = new Date()
      if (out.createdAt === undefined) out.createdAt = now
      if (out.updatedAt === undefined) out.updatedAt = now
      // An item read from Postgres arrives from `jsonb_agg` with the dates in ISO; the
      // consumer expects a `Date`, like the root item.
      for (const key of ['createdAt', 'updatedAt']) {
        if (typeof out[key] === 'string')
          out[key] = ModelCast.castValue({ kind: 'date' }, out[key])
      }
    }
    return out
  }

  private static strictValue(
    spec: FieldSpec | undefined,
    value: unknown,
  ): unknown {
    if (!spec) return value
    if (spec.kind === 'array' && Array.isArray(value)) {
      return value.map((item) => ModelCast.strictValue(spec.of, item))
    }
    if (
      (spec.kind === 'subdocument' || spec.kind === 'object') &&
      spec.fields &&
      ModelCast.isPlainObject(value)
    ) {
      const inner = ModelCast.strictDocument(
        spec.fields,
        value,
        SUBDOCUMENT_BASE,
      )
      return inner
    }
    return value
  }

  /**
   * The schema `strict`: a key the shape does not declare is discarded, in the
   * document and inside a subdocument (group item). A dotted `$set`
   * path stays if it resolves. Without this the dynamic payload of a row would store
   * any key the client sent.
   */
  static strictDocument(
    fields: Specs,
    doc: Document,
    extra: ReadonlySet<string> = new Set(),
  ): Document {
    const out: Document = {}
    for (const [key, value] of Object.entries<unknown>(doc)) {
      if (extra.has(key)) {
        out[key] = value
        continue
      }
      const spec = ModelCast.specOfKey(fields, key)
      if (!spec) continue
      out[key] = ModelCast.strictValue(spec, value)
    }
    return out
  }

  /** A whole document (or subdocument), through the declared shape. */
  static castDocument(
    fields: Specs,
    doc: Document,
    options: CastOptions = {},
  ): Document {
    const out: Document = { ...doc }
    for (const [key, value] of Object.entries(doc)) {
      // A dotted key in a document is a `$set` case; it resolves through the path.
      const spec = ModelCast.specOfKey(fields, key)
      if (spec) out[key] = ModelCast.castValue(spec, value, options)
    }
    return out
  }

  /**
   * The `updatedAt` of a subdocument with `timestamps` in a `$set`: Mongoose
   * (`applyTimestampsToChildren`) stamped each `groups` item rewritten
   * by the update; the cast only filled what was missing, and the edited item stayed
   * with the date it was born.
   */
  static touchSubdocuments(fields: Specs, set: Document): Document {
    const now = new Date()
    const out: Document = { ...set }
    for (const [key, value] of Object.entries(set)) {
      const spec = ModelCast.specOfKey(fields, key)
      if (!spec) continue
      if (
        spec.kind === 'subdocument' &&
        spec.timestamps &&
        ModelCast.isPlainObject(value)
      ) {
        out[key] = { ...value, updatedAt: now }
      } else if (
        spec.kind === 'array' &&
        spec.of?.kind === 'subdocument' &&
        spec.of.timestamps &&
        Array.isArray(value)
      ) {
        out[key] = value.map((item: unknown) => {
          if (!ModelCast.isPlainObject(item)) return item
          return { ...item, updatedAt: now }
        })
      }
    }
    return out
  }

  /** The element spec: the `of` of a list, or the field itself. */
  private static elementSpec(
    spec: FieldSpec | undefined,
  ): FieldSpec | undefined {
    if (spec?.kind === 'array') return spec.of
    return spec
  }

  private static castCondition(
    spec: FieldSpec | undefined,
    condition: unknown,
  ): unknown {
    if (!spec) return condition

    if (
      ModelCast.isPlainObject(condition) &&
      Object.keys(condition).some((key) => key.startsWith('$'))
    ) {
      const out: Record<string, unknown> = {}
      for (const [operator, operand] of Object.entries(condition)) {
        if (ELEMENT_OPERATORS.has(operator)) {
          out[operator] = ModelCast.castValue(spec, operand)
        } else if (LIST_OPERATORS.has(operator) && Array.isArray(operand)) {
          // The element of a list is the field itself — or the item, if it is a list.
          const element = ModelCast.elementSpec(spec)
          out[operator] = operand.map((item) =>
            ModelCast.castValue(element, item),
          )
        } else if (operator === '$not') {
          out[operator] = ModelCast.castCondition(spec, operand)
        } else if (
          operator === '$elemMatch' &&
          ModelCast.isPlainObject(operand)
        ) {
          const item = ModelCast.elementSpec(spec)
          out[operator] = operand
          if (item?.fields)
            out[operator] = ModelCast.castFilter(item.fields, operand)
        } else {
          out[operator] = operand
        }
      }
      return out
    }

    return ModelCast.castValue(spec, condition)
  }

  /** A query filter, with `$and`/`$or`/`$nor` and per-field operators. */
  static castFilter(fields: Specs, filter: Document): Document {
    const out: Document = {}
    for (const [key, value] of Object.entries(filter)) {
      if (LOGICAL.has(key) && Array.isArray(value)) {
        // A clause that is not an object goes on raw to the driver, which refuses it.
        out[key] = value.map((clause: unknown) => {
          if (!ModelCast.isPlainObject(clause)) return clause
          return ModelCast.castFilter(fields, clause)
        })
      } else if (key.startsWith('$')) {
        // Only the logical ones above pass at the top. `$where` and `$function` execute
        // JavaScript on the database server and `$expr` compares field with field;
        // nothing in the code uses them, and a filter that comes from outside with them cannot
        // go on raw to the driver.
        throw new Error(`Operador de topo nao permitido no filtro: ${key}`)
      } else {
        out[key] = ModelCast.castCondition(ModelCast.specAt(fields, key), value)
      }
    }
    return out
  }

  /** An update document: operators with a dotted path, or a replacement. */
  static castUpdate(fields: Specs, update: Document): Document {
    if (Array.isArray(update)) {
      const pipeline: unknown[] = update
      return pipeline
    }
    const hasOperator = Object.keys(update).some((key) => key.startsWith('$'))
    if (!hasOperator) return ModelCast.castDocument(fields, update, WRITE)

    const out: Document = {}
    for (const [operator, operand] of Object.entries<unknown>(update)) {
      if (!ModelCast.isPlainObject(operand)) {
        out[operator] = operand
        continue
      }

      if (FIELD_OPERATORS.has(operator)) {
        out[operator] = ModelCast.castDocument(fields, operand, WRITE)
      } else if (LIST_UPDATE_OPERATORS.has(operator)) {
        const casted: Record<string, unknown> = {}
        for (const [path, value] of Object.entries(operand)) {
          const item = ModelCast.elementSpec(ModelCast.specAt(fields, path))
          if (ModelCast.isPlainObject(value) && Array.isArray(value.$each)) {
            casted[path] = {
              ...value,
              $each: value.$each.map((entry) =>
                ModelCast.castValue(item, entry, WRITE),
              ),
            }
          } else {
            casted[path] = ModelCast.castValue(item, value, WRITE)
          }
        }
        out[operator] = casted
      } else if (operator === '$pull') {
        const casted: Record<string, unknown> = {}
        for (const [path, value] of Object.entries(operand)) {
          const item = ModelCast.elementSpec(ModelCast.specAt(fields, path))
          if (ModelCast.isPlainObject(value) && item?.fields) {
            casted[path] = ModelCast.castFilter(item.fields, value)
          } else {
            casted[path] = ModelCast.castCondition(item, value)
          }
        }
        out[operator] = casted
      } else {
        out[operator] = operand
      }
    }
    return out
  }

  /**
   * A list and an object declared as a **value** (`default: []`) come out cloned: the
   * 20 points of the definitions that declare them that way delivered the same
   * instance to every document and every `entity()` — mutating `table.groups` of
   * one read mutated the default of all the following ones.
   */
  private static isDefaultFactory(value: unknown): value is () => unknown {
    return typeof value === 'function'
  }

  private static defaultOf(spec: FieldSpec): unknown {
    if (ModelCast.isDefaultFactory(spec.default)) return spec.default()
    if (Array.isArray(spec.default) || ModelCast.isPlainObject(spec.default))
      return structuredClone(spec.default)
    return spec.default
  }

  /**
   * Fills what the new document did not bring. It goes down into present object and subdocument
   * (and into list items), as Mongoose did.
   */
  static applyDefaults(fields: Specs, doc: Document): Document {
    const out: Document = { ...doc }
    for (const [key, spec] of Object.entries(fields)) {
      if (spec.virtual) continue
      if (out[key] === undefined && spec.default !== undefined) {
        out[key] = ModelCast.defaultOf(spec)
      }
      // A list without a value and without its own default is born empty, like every Mongoose
      // array path: a missing `table.fields` became `undefined.filter`.
      if (out[key] === undefined && spec.kind === 'array') out[key] = []
      // An inline-declared object without a value: Mongoose materialized it when
      // some inner path had a default (`counters: { processed: 0 }`),
      // and `minimize` erased what stayed empty. The same rule here.
      if (out[key] === undefined && spec.kind === 'object' && spec.fields) {
        const inner = ModelCast.applyDefaults(spec.fields, {})
        if (Object.keys(inner).length > 0) out[key] = inner
      }
      const value: unknown = out[key]
      if (spec.fields && ModelCast.isPlainObject(value)) {
        out[key] = ModelCast.applyDefaults(spec.fields, value)
      } else if (
        spec.kind === 'array' &&
        spec.of?.fields &&
        Array.isArray(value)
      ) {
        const item = spec.of.fields
        out[key] = value.map((entry: unknown) => {
          if (!ModelCast.isPlainObject(entry)) return entry
          return ModelCast.applyDefaults(item, entry)
        })
      }
    }
    return out
  }

  /** `{ password: 0 }`: the projection that removes the `hidden` fields from the read. */
  static hiddenProjection(fields: Specs): Record<string, 0> {
    const projection: Record<string, 0> = {}
    for (const [key, spec] of Object.entries(fields)) {
      if (spec.hidden) projection[key] = 0
    }
    return projection
  }
}
