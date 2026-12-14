import { ModelRegistry } from '#core/define-model'
import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const CONDITIONAL_FIELDS_CONFIG_MODEL =
  ModelRegistry.defineModel<ConditionalFieldsConfig>({
    name: 'ConditionalFieldsConfig',
    collection: 'conditional_fields_configs',
    scoped: true,
    softDelete: false,
    fields: {
      tableId: { kind: 'string', required: true },
      tableSlug: { kind: 'string', required: true },
      rules: {
        kind: 'array',
        of: {
          kind: 'subdocument',
          fields: {
            id: { kind: 'string', required: true },
            label: { kind: 'string' },
            sourceFieldId: { kind: 'string', required: true },
            sourceFieldSlug: { kind: 'string', required: true },
            sourceValue: { kind: 'string', required: true },
            showFieldIds: {
              kind: 'array',
              of: { kind: 'string' },
              default: [],
            },
            hideFieldIds: {
              kind: 'array',
              of: { kind: 'string' },
              default: [],
            },
          },
        },
        default: [],
      },
    },
    indexes: [
      { keys: { tableId: 1 } },
      { keys: { tableSlug: 1 } },
      { keys: { workspace: 1 } },
      { keys: { workspace: 1, tableId: 1 }, options: { unique: true } },
    ],
  })
