import type {
  LayoutFields,
  Merge,
  RowRawFilters,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/**
 * The table views props. There are two shapes, and the difference is not
 * accidental: one family only draws, the other also writes.
 *
 */

/** Card and mosaic: they draw from the layout and the fields order. */
export type LayoutTableViewProps = {
  readonly data: Array<WorkspaceRowShowResponse>
  readonly headers: Array<WorkspaceFieldShowResponse>
  readonly order: Array<string>
  readonly layoutFields?: LayoutFields | null
}

/**
 * Calendar, forum, gantt and kanban: they need the `slug` to write and the
 * whole table to read configuration (layout fields, methods, groups).
 */
export type StatefulTableViewProps = {
  readonly data: Array<WorkspaceRowShowResponse>
  readonly headers: Array<WorkspaceFieldShowResponse>
  readonly tableSlug: string
  readonly table: WorkspaceTableShowResponse
  /**
   * The listing parameters that produced `data`, filters included. It is the key
   * of the cache where the view writes (`useRowListCache`) and the query the forum
   * refetches by polling; fetching another page without the filters swapped the filtered
   * list for the whole table.
   */
  readonly listParams: RowRawFilters
}

/** Everything the route hands to any view; each one reads its part. */
export type TableViewProps = Merge<LayoutTableViewProps, StatefulTableViewProps>
