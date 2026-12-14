import { RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import type { RelationshipDefinition as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import type { FieldSpec } from '#core/define-model'

/** A ref stored as `{ _id, slug }`: the table and the field of an end. */
export const ID_SLUG_REF: FieldSpec = {
  kind: 'object',
  fields: {
    _id: { kind: 'objectId', required: true },
    slug: { kind: 'string', required: true },
  },
}

/** One end of the relationship (source or target). */
const RELATIONSHIP_ENDPOINT: FieldSpec = {
  kind: 'subdocument',
  required: true,
  fields: {
    table: ID_SLUG_REF,
    field: ID_SLUG_REF,
    visible: { kind: 'boolean', default: true },
    label: { kind: 'string', default: '' },
  },
}

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const RELATIONSHIP_DEFINITION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'RelationshipDefinition',
  collection: 'relationship-definitions',
  scoped: true,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    source: RELATIONSHIP_ENDPOINT,
    target: RELATIONSHIP_ENDPOINT,
    onDelete: {
      kind: 'string',
      default: RELATIONSHIP_ON_DELETE.RESTRICT,
      enum: Object.values(RELATIONSHIP_ON_DELETE),
    },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { 'source.table._id': 1 } },
    { keys: { 'target.table._id': 1 } },
    { keys: { 'source.field._id': 1 } },
    // One live definition per source field. Migration 28 creates it after
    // deduplicating old data; declared here so a new database has it too.
    {
      keys: { 'source.field._id': 1 },
      options: {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_source_field_not_trashed',
      },
    },
  ],
})
