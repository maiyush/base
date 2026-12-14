import { FIELD_TYPE, TABLE_STYLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'

import type { ExportedField } from '#extensions/core/tools/tables-import-export/export-table.types'
import type {
  PackagedStructure,
  PackagedTable,
} from '#extensions/core/tools/tables-import-export/import-table.types'

/**
 * Fixtures of the `tables-import-export` package. The same literal field and the
 * same empty `structure` lived written at length in the import spec,
 * in the inspector's and in the repository's.
 */

/** A minimal exported field: TEXT_SHORT `titulo`, everything off. */
export function exportedField(
  overrides: Partial<ExportedField> = {},
): ExportedField {
  return {
    name: 'Titulo',
    slug: 'titulo',
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    showInFilter: false,
    widthInForm: null,
    widthInList: null,
    widthInDetail: null,
    defaultValue: null,
    relationship: null,
    dropdown: [],
    category: [],
    group: null,
    ...overrides,
  }
}

/**
 * The `header` of a v2 package of one table. `exportedBy`/`exportedAt` are the
 * ones the attack specs use; the default `exportType` is the one of a package without rows.
 */
export function packageHeader(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version: '2.0.0',
    platform: 'lowcodejs',
    exportedBy: 'atacante',
    exportedAt: new Date().toISOString(),
    exportType: 'structure',
    tablesCount: 1,
    menusCount: 0,
    ...overrides,
  }
}

/**
 * A table of the package: `structure` in LIST, without a field, group or order, with
 * name and slug equal to the table's. `structure` overrides key by key.
 */
export function packagedTable(options: {
  slug: string
  name: string
  structure?: Partial<PackagedStructure>
  extra?: Omit<PackagedTable, 'structure'>
}): Merge<PackagedTable, { structure: PackagedStructure }> {
  return {
    tableSlug: options.slug,
    ...options.extra,
    structure: {
      name: options.name,
      slug: options.slug,
      description: null,
      style: TABLE_STYLE.LIST,
      fields: [],
      groups: [],
      fieldOrderList: [],
      fieldOrderForm: [],
      fieldOrderFilter: [],
      fieldOrderDetail: [],
      layoutFields: {},
      ...options.structure,
    },
  }
}
