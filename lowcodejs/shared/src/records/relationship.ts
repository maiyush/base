/**
 * Relationship between tables: definition, end, link and cardinality.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { TableIdDenial } from './auth.js'
import type { Base, JsonObject, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Field } from './field.js'
import type { Table } from './table.js'
import type {
  RELATIONSHIP_ON_DELETE,
  RelationshipSide,
} from '../enums/relationship.js'
import { RELATIONSHIP_SIDE } from '../enums/relationship.js'
// Behavior when deleting a record that takes part in a relationship.
// Relational delete cascade semantics (see spec §9).
// One side of the relationship. The `RELATIONSHIP` field of that side is the source of
// "accepts multiple" (field.multiple) and "required" (field.required); here
// we keep only what is exclusive to the endpoint: visibility and label.
export type RelationshipEndpoint = {
  table: Pick<Table, '_id' | 'slug'>
  field: Pick<Field, '_id' | 'slug'>
  // Shows the inner management table on this side (presentation/interaction).
  visible: boolean
  // Label shown in the UI of this side (independent from the other).
  label: string
}

// Source of truth of the link between two tables, independent from them.
export type RelationshipDefinition = Merge<
  Base,
  {
    // Administrative label; default derived from both sides ("A ↔ B").
    name: string
    source: RelationshipEndpoint
    target: RelationshipEndpoint
    onDelete: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  }
>

// A (sourceId, targetId) pair in the junction collection (pivot). Applies to 1:1, 1:N and N:N.
export type RelationshipLink = {
  _id: string
  relationshipId: string
  sourceId: string
  targetId: string
  // Position of the link in the multiple side's list.
  order: number
  // Extensible (role, etc.).
  metadata: JsonObject | null
  createdAt: Date
  updatedAt: Date | null
  // The link's plane. Mongo stamps it through the scoped collection; the Postgres
  // pivot lives in the workspace schema and returns it from the current scope.
  workspace?: string | null
}

// Cardinality derived from both `field.multiple` (not persisted).
export const RELATIONSHIP_CARDINALITY = {
  ONE_TO_ONE: '1:1',
  ONE_TO_MANY: '1:N',
  MANY_TO_MANY: 'N:N',
} as const

// Storage role of each side, derived from the cardinality + side (not
// persisted). FK-inline relational model:
//   - OWNS_FK: writes the FK (single ObjectId) in its own row; native populate.
//             (the N side of 1:N; the source side of 1:1)
//   - REVERSE: writes nothing; resolved by a reverse query on the collection of the
//             OWNS_FK side (`ownerFieldSlug == myId`). (the 1 side of 1:N; target of 1:1)
//   - PIVOT: N:N, through the `RelationshipLink` junction collection.
export const RELATIONSHIP_STORAGE = {
  OWNS_FK: 'OWNS_FK',
  REVERSE: 'REVERSE',
  PIVOT: 'PIVOT',
} as const

/**
 * Why the link (N:N pivot) was refused. A fact, and not an HTTP response: whoever
 * calls translates it (`#exceptions/handler`).
 */
export const RELATIONSHIP_REFUSAL = {
  SELF_LINK: 'SELF_LINK',
  LINK_DUPLICATE: 'LINK_DUPLICATE',
  SOURCE_LIMIT: 'SOURCE_LIMIT',
  TARGET_LIMIT: 'TARGET_LIMIT',
  SOURCE_MAX: 'SOURCE_MAX',
  TARGET_MAX: 'TARGET_MAX',
  /** The link does not exist in this relationship. */
  LINK_NOT_FOUND: 'LINK_NOT_FOUND',
  /** Unlinking would leave a required side without a link (§5.6). */
  REQUIRED: 'REQUIRED',
} as const

/** What `canLink`/`link`/`replaceLinks` refuse. */
export type RelationshipLinkRefusal = Exclude<
  ValueOf<typeof RELATIONSHIP_REFUSAL>,
  'LINK_NOT_FOUND' | 'REQUIRED'
>

export type RelationshipLinkNotFound =
  typeof RELATIONSHIP_REFUSAL.LINK_NOT_FOUND

export type RelationshipRequired = typeof RELATIONSHIP_REFUSAL.REQUIRED

/**
 * Why the materialization (or the link of a definition) was refused. A fact,
 * and not an HTTP response: whoever calls translates it
 * (`#exceptions/handler` and `#features/_shared.relationship-materialization`).
 */
export const MATERIALIZATION_REFUSAL = {
  /** `relationship.table` missing on the field. */
  CONFIG_MISSING: 'CONFIG_MISSING',
  TARGET_NOT_FOUND: 'TARGET_NOT_FOUND',
  /** The mirror slug is empty or has `.`/`$` (`_schema` path). */
  MIRROR_SLUG_MISSING: 'MIRROR_SLUG_MISSING',
  MIRROR_SLUG_UNSAFE: 'MIRROR_SLUG_UNSAFE',
  NOT_MATERIALIZED: 'NOT_MATERIALIZED',
  DEFINITION_NOT_FOUND: 'DEFINITION_NOT_FOUND',
  ENDPOINT_NOT_FOUND: 'ENDPOINT_NOT_FOUND',
} as const

type MaterializationCode = ValueOf<typeof MATERIALIZATION_REFUSAL>

/** The table that is not the route's denied `CREATE_FIELD` to the actor. */
export type MaterializationDenied = { readonly denied: TableIdDenial }

export type RelationshipPreflightRefusal =
  | Extract<MaterializationCode, 'CONFIG_MISSING' | 'TARGET_NOT_FOUND'>
  | MaterializationDenied

export type RelationshipMaterializeRefusal =
  | RelationshipPreflightRefusal
  | Extract<MaterializationCode, 'MIRROR_SLUG_MISSING' | 'MIRROR_SLUG_UNSAFE'>

export type RelationshipSyncRefusal = Extract<
  MaterializationCode,
  'NOT_MATERIALIZED' | 'DEFINITION_NOT_FOUND'
>

export type RelationshipBindRefusal =
  Extract<MaterializationCode, 'ENDPOINT_NOT_FOUND'> | MaterializationDenied

type LinkPair = Pick<RelationshipLink, 'sourceId' | 'targetId'>

// FK owner endpoint (OWNS_FK side) resolved from a definition. The REVERSE side
// uses `tableSlug` (collection to query) + `fieldSlug` (FK path) in the reverse
// query; `tableId` feeds the native populate `ref` on the OWNS_FK side.
export type RelationshipOwner = {
  readonly side: RelationshipSide
  readonly tableId: string
  readonly tableSlug: string
  readonly fieldSlug: string
}

// Cardinality derived from both `field.multiple` (not persisted, §5.2).
export class RelationshipCardinality {
  static of(
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): ValueOf<typeof RELATIONSHIP_CARDINALITY> {
    const a = sourceField.multiple
    const b = targetField.multiple
    if (!a && !b) return RELATIONSHIP_CARDINALITY.ONE_TO_ONE
    if (a && b) return RELATIONSHIP_CARDINALITY.MANY_TO_MANY
    return RELATIONSHIP_CARDINALITY.ONE_TO_MANY
  }
}

// Storage role of each side, derived from the cardinality + side (not
// persisted). The single path reused by schema/write/read/filter/cascade.
export class RelationshipStorage {
  /** The opposite side. */
  static opposite(side: RelationshipSide): RelationshipSide {
    if (side === RELATIONSHIP_SIDE.SOURCE) return RELATIONSHIP_SIDE.TARGET
    return RELATIONSHIP_SIDE.SOURCE
  }

  /** The definition's end on the `side` side. */
  static endpointOf(
    definition: Pick<RelationshipDefinition, 'source' | 'target'>,
    side: RelationshipSide,
  ): RelationshipDefinition['source'] {
    if (side === RELATIONSHIP_SIDE.SOURCE) return definition.source
    return definition.target
  }

  /** The id of the link at the end opposite to `side` (the "other" record). */
  static otherIdOf(link: LinkPair, side: RelationshipSide): string {
    if (side === RELATIONSHIP_SIDE.SOURCE) return link.targetId
    return link.sourceId
  }

  /**
   * The source/target pair seen from the `side` side: `recordId` stays on the `side` side,
   * `otherId` on the opposite one.
   */
  static pair(
    side: RelationshipSide,
    recordId: string,
    otherId: string,
  ): LinkPair {
    if (side === RELATIONSHIP_SIDE.SOURCE)
      return { sourceId: recordId, targetId: otherId }
    return { sourceId: otherId, targetId: recordId }
  }

  // OWNS_FK: writes a single FK in its own row. REVERSE: nothing written, resolved
  // by a reverse query on the owner's collection. PIVOT: N:N through RelationshipLink.
  static storageRoleOf(
    side: RelationshipSide,
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): ValueOf<typeof RELATIONSHIP_STORAGE> {
    const cardinality = RelationshipCardinality.of(sourceField, targetField)

    if (cardinality === RELATIONSHIP_CARDINALITY.MANY_TO_MANY) {
      return RELATIONSHIP_STORAGE.PIVOT
    }

    // 1:1: the owner by convention is the source side; target is the reverse.
    if (cardinality === RELATIONSHIP_CARDINALITY.ONE_TO_ONE) {
      if (side === RELATIONSHIP_SIDE.SOURCE) return RELATIONSHIP_STORAGE.OWNS_FK
      return RELATIONSHIP_STORAGE.REVERSE
    }

    // 1:N: the non-multiple side (the "1") keeps the FK; the multiple side is reverse.
    let sideField = sourceField
    if (side === RELATIONSHIP_SIDE.TARGET) sideField = targetField
    if (!sideField.multiple) return RELATIONSHIP_STORAGE.OWNS_FK
    return RELATIONSHIP_STORAGE.REVERSE
  }

  // Role derived directly from a RELATIONSHIP field, using the denormalized
  // `field.relationship` (side + mirror.multiple), without a DB lookup. Returns null
  // when the config is incomplete (legacy data from before migration 16); the
  // caller must fall back to the legacy path (transient array / links).
  static roleOfField(
    field: Pick<Field, 'multiple' | 'relationship'>,
  ): ValueOf<typeof RELATIONSHIP_STORAGE> | null {
    const config = field.relationship
    if (!config) return null
    if (!config.side) return null
    if (!config.mirror) return null

    const thisField = { multiple: Boolean(field.multiple) }
    const otherField = { multiple: Boolean(config.mirror.multiple) }

    let sourceField = thisField
    let targetField = otherField
    if (config.side === RELATIONSHIP_SIDE.TARGET) {
      sourceField = otherField
      targetField = thisField
    }

    return this.storageRoleOf(config.side, sourceField, targetField)
  }

  // FK owner endpoint (OWNS_FK side). null in N:N (no single owner, it is a pivot).
  // The REVERSE side uses `tableSlug` + `fieldSlug` for the reverse query.
  static ownerOf(
    definition: RelationshipDefinition,
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): RelationshipOwner | null {
    const sourceRole = this.storageRoleOf(
      RELATIONSHIP_SIDE.SOURCE,
      sourceField,
      targetField,
    )

    if (sourceRole === RELATIONSHIP_STORAGE.PIVOT) return null

    if (sourceRole === RELATIONSHIP_STORAGE.OWNS_FK) {
      return {
        side: RELATIONSHIP_SIDE.SOURCE,
        tableId: definition.source.table._id,
        tableSlug: definition.source.table.slug,
        fieldSlug: definition.source.field.slug,
      }
    }

    return {
      side: RELATIONSHIP_SIDE.TARGET,
      tableId: definition.target.table._id,
      tableSlug: definition.target.table.slug,
      fieldSlug: definition.target.field.slug,
    }
  }
}
