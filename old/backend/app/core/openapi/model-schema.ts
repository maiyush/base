import type { FieldSpec } from '#core/define-model'
import { ModelRegistry } from '#core/define-model'

import type { ModelResource, SchemaObject } from './types'

/**
 * Model definition -> response JSON Schema.
 *
 * The body of a response is the serialized document with the relations the
 * store preloads. Describing it in a second place — one JSON Schema block per
 * operation, which is what the 184 `*.schema.ts` did — was keeping the same
 * contract written twice, and the divergence showed up as wrong
 * documentation or, worse, as a field erased from the response by the serializer.
 * Never as a compile error.
 *
 * The source is each model's `defineModel` (`app/core/define-model.ts`), which is
 * typed against the domain entity: a field that exists in one and not in the other
 * does not compile.
 *
 * | Question                      | Where the answer is  |
 * | ----------------------------- | -------------------- |
 * | Which fields exist            | `definition.fields`  |
 * | The type of each one          | `spec.kind`          |
 * | The accepted values           | `spec.enum`          |
 * | Which model is on the other side | `spec.ref`        |
 * | Derived field                 | `spec.virtual`       |
 */

const STRING: SchemaObject = { type: 'string' }
const DATE: SchemaObject = { type: 'string', format: 'date-time' }

/**
 * Stored type -> JSON Schema node, for those that depend on nothing beyond
 * their own name.
 *
 * `objectId` becomes `string` because `toEntity` (like `flattenObjectIds` before
 * it) serializes `_id` and the refs as text. `mixed` becomes an open object — it is
 * the `_schema` of `models/table.ts`, which holds the low-code configuration and
 * has no fixed shape by design. An empty schema does not coerce — saying
 * `type: 'object'` would make the serializer turn `['a','b']` into `{"0":"a","1":"b"}`.
 */
const PRIMITIVES: Readonly<Record<string, SchemaObject>> = {
  string: STRING,
  number: { type: 'number' },
  boolean: { type: 'boolean' },
  date: DATE,
  objectId: STRING,
  mixed: {},
}

/** A model definition turned into the JSON Schema of its response. */
export class OpenApiModelSchema {
  private static readonly isStringArray = (
    value: unknown,
  ): value is string[] => {
    if (!Array.isArray(value)) return false
    return value.every((item) => typeof item === 'string')
  }

  /**
   * A non-required field may arrive null, and the Fastify serializer swaps the
   * null for the type's empty value — `""` for text, `0` for number, `[]` for
   * list. It is the same defect the kernel already works around on input
   * (`start/kernel.ts`), on the other side of the request.
   */
  private static readonly markNullable = (
    node: SchemaObject,
    spec: FieldSpec,
  ): SchemaObject => {
    if (spec.required) return node
    // `nullable` without `type` makes ajv throw when compiling the serializer; the
    // open node (`mixed`) already accepts null.
    if (!node.type) return node
    return { ...node, nullable: true }
  }

  /** The node of a field, without considering a declared relation. */
  private static readonly fromSpec = (spec: FieldSpec): SchemaObject => {
    if (spec.kind === 'array')
      return OpenApiModelSchema.markNullable(
        OpenApiModelSchema.fromArray(spec),
        spec,
      )
    if (spec.kind === 'subdocument') {
      return OpenApiModelSchema.markNullable(
        OpenApiModelSchema.fromSubdocument(spec),
        spec,
      )
    }
    // An object declared inline is neither nullable nor open: it only groups
    // fields, as Mongoose assembled from the dotted paths.
    if (spec.kind === 'object') {
      return {
        type: 'object',
        properties: OpenApiModelSchema.propertiesOf(spec.fields ?? {}),
      }
    }

    // Undeclared ref: unknown shape, so no type.
    if (spec.ref) return { ...REFERENCE }

    const node: SchemaObject = { ...PRIMITIVES[spec.kind] }
    if (OpenApiModelSchema.isStringArray(spec.enum)) node.enum = spec.enum

    return OpenApiModelSchema.markNullable(node, spec)
  }

  private static readonly fromArray = (spec: FieldSpec): SchemaObject => {
    const item = spec.of
    if (!item) {
      return {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      }
    }
    if (item.kind === 'subdocument') {
      return { type: 'array', items: OpenApiModelSchema.fromSubdocument(item) }
    }
    // List of refs — `table.fields`. Same reasoning as the scalar case: the item
    // may be the id or the populated document.
    if (item.ref) return { type: 'array', items: { ...REFERENCE } }

    return { type: 'array', items: OpenApiModelSchema.fromSpec(item) }
  }

  /**
   * A subdocument — `field.relationship`, `table.methods`, the item of
   * `table.groups[]`.
   *
   * It comes out open for the same reason as the root, and the rule holds at **every**
   * level: Fastify's `response` is a serialization whitelist, so a closed nested
   * object erases from the response what the subschema did not foresee. Derivation
   * describes; it does not restrict.
   */
  private static readonly fromSubdocument = (spec: FieldSpec): SchemaObject => {
    const properties: Record<string, SchemaObject> = {}
    if (spec.withId) properties._id = { ...STRING, nullable: true }
    Object.assign(
      properties,
      OpenApiModelSchema.propertiesOf(spec.fields ?? {}),
    )
    if (spec.timestamps) {
      properties.createdAt = { ...DATE, nullable: true }
      properties.updatedAt = { ...DATE, nullable: true }
    }
    return { type: 'object', properties, additionalProperties: true }
  }

  private static readonly propertiesOf = (
    fields: Record<string, FieldSpec>,
  ): Record<string, SchemaObject> => {
    const properties: Record<string, SchemaObject> = {}

    for (const [name, spec] of Object.entries(fields)) {
      // `hidden` reaches no response at all: no read brings it without
      // asking through a projection, and documenting a field that never comes is
      // promising data. Today they are `user.password` and the Setting secrets.
      if (spec.hidden) continue
      // A virtual goes in after the stored ones, as text: its type does not exist
      // anywhere the runtime reaches, and the project's two are text.
      if (spec.virtual) continue
      properties[name] = OpenApiModelSchema.fromSpec(spec)
    }

    for (const [name, spec] of Object.entries(fields)) {
      if (spec.virtual && !spec.hidden) properties[name] = { ...STRING }
    }

    return properties
  }

  /**
   * The response of a resource, as JSON Schema.
   *
   * Four passes, in this order: stored fields, virtuals, declared relations
   * and finally `fields`, which overrides the derived one.
   *
   * The root object comes out with `additionalProperties: true` **on purpose**. In
   * Fastify the `response` is not documentation: it is a serialization whitelist, and
   * an undeclared property is erased from the response — a defect that already bit this
   * repository twice. The derivation
   * describes the contract; it has no authority to erase in production a field
   * it did not see.
   */
  static readonly modelSchema = (resource: ModelResource): SchemaObject => {
    const fields = ModelRegistry.storedFields(resource.model)
    const properties = OpenApiModelSchema.propertiesOf(fields)

    for (const [name, relation] of Object.entries(resource.relations ?? {})) {
      // The relation inherits the nullability of the field itself: `menu.owner` and
      // `table.logo` are `default: null`, and without this the serializer swaps null
      // for `{}` — the screen gets an empty object in place of "there is no owner".
      const declared = fields[name]
      if (declared === undefined || !(name in properties)) {
        throw new Error(
          `${resource.model.name} nao tem o campo "${name}" declarado em ` +
            '`relations`. Uma relacao que nao existe no model documentaria dado ' +
            'que nenhum `populate` traz.',
        )
      }

      if (Array.isArray(relation)) {
        properties[name] = OpenApiModelSchema.markNullable(
          { type: 'array', items: OpenApiModelSchema.modelSchema(relation[0]) },
          declared,
        )
        continue
      }

      properties[name] = OpenApiModelSchema.markNullable(
        OpenApiModelSchema.modelSchema(relation),
        declared,
      )
    }

    Object.assign(properties, resource.fields ?? {})

    return {
      type: 'object',
      properties: OpenApiModelSchema.project(properties, resource),
      additionalProperties: true,
    }
  }

  /** Applies `pick`/`omit`. `pick` wins: declaring both would be a contradiction. */
  private static readonly project = (
    properties: Record<string, SchemaObject>,
    resource: ModelResource,
  ): Record<string, SchemaObject> => {
    if (resource.pick) {
      const picked: Record<string, SchemaObject> = {}
      for (const name of resource.pick) {
        const node = properties[name]
        if (node) picked[name] = node
      }
      return picked
    }

    if (!resource.omit) return properties

    const kept: Record<string, SchemaObject> = { ...properties }
    for (const name of resource.omit) delete kept[name]
    return kept
  }
}

/**
 * A reference the registry did **not** declare.
 *
 * Its shape cannot be known: the store decides, in `hydrate()`, whether the ref
 * arrives as an id in text or as the populated document — `logger` populates
 * `creator` and `updater`, `table` populates `logo`, `fields` and `owner`. Declaring
 * `string` is a guess, and when it is wrong `fast-json-stringify` **coerces the
 * object to text**: the response comes out with `"[object Object]"` in place of the
 * document.
 *
 * An empty schema coerces nothing — the value passes as it is, whatever it is.
 */
const REFERENCE: SchemaObject = {
  description:
    'Referência: identificador em texto, ou o documento populado quando o ' +
    'model o precarrega.',
}
