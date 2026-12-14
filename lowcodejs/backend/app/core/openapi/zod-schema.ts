import { Json } from '@lowcodejs/shared'
import type { JsonObject } from '@lowcodejs/shared'

import { FIELD_PATCHES } from '#core/openapi/field-patches'
import type { DocumentedValidator } from '#core/openapi/types'
import { z } from '#core/validator'

type JsonSchemaNode = JsonObject

/**
 * A Zod validator turned into the JSON Schema of a route, by `z.toJSONSchema`
 * (_doc-lib/zod.md#json-schema, `openapi.md` #schema-de-resposta). There is no
 * AST: the same schema that validates in the handler is the one that is
 * published.
 *
 * The request side is read with `io: 'input'` -- what the client sends: a field
 * with a default is not required, and a pipe is read by its input. What has no
 * JSON Schema (a `custom` predicate, a `transform` output) the library would
 * refuse; here it comes out as `{}` (`unrepresentable: 'any'`), the deliberate
 * absence of a shape of `objectOf` and of the free row body.
 */
export class ZodRouteSchema {
  /** Typed shallow copy of a JSON Schema node. */
  private static readonly asNode = (value: unknown): JsonSchemaNode | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null

    const node: JsonSchemaNode = {}
    Object.assign(node, value)
    return node
  }

  /**
   * The prose of the fields that no rule expresses (`FIELD_PATCHES`), applied by field
   * name in any payload where the field appears, walking `properties`, `items`,
   * the union members and the value of a free-key object.
   */
  private static readonly patch = (schema: JsonSchemaNode): JsonSchemaNode => {
    const patched: JsonSchemaNode = { ...schema }

    // `.int()` declares the safe-integer range; the contract says "integer", and the
    // bound is noise (a real ceiling, like `perPage`, is smaller and stays).
    if (patched.maximum === Number.MAX_SAFE_INTEGER) delete patched.maximum
    if (patched.minimum === Number.MIN_SAFE_INTEGER) delete patched.minimum

    // A Zod object strips the keys it does not know, and the document says so.
    if (patched.type === 'object' && 'properties' in patched) {
      if (!('additionalProperties' in patched)) {
        patched.additionalProperties = false
      }
    }

    const properties = ZodRouteSchema.asNode(schema.properties)
    if (properties) {
      const result: JsonSchemaNode = {}
      for (const [field, definition] of Object.entries(properties)) {
        const child = ZodRouteSchema.asNode(definition)
        if (!child) {
          result[field] = definition
          continue
        }

        // `Json.from` and not `as`: `FIELD_PATCHES` is typed as the OpenAPI
        // `SchemaObject`, which is not structurally a `JsonValue`.
        result[field] = Json.from({
          ...ZodRouteSchema.patch(child),
          ...(FIELD_PATCHES[field] ?? {}),
        })
      }
      patched.properties = result
    }

    const items = ZodRouteSchema.asNode(schema.items)
    if (items) patched.items = ZodRouteSchema.patch(items)

    const additional = ZodRouteSchema.asNode(schema.additionalProperties)
    if (additional)
      patched.additionalProperties = ZodRouteSchema.patch(additional)

    for (const keyword of ['anyOf', 'oneOf', 'allOf']) {
      const members = schema[keyword]
      if (!Array.isArray(members)) continue

      patched[keyword] = members.map((member) => {
        const child = ZodRouteSchema.asNode(member)
        if (!child) return member

        return ZodRouteSchema.patch(child)
      })
    }

    return patched
  }

  /** Is the value a Zod schema the generator can publish? */
  static readonly isDocumented = (
    value: unknown,
  ): value is DocumentedValidator => {
    return value instanceof z.ZodType
  }

  /**
   * A `preprocess` (`optionalField`) is a pipe whose input is a transform, which has no
   * JSON Schema: the field is described by what the pipe delivers (its output side).
   */
  private static readonly options: Parameters<typeof z.toJSONSchema>[1] = {
    io: 'input',
    unrepresentable: 'any',
    override: (context) => {
      const definition = context.zodSchema._zod.def
      if (definition.type !== 'pipe') return
      if (definition.in._zod.def.type !== 'transform') return

      const output = ZodRouteSchema.asNode(
        z.toJSONSchema(definition.out, ZodRouteSchema.options),
      )
      if (!output) return

      delete output.$schema
      Object.assign(context.jsonSchema, output)
    },
  }

  /** The publishable schema of a route validator. */
  static readonly toRouteSchema = (
    validator: DocumentedValidator,
  ): JsonSchemaNode => {
    const schema = ZodRouteSchema.asNode(
      z.toJSONSchema(validator, ZodRouteSchema.options),
    )
    if (!schema) return {}

    // The dialect marker is the document's, not the route's: the node sits inside it.
    delete schema.$schema
    return ZodRouteSchema.patch(schema)
  }
}
