import { DragDropProvider } from '@dnd-kit/react'
import type { DragEndEvent } from '@dnd-kit/react'
import { flexRender } from '@tanstack/react-table'
import type { Column, ReactTable } from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import React from 'react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useTableKeyboardNavigation } from '#/hooks/use-table-keyboard-navigation'
import { cn } from '#/lib/cn'
import type { DataTableFeatures } from '#/lib/data-table-features'
import {
  DND_PLUGINS,
  dndSensors,
  moveByStep,
  moveToSlot,
  sortableDrop,
} from '#/lib/dnd'
import { m } from '#/paraglide/messages.js'

import type { DataTableAriaSort } from './table-column-header'
import { DataTableSortContext } from './table-column-header'
import {
  DataTableDraggableHeader,
  DataTableResizeHandle,
} from './table-draggable-header'
import { DataTableEmpty } from './table-empty'
import { DataTableMobileCards } from './table-mobile-cards'

// At module level: a new function on every render would reconfigure the sensors.
const COLUMN_DRAG_SENSORS = dndSensors(5)

/**
 * `th` that receives the `aria-sort` published by the `DataTableColumnHeader`
 * inside it. A column without `orderKey` publishes nothing and has no attribute.
 */
function SortableTableHead(
  props: React.ComponentProps<typeof TableHead>,
): React.JSX.Element {
  const [sort, setSort] = React.useState<DataTableAriaSort | undefined>(
    undefined,
  )
  return (
    <DataTableSortContext.Provider value={setSort}>
      <TableHead
        {...props}
        aria-sort={sort}
      />
    </DataTableSortContext.Provider>
  )
}

/**
 * Width from the column variable and, when pinned, `sticky` on its side. The
 * `zIndex` is the header's (30) or the cell's (10).
 */
function columnStyle<TData extends object>(
  column: Column<DataTableFeatures, TData, unknown>,
  pinnedZIndex: number,
): React.CSSProperties {
  const isPinned = column.getIsPinned()
  const style: React.CSSProperties = {
    width: `calc(var(--col-${column.id}-size) * 1px)`,
  }
  if (isPinned) {
    style.position = 'sticky'
    style.zIndex = pinnedZIndex
  }
  if (isPinned === 'start') style.left = `${column.getStart('start')}px`
  if (isPinned === 'end') style.right = `${column.getAfter('end')}px`
  return style
}

export type DataTableProps<TData extends object> = {
  /**
   * The TanStack instance.
   *
   * **It goes by prop, not by context**, and the reason is written in the
   * simple-hub `table-context.ts`: a `React.Context` does not carry the generic
   * of its provider, and the instance takes `TData` in parameter position
   * (`options`, `getRowId`, `accessorFn`). Under `strictFunctionTypes`,
   * `TanstackTable<DataTableFeatures, Table>` is no longer a `TanstackTable<DataTableFeatures, unknown>`;
   * storing it in a context would cost an `as` or an `any` and erase the record
   * type across the whole tree.
   */
  // `ReactTable` (what `useTable` returns), not the core `Table`: it is the one
  // with the reactive `state` this screen reads.
  readonly table: ReactTable<DataTableFeatures, TData>
  readonly stickyHeader?: boolean
  readonly onRowClick?: (row: TData) => void
  /**
   * The pointer entered the row or the keyboard focused it: the navigation of
   * `onRowClick` is likely, so the caller can warm the detail data. Clicking a
   * row is not a `<Link>`, which the router already preloads on intent.
   */
  readonly onRowIntent?: (row: TData) => void
  readonly emptyMessage?: string
  /**
   * The whole empty state, in place of `DataTableEmpty` with `emptyMessage`: the
   * list that has an action to offer ("+ Novo registro") or the loading state.
   */
  readonly emptyState?: React.ReactNode
  /**
   * Turns on virtualization, keyboard navigation and column dragging at once.
   *
   * It was a sibling `InteractiveDataTable` that only forwarded the three flags. One
   * more component for a prop value is one more piece to maintain.
   */
  readonly interactive?: boolean
  readonly enableVirtualization?: boolean
  readonly enableKeyboardNavigation?: boolean
  readonly enableColumnDragging?: boolean
  /** The caller's test-id (`users-table`, `bpm-table`); it used to be discarded. */
  readonly 'data-testid'?: string
}

export function DataTable<TData extends object>({
  table,
  stickyHeader = true,
  onRowClick,
  onRowIntent,
  emptyMessage = m.kit_table_no_record_found(),
  emptyState,
  interactive = false,
  enableVirtualization = interactive,
  enableKeyboardNavigation = interactive,
  enableColumnDragging = interactive,
  'data-testid': testId,
}: DataTableProps<TData>): React.JSX.Element {
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const columnOrder = table.state.columnOrder
  let columnIds = table.getVisibleFlatColumns().map((c) => c.id)
  if (columnOrder.length) columnIds = columnOrder

  const { containerProps, isCellFocused } = useTableKeyboardNavigation({
    table,
    enabled: enableKeyboardNavigation,
    onRowClick,
  })

  const rows = table.getRowModel().rows

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns functions the compiler cannot memoize; it skips this component, the intended fallback
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 10,
    enabled: enableVirtualization,
  })

  // The sortable item `index` counts only the visible columns; the stored order
  // also has the hidden ones.
  const visibleIds = table.getVisibleLeafColumns().map((c) => c.id)

  function handleDragEnd(event: DragEndEvent): void {
    const drop = sortableDrop(event)
    if (!drop) return
    const next = moveToSlot(columnIds, visibleIds, drop.id, drop.index)
    if (next) table.setColumnOrder(next)
  }

  // "Move" by click, the single-pointer alternative to dragging.
  function moveColumn(columnId: string, step: -1 | 1): void {
    const next = moveByStep(columnIds, visibleIds, columnId, step)
    if (next) table.setColumnOrder(next)
  }

  // Computed on every render, like the `getTotalSize()` of the `style` below: the
  // `table` from `useTable` is a new object per render (memo over the options),
  // so a `useMemo` keyed on it would save nothing, and with it it served the
  // variables of a stale column list (a new column without `--col-<id>-size`).
  const columnSizeVars: Record<`--col-${string}-size`, number> = {}
  for (const header of table.getFlatHeaders()) {
    columnSizeVars[`--col-${header.column.id}-size`] = header.column.getSize()
  }

  let scrollContainerRef: React.RefObject<HTMLDivElement | null> | undefined
  if (enableVirtualization) {
    scrollContainerRef = scrollRef
  }

  const empty = emptyState ?? <DataTableEmpty title={emptyMessage} />

  const renderCells = (
    row: (typeof rows)[number],
    rowIndex: number,
  ): React.ReactNode =>
    row.getVisibleCells().map((cell, colIndex) => (
      <TableCell
        key={cell.id}
        data-focused={isCellFocused(rowIndex, colIndex) || undefined}
        data-pinned={cell.column.getIsPinned() || undefined}
        // `overflow-hidden`: with `table-fixed` and `whitespace-nowrap`,
        // a long date spilled into the neighboring column. `text-ellipsis`: raw text
        // (column without `cell`) was cut off abruptly, with no "…".
        className="overflow-hidden text-ellipsis data-pinned:bg-background data-[focused]:ring-2 data-[focused]:ring-primary data-[focused]:ring-inset"
        style={columnStyle(cell.column, 10)}
      >
        {flexRender(cell.column.columnDef.cell, cell.getContext())}
      </TableCell>
    ))

  const tableContent = (
    <div
      data-slot="data-table"
      data-testid="data-table"
      ref={scrollContainerRef}
      className={cn(
        'relative hidden w-full overflow-x-auto sm:block',
        // Height cap: without it the `div` grew with the rows, the virtualizer
        // window was the whole list and every row went to the DOM.
        // ponytail: fixed cap from the viewport; switch to the `PageShellContent`
        // scroller if the shell starts measuring its own height.
        enableVirtualization && 'max-h-[calc(100dvh-12rem)] overflow-y-auto',
      )}
    >
      {/* `table-fixed`: in automatic layout the `th` width is only a hint,
          and dragging the resize handle did not change the column. The table
          width is the sum of the columns (at least the container's): with
          `w-full` alone `table-fixed` squeezed every column onto the screen,
          the headers overlapped and one covered the other's click. */}
      {/* The keyboard grid goes on the `<table>` itself: a `role="grid"` on
          the wrapping `div` held a table instead of rows
          (axe `aria-required-children`); on the table, `tr` and `td` are the
          grid's rows and cells (WAI-ARIA grid pattern). */}
      <Table
        {...containerProps}
        className="table-fixed"
        style={{
          ...columnSizeVars,
          width: table.getTotalSize(),
          minWidth: '100%',
        }}
      >
        <TableHeader
          data-testid="data-table-header"
          className={cn(stickyHeader && 'sticky top-0 bg-background z-sticky')}
        >
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const isPinned = header.column.getIsPinned()
                const headerStyle = columnStyle(header.column, 30)

                let headerContent: React.ReactNode = null
                if (!header.isPlaceholder) {
                  headerContent = flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )
                }
                if (!header.isPlaceholder && enableColumnDragging) {
                  headerContent = (
                    <DataTableDraggableHeader
                      header={header}
                      count={visibleIds.length}
                      onMove={(step) => moveColumn(header.column.id, step)}
                    >
                      {headerContent}
                    </DataTableDraggableHeader>
                  )
                }

                return (
                  <SortableTableHead
                    key={header.id}
                    data-pinned={isPinned || undefined}
                    className="group relative data-pinned:bg-background"
                    style={headerStyle}
                  >
                    {headerContent}
                    {header.column.getCanResize() && (
                      <DataTableResizeHandle header={header} />
                    )}
                  </SortableTableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody data-testid="data-table-body">
          {rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={table.getAllColumns().length}
                className="whitespace-normal p-0 text-center"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
          {enableVirtualization && (
            <>
              {/* Height-only spacers: an empty 0 px `<tr>` was read as a row by the
                  screen reader and counted as a record. */}
              {(virtualizer.getVirtualItems().at(0)?.start ?? 0) > 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={table.getAllColumns().length}
                    style={{
                      height: virtualizer.getVirtualItems().at(0)?.start ?? 0,
                    }}
                  />
                </tr>
              )}
              {virtualizer.getVirtualItems().map((virtualRow) => {
                // The virtualizer counts `rows.length` items, so the index
                // always exists; the check only makes that explicit.
                const row = rows[virtualRow.index]
                if (!row) return null
                return (
                  <TableRow
                    key={row.id}
                    data-testid={`table-row-${virtualRow.index}`}
                    className={cn(onRowClick && 'cursor-pointer')}
                    data-state={
                      (row.getIsSelected() && 'selected') || undefined
                    }
                    onClick={() => onRowClick?.(row.original)}
                    onPointerEnter={() => onRowIntent?.(row.original)}
                    onFocus={() => onRowIntent?.(row.original)}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                  >
                    {renderCells(row, virtualRow.index)}
                  </TableRow>
                )
              })}
              {virtualizer.getVirtualItems().length > 0 &&
                virtualizer.getTotalSize() -
                  (virtualizer.getVirtualItems().at(-1)?.end ?? 0) >
                  0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={table.getAllColumns().length}
                      style={{
                        height:
                          virtualizer.getTotalSize() -
                          (virtualizer.getVirtualItems().at(-1)?.end ?? 0),
                      }}
                    />
                  </tr>
                )}
            </>
          )}
          {!enableVirtualization &&
            rows.map((row, rowIndex) => (
              <TableRow
                key={row.id}
                data-testid={`table-row-${rowIndex}`}
                className={cn(onRowClick && 'cursor-pointer')}
                data-state={(row.getIsSelected() && 'selected') || undefined}
                onClick={() => onRowClick?.(row.original)}
                onPointerEnter={() => onRowIntent?.(row.original)}
                onFocus={() => onRowIntent?.(row.original)}
              >
                {renderCells(row, rowIndex)}
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </div>
  )

  const mobileCards = (
    <div className="sm:hidden">
      <DataTableMobileCards
        table={table}
        onRowClick={onRowClick}
        onRowIntent={onRowIntent}
        empty={empty}
      />
    </div>
  )

  let content = (
    <>
      {tableContent}
      {mobileCards}
    </>
  )

  if (enableColumnDragging) {
    content = (
      <>
        <DragDropProvider
          plugins={DND_PLUGINS}
          sensors={COLUMN_DRAG_SENSORS}
          onDragEnd={handleDragEnd}
        >
          {tableContent}
        </DragDropProvider>
        {mobileCards}
      </>
    )
  }

  if (!testId) return content

  // `contents`: the wrapper only carries the caller's test-id, without becoming a
  // box in the layout. The inner `data-table` stays where it was.
  return (
    <div
      data-slot="data-table-root"
      data-testid={testId}
      className="contents"
    >
      {content}
    </div>
  )
}
