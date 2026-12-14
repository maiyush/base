import { useRouter, useRouterState } from '@tanstack/react-router'
import { flexRender } from '@tanstack/react-table'
import type { Table as TanstackTable } from '@tanstack/react-table'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { withSingleOrder } from '#/lib/list-search'
import { m } from '#/paraglide/messages.js'

type DataTableMobileCardsProps<TData extends object> = {
  readonly table: TanstackTable<DataTableFeatures, TData>
  readonly onRowClick?: (row: TData) => void
  readonly onRowIntent?: (row: TData) => void
  /** The empty state, already built by `DataTable`. */
  readonly empty: React.ReactNode
}

// Stacked layout (label : value) for narrow screens. Reuses the column cell
// renderers and headers; no per-field-type handling here.
// Display columns (no `accessorFn`: select, actions, navigation) have no label
// and go on the top line of the card, beside the title. The title is the cell of
// the main column (`meta.primary`, or the first data one): drawn by its own
// renderer, it stays a link when the column is a link (the dynamic tables
// title opens the record).
export function DataTableMobileCards<TData extends object>({
  table,
  onRowClick,
  onRowIntent,
  empty,
}: DataTableMobileCardsProps<TData>): React.JSX.Element {
  const rows = table.getRowModel().rows
  const baseId = React.useId()

  if (rows.length === 0) {
    return <React.Fragment>{empty}</React.Fragment>
  }

  // The label comes from the plain text in `meta.label`. The rendered header is only
  // the fallback: in the low-code fields the title sits inside a `<Button>`
  // (link to edit the field), which the `<dt>` `[&_button]:hidden` hid
  // along with the label.
  const headerLabels = new Map<string, React.ReactNode>()
  for (const header of table.getFlatHeaders()) {
    if (header.isPlaceholder) continue
    const meta = header.column.columnDef.meta
    let label: React.ReactNode = meta?.label ?? meta?.field?.name
    if (!label) {
      label = flexRender(header.column.columnDef.header, header.getContext())
    }
    headerLabels.set(header.column.id, label)
  }

  return (
    <div
      data-slot="data-table-mobile-cards"
      className="flex flex-col gap-3 p-1"
    >
      <DataTableMobileSort table={table} />
      {rows.map((row, index) => {
        const cells = row.getVisibleCells()
        const displayCells = cells.filter(
          (cell) => cell.column.accessorFn == null,
        )
        const valueCells = cells.filter(
          (cell) => cell.column.accessorFn != null,
        )
        let titleCell = valueCells.find(
          (cell) => cell.column.columnDef.meta?.primary,
        )
        if (!titleCell) titleCell = valueCells[0]
        const dataCells = valueCells.filter((cell) => cell !== titleCell)

        let dataState: 'selected' | undefined = undefined
        if (row.getIsSelected()) dataState = 'selected'

        // The clickable card opens through a sibling `Button` stretched over the card
        // (not an ancestor): checkbox, actions menu and cell links
        // sit above it with `relative z-raised`, with no control inside a control.
        const titleId = `${baseId}-${row.id}-title`

        return (
          <div
            key={row.id}
            data-testid={`table-card-${index}`}
            data-state={dataState}
            className="bg-card relative flex flex-col gap-2 rounded-lg border p-3 data-[state=selected]:border-primary data-[state=selected]:bg-muted/40"
          >
            {onRowClick && (
              <Button
                type="button"
                variant="ghost"
                aria-labelledby={titleId}
                className="absolute inset-0 size-auto cursor-pointer rounded-lg p-0 hover:bg-transparent dark:hover:bg-transparent"
                onClick={() => onRowClick(row.original)}
                onPointerEnter={() => onRowIntent?.(row.original)}
                onFocus={() => onRowIntent?.(row.original)}
              />
            )}
            {(titleCell || displayCells.length > 0) && (
              <div className="flex items-start justify-between gap-2">
                {titleCell && (
                  <div
                    id={titleId}
                    data-slot="data-table-mobile-card-title"
                    // The title link is a tap target of its own: at least 24 px tall
                    // (WCAG 2.5.8), the line was 20.
                    className="min-w-0 flex-1 text-base font-medium [&_a]:relative [&_a]:z-raised [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center [&_button]:relative [&_button]:z-raised"
                  >
                    {flexRender(
                      titleCell.column.columnDef.cell,
                      titleCell.getContext(),
                    )}
                  </div>
                )}
                {displayCells.length > 0 && (
                  <div className="relative z-raised flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {displayCells.map((cell) => (
                      <div key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {dataCells.length > 0 && (
              <dl className="flex flex-col gap-1.5 [&_a]:relative [&_a]:z-raised [&_button]:relative [&_button]:z-raised">
                {dataCells.map((cell) => (
                  <div
                    key={cell.id}
                    className="flex items-start justify-between gap-3"
                  >
                    <dt className="text-muted-foreground pointer-events-none max-w-9/20 shrink-0 truncate text-xs font-medium [&_button]:hidden">
                      {headerLabels.get(cell.column.id)}
                    </dt>
                    <dd className="min-w-0 break-words text-right text-sm">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )
      })}
    </div>
  )
}

type DataTableMobileSortProps<TData extends object> = {
  readonly table: TanstackTable<DataTableFeatures, TData>
}

const DIRECTION_LABEL = { asc: 'crescente', desc: 'decrescente' } as const

/** `"order-name:asc"` -> key and direction; anything else, nothing. */
export function parseMobileSortValue(
  value: string,
): { orderKey: string; direction: 'asc' | 'desc' } | null {
  const separator = value.lastIndexOf(':')
  if (separator <= 0) return null
  const orderKey = value.slice(0, separator)
  const direction = value.slice(separator + 1)
  if (direction !== 'asc' && direction !== 'desc') return null
  return { orderKey, direction }
}

/** The order in the URL, in the options format (`"order-name:asc"`). */
function currentSortValue(search: object): string {
  let current = ''
  for (const [key, value] of Object.entries(search)) {
    if (!key.startsWith('order-')) continue
    if (value === 'asc' || value === 'desc') current = `${key}:${value}`
  }
  return current
}

/**
 * The "Ordenar por" of the mobile cards. Below `md` the table becomes cards and
 * the header (where each column's sort menu lives) does not show, so
 * there was no way to sort. The options come from the columns that declare
 * `meta.orderKey`, and navigation is the same as the header (`withSingleOrder`).
 */
export function DataTableMobileSort<TData extends object>({
  table,
}: DataTableMobileSortProps<TData>): React.JSX.Element | null {
  const router = useRouter()
  const current = useRouterState({
    select: (state) => currentSortValue(state.location.search),
  })
  const id = React.useId()

  const items: Array<SelectItemData> = []
  for (const column of table.getAllLeafColumns()) {
    const meta = column.columnDef.meta
    if (!meta?.orderKey) continue
    const label = meta.label ?? column.id
    for (const direction of ['asc', 'desc'] as const) {
      items.push({
        value: `${meta.orderKey}:${direction}`,
        label: `${label} (${DIRECTION_LABEL[direction]})`,
      })
    }
  }

  if (items.length === 0) return null

  return (
    // The label keeps its width and the select takes the rest: with the
    // horizontal `flex-auto` on the label, at 360 px the select cut the
    // option ("Criado em (d…").
    <Field
      orientation="horizontal"
      data-testid="data-table-mobile-sort"
      className="gap-2 px-1 [&>[data-slot=field-label]]:flex-none"
    >
      <FieldLabel
        htmlFor={id}
        className="shrink-0 text-xs font-normal text-muted-foreground"
      >
        {m.kit_table_mobile_cards_sort()}
      </FieldLabel>
      <Select
        items={items}
        value={current}
        onValueChange={(value) => {
          const parsed = parseMobileSortValue(value)
          if (!parsed) return
          void router.navigate({
            to: '.',
            search: (state) =>
              withSingleOrder(state, parsed.orderKey, parsed.direction),
          })
        }}
      >
        <SelectTrigger
          id={id}
          size="sm"
          className="min-w-0 flex-1"
        >
          <SelectValue placeholder={m.kit_table_mobile_cards_default()} />
        </SelectTrigger>
        <SelectContent />
      </Select>
    </Field>
  )
}
