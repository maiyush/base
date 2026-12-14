import {
  columnOrderingFeature,
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  metaHelper,
  rowSelectionFeature,
  tableFeatures,
} from '@tanstack/react-table'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

/** The column `meta` the app tables read (label, low-code field). */
export type DataTableColumnMeta = {
  label?: string
  field?: WorkspaceFieldShowResponse
  /**
   * The URL `order-*` key that sorts by this column. The header receives it
   * as a prop; here it also stays for whoever does not draw the header: the
   * mobile cards, which build the "Ordenar por" from it.
   */
  orderKey?: string
  /**
   * The row's main column (the record title). The mobile card draws it
   * at the top, outside the label/value list. With none marked, the
   * first visible data column applies.
   */
  primary?: boolean
}

/** The table `meta`: data table slug and the saved state key. */
export type DataTableMeta = {
  slug?: string
  persistKey?: string
}

/**
 * The features every app table uses, registered once.
 *
 * In TanStack Table 9 nothing is built in: an unregistered feature has no API
 * (the package `migrate-v8-to-v9` skill). Sorting, filtering and pagination are left
 * out on purpose: they are done by the API, from the URL, and the table only
 * draws the page that arrived. The `meta` goes through `metaHelper`, per feature
 * set, instead of the global `ColumnMeta`/`TableMeta` augmentation.
 */
export const dataTableFeatures = tableFeatures({
  rowSelectionFeature,
  columnVisibilityFeature,
  columnPinningFeature,
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  tableMeta: metaHelper<DataTableMeta>(),
  columnMeta: metaHelper<DataTableColumnMeta>(),
})

export type DataTableFeatures = typeof dataTableFeatures
