import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretLineLeftIcon,
  PushPinIcon,
  PushPinSlashIcon,
} from '@phosphor-icons/react'
import { Link, useSearch } from '@tanstack/react-router'
import type { RegisteredRouter, RouteIds } from '@tanstack/react-router'
import type { Column, ColumnDef, RowData } from '@tanstack/react-table'
import React from 'react'

import { TruncatedText, truncateText } from '#/components/common/truncated-text'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { cn } from '#/lib/cn'
import type {
  DataTableColumnMeta,
  DataTableFeatures,
} from '#/lib/data-table-features'
import { withSingleOrder } from '#/lib/list-search'
import { isIndeterminate } from '#/lib/selection'
import { m } from '#/paraglide/messages.js'
import type { RowRawFilters } from '@lowcodejs/shared'

/** The id of a route in the registered tree: a removed route breaks the build. */
type ListRouteId = RouteIds<RegisteredRouter['routeTree']>

// Generic over `TData`: in v9 the column is invariant over the row, and `unknown`
// is no longer a valid row (the row must be an object or an array).
type DataTableColumnHeaderProps<TData extends object> = {
  readonly title: string
  readonly orderKey?: string
  readonly routeId: ListRouteId
  readonly canNavigate?: boolean
  readonly onTitleClick?: () => void
  readonly column?: Column<DataTableFeatures, TData, unknown>
  /** `end` on numeric columns, which align the value to the right. */
  readonly align?: 'start' | 'end'
}

const ARIA_SORT_BY_ORDER = {
  asc: 'ascending',
  desc: 'descending',
} as const satisfies Record<'asc' | 'desc', DataTableAriaSort>

const SORT_OPTIONS = [
  {
    order: 'asc',
    get label(): string {
      return m.kit_table_sort_asc()
    },
    Icon: ArrowUpIcon,
  },
  {
    order: 'desc',
    get label(): string {
      return m.kit_table_sort_desc()
    },
    Icon: ArrowDownIcon,
  },
] as const

/**
 * The `meta` and the header of a column sortable through the URL, to spread in
 * the column definition: the label and the `order-*` key were written twice in
 * every column of every list (in `meta` and in the header props).
 */
export function sortableColumn(
  routeId: ListRouteId,
  title: () => string,
  orderKey: string,
): { meta: DataTableColumnMeta; header: () => React.JSX.Element } {
  return {
    // The title is read on the spot, in the current language (`i18n.md` §2).
    meta: {
      get label(): string {
        return title()
      },
      orderKey,
    },
    header: () => (
      <DataTableColumnHeader
        title={title()}
        orderKey={orderKey}
        routeId={routeId}
      />
    ),
  }
}

export function DataTableColumnHeader<TData extends object>({
  title,
  orderKey,
  routeId,
  canNavigate,
  onTitleClick,
  column,
  align = 'start',
}: DataTableColumnHeaderProps<TData>): React.JSX.Element {
  const search: RowRawFilters = useSearch({ from: routeId })

  const isPinned = column?.getIsPinned()
  // `!x === false` evaluates `(!x) === false`, which is false exactly when
  // `enableHiding` is `undefined`, the default of every normal column. The pin
  // column menu never showed outside the columns that declare the flag.
  const canPin = column && column.columnDef.enableHiding !== false

  let currentOrder: 'asc' | 'desc' | undefined = undefined
  if (orderKey) {
    const order = search[orderKey]
    if (order === 'asc' || order === 'desc') currentOrder = order
  }

  // The `th` belongs to `DataTable`; only the value of its `aria-sort` comes from here.
  const publishSort = React.use(DataTableSortContext)
  React.useEffect(() => {
    if (!publishSort || !orderKey) return
    let sort: DataTableAriaSort = 'none'
    if (currentOrder) sort = ARIA_SORT_BY_ORDER[currentOrder]
    publishSort(sort)
    return (): void => publishSort(undefined)
  }, [publishSort, orderKey, currentOrder])

  const isTitleTruncated = truncateText(title) !== title

  if (!orderKey && !column) {
    return <TruncatedText value={title} />
  }

  return (
    <div
      data-slot="data-table-column-header"
      data-testid={`column-header-${column?.id ?? orderKey ?? 'unknown'}`}
      // `flex` + `min-w-0`: the label shrinks with `…` instead of touching the
      // sort button and the neighboring column.
      data-align={align}
      className="flex w-full min-w-0 items-center data-[align=end]:justify-end"
    >
      {/* The Button itself is the tooltip trigger: a TruncatedText inside
          it nested two triggers. */}
      {onTitleClick && canNavigate && (
        <Tooltip disabled={!isTitleTruncated}>
          <TooltipTrigger
            delay={250}
            render={
              <Button
                // Neutral color of the shadcn data-table: with `variant="link"` every
                // grid header came out blue, as if it were a link.
                className={cn(
                  'h-auto min-w-0 shrink px-2 py-1 hover:bg-transparent',
                  'font-medium text-muted-foreground hover:text-foreground',
                  'cursor-pointer hover:underline',
                )}
                variant="ghost"
                aria-label={title}
                onClick={onTitleClick}
              />
            }
          >
            <span className="block truncate">{truncateText(title)}</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-sm whitespace-normal text-left">
            {title}
          </TooltipContent>
        </Tooltip>
      )}
      {(!onTitleClick || !canNavigate) && (
        <TruncatedText
          value={title}
          className="block min-w-0 truncate font-medium text-muted-foreground"
        />
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          // Icon-only button: without an accessible name the screen reader announced
          // only "button" on every column (found in the dev test).
          aria-label={m.kit_table_column_header_options_column({ title })}
          render={
            <Button
              // `relative z-raised`: the 44 px touch area of the neighbouring
              // move buttons (they come later in the header) covered this one,
              // and a click meant to sort moved the column (ROW-12).
              className="relative z-raised shrink-0"
              variant="ghost"
              size="icon-sm"
            />
          }
        >
          {currentOrder === 'asc' && <ArrowUpIcon />}
          {currentOrder === 'desc' && <ArrowDownIcon />}
          {!currentOrder && <CaretLineLeftIcon className="rotate-90" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {orderKey && (
            <DropdownMenuGroup>
              {SORT_OPTIONS.map(({ order, label, Icon }) => (
                <DropdownMenuItem
                  key={order}
                  data-testid={`sort-${order}-btn`}
                  render={
                    <Link
                      to="."
                      search={(state) =>
                        withSingleOrder(state, orderKey, order)
                      }
                    />
                  }
                >
                  <Icon data-icon="inline-start" />
                  <span>{label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          )}

          {canPin && column && (
            <>
              {orderKey && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {isPinned !== 'start' && (
                  <DropdownMenuItem onClick={() => column.pin('start')}>
                    <PushPinIcon data-icon="inline-start" />
                    <span>{m.kit_table_column_header_pin_left()}</span>
                  </DropdownMenuItem>
                )}
                {isPinned !== 'end' && (
                  <DropdownMenuItem onClick={() => column.pin('end')}>
                    <PushPinIcon
                      data-icon="inline-start"
                      className="rotate-90"
                    />
                    <span>{m.kit_table_column_header_pin_right()}</span>
                  </DropdownMenuItem>
                )}
                {isPinned && (
                  <DropdownMenuItem onClick={() => column.pin(false)}>
                    <PushPinSlashIcon data-icon="inline-start" />
                    <span>{m.kit_table_column_header_unpin()}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export type DataTableAriaSort = 'ascending' | 'descending' | 'none'

/**
 * Channel from the column header to the `th` that wraps it.
 *
 * `DataTableColumnHeader` knows the sorting (it reads `order-*` from the URL via
 * `orderKey`), but `aria-sort` must sit on the `th`, which `DataTable`
 * draws without knowing each column's `orderKey`. Outside `DataTable` the
 * context is `null` and the header publishes nothing.
 */
export const DataTableSortContext = React.createContext<
  ((sort: DataTableAriaSort | undefined) => void) | null
>(null)

/**
 * The selection column of the area lists (groups, menus, users, tables): the
 * page "select all" in the header and the checkbox of each row, which
 * does not let the click open the record.
 */
export function selectColumn<TData extends RowData>(params: {
  /** Row checkbox label: "Selecionar grupo". */
  readonly rowLabel: string
  /** "Select all" label (agrees with the list noun). */
  readonly allLabel?: string
  /** A row that does not enter the selection (system group) has no checkbox. */
  readonly isSelectable?: (row: TData) => boolean
}): ColumnDef<DataTableFeatures, TData, unknown> {
  return {
    id: '_select',
    enableHiding: false,
    enableResizing: false,
    size: 40,
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected()}
        indeterminate={isIndeterminate(
          table.getIsAllPageRowsSelected(),
          table.getIsSomePageRowsSelected(),
        )}
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label={params.allLabel ?? m.kit_table_column_header_select_all()}
      />
    ),
    cell: ({ row }): React.JSX.Element | null => {
      if (params.isSelectable && !params.isSelectable(row.original)) {
        return null
      }
      return (
        <div
          role="presentation"
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={params.rowLabel}
          />
        </div>
      )
    },
  }
}
