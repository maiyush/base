import { ModelRegistry } from '#core/define-model'
import {
  CASCADE_FILTER_OPERATORS,
  type CascadeDropdownConfig,
} from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const CASCADE_DROPDOWN_CONFIG_MODEL =
  ModelRegistry.defineModel<CascadeDropdownConfig>({
    name: 'CascadeDropdownConfig',
    collection: 'cascade_dropdown_field_configs',
    scoped: true,
    softDelete: false,
    fields: {
      targetTableSlug: { kind: 'string', required: true },
      targetFieldId: { kind: 'string', required: true },
      targetFieldSlug: { kind: 'string', required: true },
      sourceTableId: { kind: 'string', required: true },
      sourceTableSlug: { kind: 'string', required: true },
      parentFieldId: { kind: 'string', required: true },
      parentFieldSlug: { kind: 'string', required: true },
      childFieldId: { kind: 'string', required: true },
      childFieldSlug: { kind: 'string', required: true },
      enabled: { kind: 'boolean', default: true },
      parentWidth: { kind: 'number', default: 30 },
      childWidth: { kind: 'number', default: 70 },
      filters: {
        kind: 'array',
        of: {
          kind: 'subdocument',
          fields: {
            id: { kind: 'string', required: true },
            fieldId: { kind: 'string', required: true },
            fieldSlug: { kind: 'string', required: true },
            fieldType: { kind: 'string', required: true },
            operator: {
              kind: 'string',
              required: true,
              enum: [...CASCADE_FILTER_OPERATORS],
            },
            value: { kind: 'string', default: null },
            values: { kind: 'array', of: { kind: 'string' }, default: [] },
            dateStart: { kind: 'string', default: null },
            dateEnd: { kind: 'string', default: null },
          },
        },
        default: [],
      },
    },
    indexes: [
      { keys: { workspace: 1 } },
      {
        keys: { workspace: 1, targetTableSlug: 1, targetFieldId: 1 },
        options: { unique: true },
      },
    ],
  })
