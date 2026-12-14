import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'

import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

export type MoveAxis = 'vertical' | 'horizontal'

type MoveButton = {
  readonly icon: Icon
  readonly label: (inputs: { item: string }) => string
}

// The first button moves back (`-1`), the second forward (`1`), along the list axis.
const BUTTONS_BY_AXIS = {
  vertical: [
    { icon: ArrowUpIcon, label: m.kit_move_up },
    { icon: ArrowDownIcon, label: m.kit_move_down },
  ],
  horizontal: [
    { icon: ArrowLeftIcon, label: m.kit_move_left },
    { icon: ArrowRightIcon, label: m.kit_move_right },
  ],
} satisfies Record<MoveAxis, readonly [MoveButton, MoveButton]>

export type MoveButtonsProps = {
  /** The item name, read in each button label. */
  readonly item: string
  readonly index: number
  readonly count: number
  readonly onMove: (step: -1 | 1) => void
  readonly axis?: MoveAxis
  readonly disabled?: boolean
  readonly className?: string
}

/**
 * "Move" by click: the single-pointer alternative to dragging in every
 * reorderable list (`frontend.md` §10.10, §10.2). At the edge, the button on
 * that side is disabled.
 */
export function MoveButtons({
  item,
  index,
  count,
  onMove,
  axis = 'vertical',
  disabled = false,
  className,
}: MoveButtonsProps): React.JSX.Element {
  const [back, forward] = BUTTONS_BY_AXIS[axis]
  const BackIcon = back.icon
  const ForwardIcon = forward.icon
  const backLabel = back.label({ item })
  const forwardLabel = forward.label({ item })

  return (
    <span
      data-slot="move-buttons"
      className={cn('inline-flex items-center', className)}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={backLabel}
        title={backLabel}
        disabled={disabled || index <= 0}
        onClick={(event) => {
          event.stopPropagation()
          onMove(-1)
        }}
      >
        <BackIcon />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={forwardLabel}
        title={forwardLabel}
        disabled={disabled || index >= count - 1}
        onClick={(event) => {
          event.stopPropagation()
          onMove(1)
        }}
      >
        <ForwardIcon />
      </Button>
    </span>
  )
}
