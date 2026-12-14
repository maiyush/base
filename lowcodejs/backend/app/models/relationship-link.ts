import { RELATIONSHIP_SIDE, type RelationshipSide } from '@lowcodejs/shared'
import type {
  RelationshipLink as Core,
  QueryFilter,
  QueryValue,
} from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

export type RelationshipLinkSide = RelationshipSide

/** The filter of one side of a relationship link. */
export class RelationshipLinkFilter {
  /**
   * The side of the pivot the record is on. `source` and `target` are the two extremes
   * of the relationship definition; the filter only changes the queried field.
   */
  static readonly linkSideFilter = (
    relationshipId: string,
    side: RelationshipLinkSide,
    recordIds: string | string[],
  ): QueryFilter => {
    let value: QueryValue = recordIds
    if (Array.isArray(recordIds)) value = { $in: recordIds }

    if (side === RELATIONSHIP_SIDE.SOURCE) {
      return { relationshipId, sourceId: value }
    }
    return { relationshipId, targetId: value }
  }
}

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
// `workspace` stays out: it is the scope stamp, not a declared field.
export const RELATIONSHIP_LINK_MODEL = ModelRegistry.defineModel<
  Omit<Core, 'workspace'>
>({
  name: 'RelationshipLink',
  collection: 'relationship-links',
  scoped: true,
  softDelete: false,
  fields: {
    relationshipId: {
      kind: 'objectId',
      required: true,
      ref: 'RelationshipDefinition',
    },
    sourceId: { kind: 'objectId', required: true },
    targetId: { kind: 'objectId', required: true },
    order: { kind: 'number', default: 0 },
    metadata: { kind: 'mixed', default: null },
  },
  indexes: [
    { keys: { workspace: 1 } },
    {
      keys: { relationshipId: 1, sourceId: 1, targetId: 1 },
      options: { unique: true },
    },
    { keys: { relationshipId: 1, sourceId: 1, order: 1 } },
    { keys: { relationshipId: 1, targetId: 1, order: 1 } },
  ],
})
