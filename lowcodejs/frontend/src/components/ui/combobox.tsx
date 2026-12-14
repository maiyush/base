import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { CaretDownIcon, CheckIcon, XIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import { useFieldInvalid } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

// ============================================================================
// Root
// ============================================================================

const Combobox = ComboboxPrimitive.Root

// ============================================================================
// Value
// ============================================================================

function ComboboxValue({
  ...props
}: ComboboxPrimitive.Value.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Value
      data-slot="combobox-value"
      {...props}
    />
  )
}

// ============================================================================
// Icon
// ============================================================================

// casa: ComboboxIcon, the caret for a combobox built from parts
function ComboboxIcon({
  className,
  ...props
}: ComboboxPrimitive.Icon.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Icon
      data-slot="combobox-icon"
      className={cn('flex', className)}
      {...props}
    >
      <CaretDownIcon className="text-muted-foreground size-4" />
    </ComboboxPrimitive.Icon>
  )
}

// ============================================================================
// Trigger
// ============================================================================

function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      className={cn(
        // casa: visible focus ring and its own caret on the trigger
        "[&_svg:not([class*='size-'])]:size-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
      {...props}
    >
      {children}
      <CaretDownIcon className="text-muted-foreground pointer-events-none size-4" />
    </ComboboxPrimitive.Trigger>
  )
}

// ============================================================================
// Clear
// ============================================================================

// casa: the clear button styled here, with a translated name, instead of the registry InputGroupButton
function ComboboxClear({
  className,
  ...props
}: ComboboxPrimitive.Clear.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Clear
      data-slot="combobox-clear"
      aria-label={m.common_clear_selection()}
      className={cn(
        'text-muted-foreground hover:text-foreground flex size-6 items-center justify-center rounded transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    >
      <XIcon className="pointer-events-none size-4" />
    </ComboboxPrimitive.Clear>
  )
}

// ============================================================================
// Input
// ============================================================================

// casa: Escape with the list closed keeps the chosen value (`keepValueOnClosedEscape`)
type ComboboxInputKeyDown = ComboboxPrimitive.Input.Props['onKeyDown']

// Esc with the list closed: Base UI clears the combobox selected value (and
// text). Whoever presses Esc expects to cancel, not to erase what was already
// chosen; it was what cleared the "Tabela de relacionamento" in the field
// config. With the list closed the Base UI handler is skipped; with it open
// Esc still closes the list as before. Clearing still goes through `ComboboxClear`
// or by deleting the text.
function keepValueOnClosedEscape(
  onKeyDown: ComboboxInputKeyDown,
): ComboboxInputKeyDown {
  return (event) => {
    onKeyDown?.(event)
    if (event.key !== 'Escape') return
    if (event.currentTarget.getAttribute('aria-expanded') === 'true') return
    event.preventBaseUIHandler()
  }
}

function ComboboxInput({
  className,
  children,
  // No default: an explicit `false` here overrode the Root `disabled`, and the
  // dependent (cascading) field stayed enabled without the parent.
  // casa: no `disabled = false` default: it overrode the Root's `disabled`
  disabled,
  showTrigger = true,
  showClear = false,
  onKeyDown,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  ComboboxPrimitive.Input.Props,
  { readonly showTrigger?: boolean; readonly showClear?: boolean }
>): React.JSX.Element {
  return (
    <InputGroup className={cn('w-auto', className)}>
      {/* `disabled` on the Input, not on the `render` element: Base UI merges
          the `render` props over its own, and the `disabled={undefined}`
          there erased the Root `disabled` (the Input already joins both). */}
      {/* casa: `disabled` and the Escape guard on the Input, not on the `render` element */}
      <ComboboxPrimitive.Input
        render={<InputGroupInput />}
        disabled={disabled}
        onKeyDown={keepValueOnClosedEscape(onKeyDown)}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          // casa: the trigger styled here, with a translated name, instead of the registry InputGroupButton
          <ComboboxPrimitive.Trigger
            data-slot="combobox-trigger"
            aria-label={m.kit_combobox_open_options()}
            className="text-muted-foreground flex size-6 items-center justify-center rounded transition-colors hover:text-foreground data-pressed:bg-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            disabled={disabled}
          >
            <CaretDownIcon className="pointer-events-none size-4" />
          </ComboboxPrimitive.Trigger>
        )}
        {showClear && <ComboboxClear disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  )
}

// ============================================================================
// Content (Portal + Positioner + Popup)
// ============================================================================

function ComboboxContent({
  className,
  side = 'bottom',
  sideOffset = 6,
  align = 'start',
  alignOffset = 0,
  anchor,
  ...props
  // casa: Merge instead of & for the props; `anchor` reaches the Positioner
}: Merge<
  ComboboxPrimitive.Popup.Props,
  Pick<
    ComboboxPrimitive.Positioner.Props,
    'side' | 'align' | 'sideOffset' | 'alignOffset' | 'anchor'
  >
>): React.JSX.Element {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        // casa: `pointer-events-auto`, the list opens above a dialog that is already
        // open; the `z-dropdown` layer sits above `z-modal` (`frontend.md` §6)
        className="isolate z-dropdown pointer-events-auto"
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          data-chips={!!anchor}
          className={cn(
            // casa: older registry popup classes; no `max-h-(--available-height)`, so the list flips up (#22)
            'bg-popover text-popover-foreground',
            'ring-foreground/10 rounded-md shadow-md ring-1',
            'max-h-72 min-w-36 overflow-hidden',
            // No `max-h-[var(--available-height)]` (#22): shrinking to fit
            // below prevented the collision, and the Positioner never flipped up;
            // the list opened at 13px in the forum composer.
            'w-[var(--anchor-width)] max-w-[var(--available-width)]',
            'min-w-[calc(var(--anchor-width)+1.75rem)]',
            'origin-[var(--transform-origin)]',
            'data-open:animate-in data-closed:animate-out',
            'data-closed:fade-out-0 data-open:fade-in-0',
            'data-closed:zoom-out-95 data-open:zoom-in-95',
            'data-[side=bottom]:slide-in-from-top-2',
            'data-[side=left]:slide-in-from-right-2',
            'data-[side=right]:slide-in-from-left-2',
            'data-[side=top]:slide-in-from-bottom-2',
            'duration-100',
            '*:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0',
            '*:data-[slot=input-group]:h-8 *:data-[slot=input-group]:shadow-none',
            '*:data-[slot=input-group]:bg-input/30 *:data-[slot=input-group]:border-input/30',
            'group/combobox-content relative',
            'data-[chips=true]:min-w-[var(--anchor-width)]',
            className,
          )}
          {...props}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

// ============================================================================
// List
// ============================================================================

function ComboboxList({
  className,
  ...props
}: ComboboxPrimitive.List.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn(
        // casa: older registry list height and `overscroll-contain`; resync needs a browser check
        'no-scrollbar max-h-[min(18rem,calc(var(--available-height)-2.25rem))]',
        'scroll-py-1 overflow-y-auto p-1 data-empty:p-0',
        'overscroll-contain',
        className,
      )}
      {...props}
    />
  )
}

// ============================================================================
// Item
// ============================================================================

function ComboboxItem({
  className,
  children,
  ...props
}: ComboboxPrimitive.Item.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        // casa: option tone through CSS variables, so the highlight classes still win
        // The option tone comes in through a variable so the state classes
        // below can override it. With an inline style the highlight vanished:
        // inline always beats a class.
        'bg-[var(--tone-bg,transparent)] text-[var(--tone-fg,inherit)]',
        'data-highlighted:bg-accent data-highlighted:text-accent-foreground',
        'relative flex w-full cursor-default items-center gap-2',
        'rounded-sm py-1.5 pr-8 pl-2 text-sm',
        'outline-hidden select-none',
        "[&_svg:not([class*='size-'])]:size-4",
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0',
        className,
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={
          // casa: the check icon inside the indicator's `render`
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
            <CheckIcon className="pointer-events-none" />
          </span>
        }
      />
    </ComboboxPrimitive.Item>
  )
}

// ============================================================================
// Group
// ============================================================================

function ComboboxGroup({
  className,
  ...props
}: ComboboxPrimitive.Group.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Group
      data-slot="combobox-group"
      className={cn(className)}
      {...props}
    />
  )
}

// ============================================================================
// Label (GroupLabel)
// ============================================================================

function ComboboxLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      // casa: older registry label classes; resync needs a browser check
      className={cn('text-muted-foreground px-2 py-1.5 text-xs', className)}
      {...props}
    />
  )
}

// ============================================================================
// Collection
// ============================================================================

function ComboboxCollection({
  ...props
}: ComboboxPrimitive.Collection.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Collection
      data-slot="combobox-collection"
      {...props}
    />
  )
}

// ============================================================================
// Empty
// ============================================================================

function ComboboxEmpty({
  className,
  ...props
}: ComboboxPrimitive.Empty.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn(
        // casa: older registry empty-state classes; resync needs a browser check
        'text-muted-foreground hidden w-full justify-center py-2 text-center text-sm',
        'group-data-empty/combobox-content:flex',
        className,
      )}
      {...props}
    />
  )
}

// ============================================================================
// Separator
// ============================================================================

function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      className={cn('bg-border -mx-1 my-1 h-px', className)}
      {...props}
    />
  )
}

// ============================================================================
// Chips (Multiple)
// ============================================================================

function ComboboxChips({
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentPropsWithRef<typeof ComboboxPrimitive.Chips>,
  ComboboxPrimitive.Chips.Props
>): React.JSX.Element {
  return (
    <ComboboxPrimitive.Chips
      data-slot="combobox-chips"
      className={cn(
        // casa: older registry chips classes (`min-h-9`, `rounded-md`); resync needs a browser check
        'dark:bg-input/30 border-input',
        'focus-within:border-ring focus-within:ring-ring/50',
        'has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40',
        'has-aria-invalid:border-destructive dark:has-aria-invalid:border-destructive/50',
        // casa: `pointer-coarse:min-h-11`: 44 px on a touch screen, like the
        // other fields (`_standards/frontend.md` §10.2)
        'flex min-h-9 pointer-coarse:min-h-11 flex-wrap items-center gap-1.5',
        'rounded-md border bg-transparent bg-clip-padding px-2.5 py-1.5 text-sm shadow-xs',
        'transition-[color,box-shadow] focus-within:ring-[3px] has-aria-invalid:ring-[3px]',
        'has-data-[slot=combobox-chip]:px-1.5',
        className,
      )}
      {...props}
    />
  )
}

// ============================================================================
// Chip
// ============================================================================

function ComboboxChip({
  className,
  children,
  showRemove = true,
  ...props
  // casa: Merge instead of & for the props, with `showRemove`
}: Merge<
  ComboboxPrimitive.Chip.Props,
  { readonly showRemove?: boolean }
>): React.JSX.Element {
  // The "x" is icon-only: the name comes from the chip label ("Remover <rotulo>").
  // casa: the remove button is named after the chip label (translated, `m.*()`)
  let removeLabel = m.common_remove()
  if (typeof props['aria-label'] === 'string' && props['aria-label']) {
    removeLabel = m.kit_combobox_remove_named({ label: props['aria-label'] })
  }
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      className={cn(
        'bg-muted text-foreground',
        // casa: older registry chip classes; resync needs a browser check
        'flex h-[calc(1.375rem)] w-fit items-center justify-center gap-1',
        'rounded-sm px-1.5 text-xs font-medium whitespace-nowrap',
        'has-data-[slot=combobox-chip-remove]:pr-0',
        'has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
      {showRemove && (
        // casa: the remove button through `render` with the house Button
        <ComboboxPrimitive.ChipRemove
          className="-ml-1 opacity-50 hover:opacity-100"
          data-slot="combobox-chip-remove"
          aria-label={removeLabel}
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-5 p-0"
            >
              <XIcon className="pointer-events-none size-3" />
            </Button>
          }
        />
      )}
    </ComboboxPrimitive.Chip>
  )
}

// ============================================================================
// ChipsInput
// ============================================================================

function ComboboxChipsInput({
  className,
  onKeyDown,
  ...props
}: ComboboxPrimitive.Input.Props): React.JSX.Element {
  // casa: `aria-invalid` from the Field and the Escape guard on the chips input
  const fieldInvalid = useFieldInvalid()
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-chip-input"
      className={cn('min-w-16 flex-1 outline-none', className)}
      onKeyDown={keepValueOnClosedEscape(onKeyDown)}
      {...props}
      aria-invalid={props['aria-invalid'] ?? (fieldInvalid || undefined)}
    />
  )
}

// ============================================================================
// Status
// ============================================================================

// casa: ComboboxStatus, the async status line of the list
function ComboboxStatus({
  className,
  ...props
}: ComboboxPrimitive.Status.Props): React.JSX.Element {
  return (
    <ComboboxPrimitive.Status
      data-slot="combobox-status"
      className={cn(
        'text-muted-foreground flex items-center gap-2 py-1 pl-4 pr-5 text-sm empty:hidden',
        className,
      )}
      {...props}
    />
  )
}

// ============================================================================
// Hooks
// ============================================================================

function useComboboxAnchor(): React.RefObject<HTMLDivElement | null> {
  return React.useRef<HTMLDivElement | null>(null)
}

// ============================================================================
// Exports
// ============================================================================

export {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxClear,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxIcon,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
}
