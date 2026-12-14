import type { Icon } from '@phosphor-icons/react'

import { Toggle } from '#/components/ui/toggle'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

/**
 * The Toggle props pass through: that is what lets the button be the trigger
 * itself of a Popover/Dialog (`render={<ToolbarButton />}`). Before, the
 * trigger was a `<div>` around the button, interactive inside interactive,
 * and the screen reader announced two controls.
 */
type ToolbarButtonProps = Merge<
  Omit<
    React.ComponentProps<typeof Toggle>,
    'pressed' | 'onPressedChange' | 'children' | 'className' | 'disabled'
  >,
  {
    readonly icon?: Icon
    /** Required: it is the button's accessible name (it only has an icon). */
    readonly tooltip: string
    readonly action?: () => void
    readonly isActive?: boolean
    readonly disabled?: boolean
    readonly className?: string
    readonly children?: React.ReactNode
    readonly 'data-testid'?: string
  }
>

export function ToolbarButton({
  icon: Icon,
  tooltip,
  action,
  isActive = false,
  disabled = false,
  className,
  children,
  'data-testid': testId,
  ...rest
}: ToolbarButtonProps): React.JSX.Element {
  // The button only has an icon: the tooltip text is the name the screen reader reads.
  const button = (
    <Toggle
      {...rest}
      data-slot="editor-toolbar-button"
      data-testid={testId}
      aria-label={tooltip}
      pressed={isActive}
      // The click does not take focus off the editor: with focus on the button, what
      // was typed right after (before the command's `focus()` returned focus) was
      // lost, and the blur triggered the record auto-save on every click.
      onMouseDown={(event) => event.preventDefault()}
      onPressedChange={() => action?.()}
      disabled={disabled}
      className={cn('cursor-pointer', className)}
    >
      {Icon && <Icon />}
      {children}
    </Toggle>
  )

  // A disabled button (Undo without history) gets no hover: the Tooltip
  // on it never opened. The trigger becomes a <span> around it, which gets the
  // hover; out of the tab order, because the button already has its name in aria-label.
  if (disabled) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              data-slot="editor-toolbar-button-disabled"
              className="inline-flex"
            />
          }
        >
          {button}
        </TooltipTrigger>
        <TooltipContent side="bottom">{tooltip}</TooltipContent>
      </Tooltip>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent side="bottom">{tooltip}</TooltipContent>
    </Tooltip>
  )
}
