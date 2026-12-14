import { FIELD_TYPE } from '@lowcodejs/shared'
import type { FieldType } from '@lowcodejs/shared'
import type { Document } from 'mongodb'

import type { AnyModelDefinition } from '#core/define-model'
import { EVALUATION_MODEL } from '#models/evaluation'
import { REACTION_MODEL } from '#models/reaction'
import { STORAGE_MODEL } from '#models/storage'
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { Database } from '#repositories/shared/database'
import { USER_REF_PROJECTION } from '#repositories/shared/ref-loader'
import type { RefNode } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

/** From where and with which projection a row ref is loaded. */
export type FieldRef = {
  readonly source: ScopedCollection<Document>
  readonly projection?: Document
  readonly children?: RefNode[]
}

export type FieldRefResolver = (type: FieldType) => FieldRef | null

/** The resolver of the top-level field and that of the field inside `FIELD_GROUP`. */
export type FieldRefResolvers = {
  readonly top: FieldRefResolver
  readonly group: FieldRefResolver
}

type RefSpec = {
  readonly model: AnyModelDefinition
  readonly projection?: Document
  /** Refs inside the loaded document (the `user` of a reaction). */
  readonly children?: ReadonlyArray<{
    readonly path: string
    readonly model: AnyModelDefinition
    readonly projection?: Document
  }>
} | null

/**
 * TOTAL map over `FIELD_TYPE`: `null` is "this type does not populate", written, and
 * not the absence of the key. A new type breaks the compilation here instead of silently
 * falling into `undefined`.
 */
type RefByFieldType = Readonly<Record<FieldType, RefSpec>>

/**
 * The file as the row shows it: what the client `Storage` describes, and the
 * `url` comes from the model's `derive` from the `filename`. Without this FILE was the
 * only ref without a projection and carried the whole `Storage` -- the upload owner,
 * the multipart `uploadId`, `location` and migration state (F4-15).
 */
const STORAGE_REF_PROJECTION = {
  _id: 1,
  filename: 1,
  originalName: 1,
  mimetype: 1,
  size: 1,
  createdAt: 1,
  updatedAt: 1,
  trashed: 1,
  trashedAt: 1,
} as const

// Simple refs, equal inside and outside a group. A field inside `FIELD_GROUP`
// (path `${field.slug}.${groupField.slug}`) only uses these: reaction and rating
// do not exist inside a group.
const REF_BY_TYPE = {
  [FIELD_TYPE.FILE]: {
    model: STORAGE_MODEL,
    projection: STORAGE_REF_PROJECTION,
  },
  [FIELD_TYPE.USER]: { model: USER_MODEL, projection: USER_REF_PROJECTION },
  [FIELD_TYPE.USER_GROUP]: {
    model: USER_GROUP_MODEL,
    projection: { name: 1, slug: 1, _id: 1 },
  },
  [FIELD_TYPE.CREATOR]: {
    model: USER_MODEL,
    projection: USER_REF_PROJECTION,
  },
  [FIELD_TYPE.UPDATER]: {
    model: USER_MODEL,
    projection: USER_REF_PROJECTION,
  },

  // RELATIONSHIP and FIELD_GROUP have their own logic (cycle/subtree), the rest
  // has no ref to expand.
  [FIELD_TYPE.RELATIONSHIP]: null,
  [FIELD_TYPE.FIELD_GROUP]: null,
  [FIELD_TYPE.REACTION]: null,
  [FIELD_TYPE.EVALUATION]: null,
  [FIELD_TYPE.TEXT_SHORT]: null,
  [FIELD_TYPE.TEXT_LONG]: null,
  [FIELD_TYPE.DROPDOWN]: null,
  [FIELD_TYPE.CATEGORY]: null,
  [FIELD_TYPE.DATE]: null,
  [FIELD_TYPE.HTML_CONTENT]: null,
  [FIELD_TYPE.IDENTIFIER]: null,
  [FIELD_TYPE.CREATED_AT]: null,
  [FIELD_TYPE.UPDATED_AT]: null,
  [FIELD_TYPE.TRASHED_AT]: null,
  [FIELD_TYPE.STATUS]: null,
} as const satisfies RefByFieldType

/**
 * Top-level field: the simple refs + reaction and rating. RELATIONSHIP and
 * FIELD_GROUP do not go in (they have their own cycle/subtree logic).
 */
const POPULATE_BY_FIELD_TYPE = {
  ...REF_BY_TYPE,
  // Reaction and rating always load who reacted, as the `pre(/^find/)`
  // of both schemas brought — `UserRef`, without the password hash.
  [FIELD_TYPE.REACTION]: {
    model: REACTION_MODEL,
    projection: { user: 1, type: 1 },
    children: [
      { path: 'user', model: USER_MODEL, projection: USER_REF_PROJECTION },
    ],
  },
  [FIELD_TYPE.EVALUATION]: {
    model: EVALUATION_MODEL,
    projection: { user: 1, value: 1 },
    children: [
      { path: 'user', model: USER_MODEL, projection: USER_REF_PROJECTION },
    ],
  },
} as const satisfies RefByFieldType

/**
 * The map `field type -> system ref the row loads` (FILE loads
 * Storage, USER loads User). A row read mechanism: only the ref tree
 * (`RowRefTree`) uses it.
 */
export class FieldRefs {
  /**
   * The row refs live in the system database, and the collection on the other side
   * is the model's scoped one. `User` is not scoped; the others are.
   */
  static resolvers(): FieldRefResolvers {
    return {
      top: FieldRefs.resolver(POPULATE_BY_FIELD_TYPE),
      group: FieldRefs.resolver(REF_BY_TYPE),
    }
  }

  /** `true` when the type, top-level, loads a system ref. */
  static populates(type: FieldType): boolean {
    return POPULATE_BY_FIELD_TYPE[type] !== null
  }

  private static resolver(map: RefByFieldType): FieldRefResolver {
    return (type): FieldRef | null => {
      const spec = map[type]
      if (!spec) return null
      return {
        source: new ScopedCollection<Document>(Database.systemDb, spec.model),
        projection: spec.projection,
        ...(spec.children && {
          children: spec.children.map((child) => ({
            path: child.path,
            source: new ScopedCollection<Document>(
              Database.systemDb,
              child.model,
            ),
            projection: child.projection,
          })),
        }),
      }
    }
  }
}
