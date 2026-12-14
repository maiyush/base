import type { Base, Merge } from '@lowcodejs/shared'
import type { CreateIndexesOptions, Document, IndexDirection } from 'mongodb'

/**
 * The type of a field, as it is stored.
 *
 * - `objectId` with `ref` is a reference; the response carries the id as text or
 *   the populated document, depending on the store's `hydrate()`.
 * - `object` is an object declared inline (`order: { field, direction }`);
 *   `subdocument` is a schema of its own, which may have `_id` and `timestamps`.
 * - `mixed` has no shape: it is the `_schema` of a table, the `defaultValue` of
 *   a field.
 */
export type FieldKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'objectId'
  | 'mixed'
  | 'array'
  | 'object'
  | 'subdocument'

export type FieldSpec = {
  kind: FieldKind
  required?: true
  /**
   * Value stored when the new document does not carry the field. List and object
   * may be a value (`applyDefaults` clones them) or a function.
   */
  default?: unknown
  enum?: readonly (string | null)[]
  /** Name of the model on the other side. */
  ref?: string
  /**
   * Never comes out in a response nor in a read without an explicit request
   * (`projection`). It is the user's `password` and the Setting secrets.
   */
  hidden?: true
  /** Item of `array`. */
  of?: FieldSpec
  /** Fields of `object` and `subdocument`. */
  fields?: Record<string, FieldSpec>
  /** `subdocument` with its own `_id`. */
  withId?: true
  /** `subdocument` with its own `createdAt`/`updatedAt`. */
  timestamps?: true
  /**
   * Not stored: it is computed on read (`url` from Storage). It enters the
   * documented response, never the write.
   */
  virtual?: true
  /**
   * The schema's custom validator (`validate: { validator, message }`): runs
   * on the present value, after `required` and `enum`, on insert and on
   * `$set`. Returns the error message, or `null` when the value is fine.
   * The Field `category` is the only one the baseline had.
   */
  validate?: (value: unknown) => string | null
}

export type IndexSpec = {
  keys: Record<string, IndexDirection>
  options?: CreateIndexesOptions
}

/**
 * The fields of an entity, one `FieldSpec` per key. `Base` is left out
 * because it is the same in every model (`_id`, timestamps, trash) and the store
 * handles it. A key that exists in the entity and is not here — or the opposite —
 * is a compile error: the definition cannot diverge from the domain type.
 */
export type ModelFields<T extends object> = {
  [K in Exclude<keyof T, keyof Base>]: FieldSpec
}

export type ModelDefinition<T extends object> = {
  /** Model name, the same one the `ref`s use. */
  name: string
  collection: string
  /**
   * Scoped by environment: gets the `workspace` field, every filter and every
   * write goes through the current plane (see `ScopedCollection`).
   */
  scoped: boolean
  /**
   * Has a trash (`trashed` + `trashedAt`). Almost every model has one; log,
   * relationship link and extension config do not — deleting is deleting.
   */
  softDelete: boolean
  /**
   * `_id` is `ObjectId` in every model, except where the code itself picks it
   * (the transcription config uses the plan id as key). Text here is what
   * prevents the cast from turning a 24-hex id stored as text into an
   * `ObjectId`, which would never match.
   */
  idKind?: 'string'
  fields: ModelFields<T>
  indexes: readonly IndexSpec[]
  /**
   * A key outside the declared shape enters neither the document nor the `$set` —
   * the Mongoose schema `strict`, which was the default and ended up off in the
   * system models in the switch to the driver: controller keys (`routeSlug`,
   * `actorId`) ended up in Table, Field, User and Menu. On by default;
   * `false` is an explicit choice. A path inside a `mixed` field (`_schema.x`,
   * `tableSettings.<id>`) stays free, as in Mongoose.
   */
  strict?: boolean
  /**
   * `false`: a subdocument item rewritten by `$set` does not get a new `updatedAt`.
   * That is the rows case — `RowService` stamps only the group item the user
   * edited, as Mongoose's document `save()` did. In the system models
   * (`Table.groups`) the update stamped all of them, and that is the default.
   */
  touchSubdocuments?: false
  /**
   * The `virtual` fields, computed from the read document: the old
   * `Schema.virtual()`. They enter the entity and the document loaded as a ref
   * (`loadRefs`), never the write.
   */
  derive?: Derive
}

export type Derive = (doc: Document) => Record<string, unknown>

/** The definition without the generic, for the registry and for whoever reads any of them. */
export type AnyModelDefinition = Merge<
  Omit<ModelDefinition<object>, 'fields'>,
  { fields: Record<string, FieldSpec> }
>

/**
 * The fields every document has, with the stored shape. `_id` is not here:
 * the driver defines it.
 */
export const TIMESTAMP_FIELDS: Readonly<
  Record<'createdAt' | 'updatedAt', FieldSpec>
> = {
  createdAt: { kind: 'date' },
  updatedAt: { kind: 'date' },
}

export const SOFT_DELETE_FIELDS: Readonly<
  Record<'trashed' | 'trashedAt', FieldSpec>
> = {
  trashed: { kind: 'boolean', default: false },
  trashedAt: { kind: 'date', default: null },
}

/** The field that `scoped: true` adds. `null` means "of the installation". */
export const WORKSPACE_FIELD: FieldSpec = {
  kind: 'objectId',
  ref: 'Workspace',
  default: null,
}

/**
 * Every defined model, by name. From here come the OpenAPI derivation, the
 * indexes ensured at boot and the list of scoped collections that
 * `scope:check` verifies — the hand-written list already cost a migration.
 */
export const MODEL_REGISTRY = new Map<string, AnyModelDefinition>()

/** The model registry: definition, stored fields and scoped collections. */
export class ModelRegistry {
  static defineModel<T extends object>(
    definition: ModelDefinition<T>,
  ): ModelDefinition<T> {
    if (MODEL_REGISTRY.has(definition.name)) {
      throw new Error(`Model definido duas vezes: ${definition.name}`)
    }
    MODEL_REGISTRY.set(definition.name, definition)
    return definition
  }

  static modelDefinition(name: string): AnyModelDefinition {
    const definition = MODEL_REGISTRY.get(name)
    if (!definition) throw new Error(`Model nao definido: ${name}`)
    return definition
  }

  /** The collections scoped by environment, in order. */
  static scopedCollections(): string[] {
    return [...MODEL_REGISTRY.values()]
      .filter((definition) => definition.scoped)
      .map((definition) => definition.collection)
      .sort()
  }

  /**
   * The fields of a model **including** the `Base` ones and the scope's
   * `workspace`: it is the full document shape, for casting and serialization.
   */
  static storedFields(
    definition: AnyModelDefinition,
  ): Record<string, FieldSpec> {
    const fields: Record<string, FieldSpec> = {
      _id: { kind: definition.idKind ?? 'objectId' },
      ...definition.fields,
      ...TIMESTAMP_FIELDS,
    }
    if (definition.softDelete) Object.assign(fields, SOFT_DELETE_FIELDS)
    if (definition.scoped) fields.workspace = WORKSPACE_FIELD
    return fields
  }
}
