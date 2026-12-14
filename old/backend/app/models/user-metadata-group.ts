import { FIELD_FORMAT, FIELD_TYPE, SORT_DIRECTION } from '@lowcodejs/shared'
import type { UserMetadataGroup as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/**
 * The stored shape, for the driver: OpenAPI, indexes, cast and scope. Not
 * scoped because the user is the installation's: the definition that extends
 * it is too (`scope-check.ts`, `GLOBAL_BY_DESIGN`).
 */
export const USER_METADATA_GROUP_MODEL = ModelRegistry.defineModel<Core>({
  name: 'UserMetadataGroup',
  collection: 'user-metadata-groups',
  scoped: false,
  softDelete: true,
  fields: {
    slug: { kind: 'string', required: true },
    name: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
    order: { kind: 'number', default: 0 },
    active: { kind: 'boolean', default: true },
    fields: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          slug: { kind: 'string', required: true },
          name: { kind: 'string', required: true },
          type: {
            kind: 'string',
            required: true,
            enum: Object.values(FIELD_TYPE),
          },
          required: { kind: 'boolean', default: false },
          multiple: { kind: 'boolean', default: false },
          format: {
            kind: 'string',
            default: null,
            enum: Object.values(FIELD_FORMAT),
          },
          validations: {
            kind: 'array',
            of: {
              kind: 'subdocument',
              fields: {
                rule: { kind: 'string', required: true },
                config: {
                  kind: 'mixed',
                  default: (): Record<string, unknown> => ({}),
                },
              },
            },
            default: [],
          },
          dropdown: {
            kind: 'array',
            of: {
              kind: 'subdocument',
              fields: {
                id: { kind: 'string', required: true },
                label: { kind: 'string', required: true },
                color: { kind: 'string', default: null },
                sortField: { kind: 'string', default: null },
                sortDirection: {
                  kind: 'string',
                  default: null,
                  enum: Object.values(SORT_DIRECTION),
                },
              },
            },
            default: [],
          },
          category: { kind: 'array', of: { kind: 'mixed' }, default: [] },
          widthInForm: { kind: 'number', default: 50 },
          permissions: {
            kind: 'subdocument',
            fields: {
              selfEdit: { kind: 'boolean', default: false },
              visibleInList: { kind: 'boolean', default: false },
            },
          },
        },
      },
      default: [],
    },
  },
  indexes: [
    { keys: { slug: 1, trashed: 1 } },
    { keys: { order: 1 } },
    // One live group per slug: `slugTaken` is a read before the insert, and two
    // simultaneous creates passed both (`backend.md` §4.11, #242). Partial, like
    // the user group's: a group in the trash does not hold the slug.
    {
      keys: { slug: 1 },
      options: {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_slug',
      },
    },
  ],
})
