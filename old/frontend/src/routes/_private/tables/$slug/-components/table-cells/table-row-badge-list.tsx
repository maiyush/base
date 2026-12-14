import * as React from 'react'

import { Badge } from '#/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { badgeStyleFromColor } from '#/lib/chip-color'
import { cn } from '#/lib/cn'
import { splitVisibleChips } from '#/lib/combobox-search'
import { m } from '#/paraglide/messages.js'

/** How many chips fit in the cell before the "+K" summary. */
const DEFAULT_MAX_BADGES = 3

type TableRowBadgeListProps<T> = {
  readonly values: ReadonlyArray<T>
  readonly renderLabel: (value: T, index: number) => React.ReactNode
  readonly getKey?: (value: T, index: number) => string | number
  readonly getColor?: (value: T, index: number) => string | null | undefined
  /**
   * Ready chip style, in place of the one derived from `getColor`. It is the case of the
   * dropdown, which paints the option with the strongest `chip-color` tone.
   */
  readonly getStyle?: (
    value: T,
    index: number,
  ) => React.CSSProperties | undefined
  /**
   * Visible chips; the rest becomes a "+K" that opens the whole list. Without a cap,
   * `flex-wrap` stacked the chips and the grid row reached 541px.
   */
  readonly max?: number
  /** The cell that uses the list is identified by these; without them, the list ones. */
  readonly 'data-slot'?: string
  readonly 'data-testid'?: string
}

export function TableRowBadgeList<T>({
  values,
  renderLabel,
  getKey = (_: T, i: number): string | number => i,
  getColor,
  getStyle,
  max = DEFAULT_MAX_BADGES,
  'data-slot': dataSlot,
  'data-testid': dataTestId,
}: TableRowBadgeListProps<T>): React.JSX.Element {
  if (values.length === 0) {
    return (
      <span
        data-slot={dataSlot}
        data-testid={dataTestId}
        className="text-muted-foreground text-sm"
      >
        -
      </span>
    )
  }

  const { visible, hiddenCount } = splitVisibleChips(values, max)

  const renderBadge = (value: T, index: number): React.JSX.Element => {
    const style =
      getStyle?.(value, index) ?? badgeStyleFromColor(getColor?.(value, index))
    return (
      <Badge
        key={getKey(value, index)}
        variant="outline"
        className={cn('max-w-40', !style && 'text-muted-foreground')}
        style={style}
      >
        <span className="truncate">{renderLabel(value, index)}</span>
      </Badge>
    )
  }

  return (
    <div
      data-slot={dataSlot ?? 'table-row-badge-list'}
      data-testid={dataTestId ?? 'badge-list'}
      // A single line: what does not fit goes behind the "+K", not onto a second
      // line that stretches the grid row.
      className="flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden"
    >
      {visible.map((value, index) => renderBadge(value, index))}
      {hiddenCount > 0 && (
        <Popover>
          <PopoverTrigger
            // The grid row is clickable: opening the summary does not open the record.
            onClick={(event) => event.stopPropagation()}
            aria-label={m.tables_table_row_badge_list_see_more({ hiddenCount })}
            render={
              <Badge
                render={<button type="button" />}
                variant="secondary"
                className="cursor-pointer"
              />
            }
          >
            +{hiddenCount}
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex w-auto max-w-xs flex-wrap gap-1 p-2"
            onClick={(event) => event.stopPropagation()}
          >
            {values.map((value, index) => renderBadge(value, index))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
