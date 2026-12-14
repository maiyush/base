import type { JsonObject } from '@lowcodejs/shared'

import type { AnyModelDefinition } from '#core/define-model'
import type { z } from '#core/validator'

/**
 * Vocabulary of the documentation generator.
 *
 * The rule that decides what goes here: **what the code already says, the generator
 * reads; what only a person knows, the controller declares.** Path, method, path
 * parameter, session requirement, accepted capabilities, payload validator,
 * success status and domain errors are all derived — none of that has a
 * type in this file, because there is nowhere to declare them.
 *
 * What remains is the vocabulary of two things: the response registry
 * (`ModelResource`), which says which model answers for each slice, and the prose
 * (`OperationDocs`), which is the business rule that only exists in the head of
 * whoever implemented it.
 */

/** A JSON Schema node, as Fastify and OpenAPI 3.1 consume it. */
export type SchemaObject = JsonObject

/**
 * A Zod validator the generator turns into the JSON Schema of a route
 * (`z.toJSONSchema`). It is also what lets an extension declare a configuration
 * schema (`settingsSchema`).
 */
export type DocumentedValidator = z.ZodType

/**
 * A resource derived from a model definition.
 *
 * The response of an endpoint is the serialized document with the relations the
 * store preloads. Declaring the model and the relations is declaring the whole
 * contract: name, type, enum and requiredness of each field come from
 * `defineModel`, in `model-schema.ts`.
 *
 * A relation **not** declared in `relations` does not go in: listing every ref of the
 * model would promise data no `populate` brings.
 */
export type ModelResource = {
  model: AnyModelDefinition
  relations?: RelationMap
  /**
   * Only these fields go in. It is how the "reference" shape of an entity is
   * declared — the group in the user listing carries `_id`/`name`/`slug` and nothing
   * else, while in the detail it comes whole.
   */
  pick?: readonly string[]
  /**
   * These fields do not go into the published schema. It only documents, it does not
   * protect: the response comes out with `additionalProperties: true`, so whatever is
   * in the data reaches the wire. What removes the `password` is the model's
   * `hidden: true` plus `UserPresenter.response` (see `USER_DETAIL` in `response.ts`).
   */
  omit?: readonly string[]
  /**
   * What the definition does not say: an aggregate with its own alias, a field
   * computed on each read. Overrides the derived one.
   */
  fields?: Record<string, SchemaObject>
}

/** The nested relations of a resource. `[resource]` is a list; without brackets, one. */
export type RelationMap = Record<string, ModelResource | [ModelResource]>

/**
 * A response that accepts any shape, for what the schema cannot
 * describe. It is the rows case: the table's `RowStore` is assembled at runtime
 * from the fields configured in the low-code, so there is no static model to
 * derive from.
 */
export type PassthroughResource = { kind: 'passthrough' }

/** The controller prose (`defineDocs`) and the response markers (passthrough, raw, empty) the generator reads. */
export class OpenApiDocs {
  static readonly passthrough = (): PassthroughResource => {
    return { kind: 'passthrough' }
  }

  static readonly raw = (schema: SchemaObject): RawResource => {
    return { kind: 'raw', schema }
  }

  static readonly empty = (): EmptyResource => {
    return { kind: 'empty' }
  }

  static readonly isModelResource = (
    value: unknown,
  ): value is ModelResource => {
    if (typeof value !== 'object' || value === null) return false
    return 'model' in value
  }

  /** Is the resource the one of the given `kind`? The three markers below differ only in the literal. */
  private static readonly hasKind = (value: unknown, kind: string): boolean => {
    if (typeof value !== 'object' || value === null) return false
    if (!('kind' in value)) return false
    return value.kind === kind
  }

  static readonly isPassthrough = (
    value: unknown,
  ): value is PassthroughResource => {
    return OpenApiDocs.hasKind(value, 'passthrough')
  }

  static readonly isRaw = (value: unknown): value is RawResource => {
    return OpenApiDocs.hasKind(value, 'raw')
  }

  static readonly isEmpty = (value: unknown): value is EmptyResource => {
    return OpenApiDocs.hasKind(value, 'empty')
  }

  /**
   * Typed identity. Zero cost at runtime — it exists to give inference and
   * autocomplete to the declaration inside the controller.
   */
  static readonly defineDocs = (docs: ControllerDocs): ControllerDocs => {
    return docs
  }
}

/**
 * Hand-declared JSON Schema. For the response that does not derive from a model and
 * is not a Zod validator either — the envelope of a row, for example, which has known
 * system fields around data that only exists at runtime.
 */
export type RawResource = { kind: 'raw'; schema: SchemaObject }

/** Operation that answers without a body. */
export type EmptyResource = { kind: 'empty' }

/**
 * What a slice declares as a response: a model resource, a Zod validator
 * for what does not derive from a model, or one of the markers above.
 */
export type FeatureResponse =
  | ModelResource
  | PassthroughResource
  | RawResource
  | EmptyResource
  | DocumentedValidator

// ---------------------------------------------------------------------------
// A prosa
// ---------------------------------------------------------------------------

/**
 * What a controller may declare about an operation. Every field is optional,
 * and most operations only use `description`.
 *
 * **A route without `docs` still comes out documented**, just without prose. There is
 * no field for payload or for response on purpose: both are derived, and
 * offering the escape hatch would invite declaring instead of investigating why the
 * derivation went wrong.
 */
export type OperationDocs = {
  /**
   * The payload, **only when the controller does not declare it**.
   *
   * It is two routes out of 213, both multipart: the handler consumes the body through
   * `request.file()`, so there is no `validate()` for the generator to read.
   *
   * Accepts the Zod validator (becomes `toRouteSchema`) or a raw JSON Schema,
   * which is the case of these two — Zod does not express a multipart upload.
   */
  body?: DocumentedValidator | SchemaObject
  /**
   * Only when the action is not in the table of derived summaries
   * (`create`, `show`, `paginated`, `update`, `delete`...). An action outside it falls
   * back to `"<METHOD> <prefix>"`, and that is when writing one is worth it.
   */
  summary?: string
  description?: string
  /**
   * Failure codes the operation returns and the generator could not read —
   * an `HTTPException` thrown by a service instead of the sibling use-case, or with the
   * `cause` assembled in a variable. Status -> code(s).
   *
   * The automatic ones (401 with authentication, 403 with capability, 400 with
   * validator, 500 always) do not go here.
   */
  errors?: Record<number, string | string[]>
}

/**
 * A controller's declaration, keyed by the name of the method that handles the
 * route.
 *
 * It is keyed because not every controller has a single route: the 184 in
 * `app/features` do (the method is called `handle`), but
 * `app/extensions/apps/modules/passwords` declares eight in one class.
 */
export type ControllerDocs = Record<string, OperationDocs>
