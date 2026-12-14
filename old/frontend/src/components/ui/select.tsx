'use client'

import { Select as SelectPrimitive } from '@base-ui/react/select'
import { CaretDownIcon, CaretUpIcon, CheckIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { useFieldInvalid } from '#/components/ui/field'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

// casa: `onValueChange` normalized to `string` (Base UI also sends `null`)
/**
 * Base UI `onValueChange` gives `string | null` (the `null` comes from clearing
 * the selection) and a second event details argument. The whole app treats
 * the Select value as `string`, so the wrapper normalizes here instead of
 * spreading `?? ''` across ~30 calls.
 */
type SelectProps = Merge<
  Omit<SelectPrimitive.Root.Props<string>, 'onValueChange' | 'items'>,
  {
    readonly onValueChange?: (value: string) => void
    readonly items?: ReadonlyArray<SelectItemData>
  }
>

// casa: SelectItemData: the options declared once, for the trigger label and the list
/**
 * An option of a `Select`: what goes to the list and to the trigger label.
 *
 * `label` is a `ReactNode` because Base UI renders the matched label as
 * children of `Select.Value`; there is an option whose label is JSX (the dimmed
 * "Sem valor padrao" of the DROPDOWN default value).
 */
export type SelectItemData = {
  readonly value: string
  readonly label: React.ReactNode
  readonly className?: string
  // casa: items context: without `items` on the Root the trigger prints the raw value
  /** The DROPDOWN option color, which is per item and not per list. */
  readonly style?: React.CSSProperties
}

const EMPTY_ITEMS: ReadonlyArray<SelectItemData> = []

/**
 * The options `SelectContent` draws.
 *
 * Base UI resolves the trigger label through the `Root` `items` prop
 * (`resolveSelectedLabel`): without it `Select.Value` prints the **raw value**:
 * the DROPDOWN option uuid, the field type `TEXT_SHORT`. Radix
 * resolved it through the mounted item, and the migration brought that difference along.
 *
 * Registering the label on `SelectItem` mount does not work: `Select.Portal` only
 * mounts the list with the popup open, so the trigger's first paint would have
 * no label. Hence the context: the call site declares the options once, `Root`
 * receives them to resolve the label and `SelectContent` to draw the list.
 */
const SelectItemsContext = React.createContext<ReadonlyArray<SelectItemData>>(
  [],
)

// casa: Select publishes `items` to the Root and to SelectContent
function Select({
  onValueChange,
  items,
  ...props
}: SelectProps): React.JSX.Element {
  // Without `items` the `Root` receives `undefined`, which is the previous behavior:
  // whoever does not declare options yet stays the same.
  const contextItems = items ?? EMPTY_ITEMS

  return (
    <SelectItemsContext.Provider value={contextItems}>
      <SelectPrimitive.Root
        {...props}
        items={items}
        onValueChange={(value) => onValueChange?.(value ?? '')}
      />
    </SelectItemsContext.Provider>
  )
}

function SelectGroup({
  className,
  ...props
}: SelectPrimitive.Group.Props): React.JSX.Element {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn('scroll-my-1 p-1', className)}
      {...props}
    />
  )
}

function SelectValue({
  className,
  ...props
}: SelectPrimitive.Value.Props): React.JSX.Element {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn('flex flex-1 text-left', className)}
      {...props}
    />
  )
}

function SelectTrigger({
  className,
  size = 'default',
  children,
  ...props
  // casa: Merge instead of & for the props, and `aria-invalid` from the Field
}: Merge<
  SelectPrimitive.Trigger.Props,
  { readonly size?: 'sm' | 'default' }
>): React.JSX.Element {
  const fieldInvalid = useFieldInvalid()
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 pointer-coarse:data-[size=default]:h-11 data-[size=sm]:h-7 pointer-coarse:data-[size=sm]:h-11 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
      // casa: `aria-invalid` after the caller's props, from the Field
      aria-invalid={props['aria-invalid'] ?? (fieldInvalid || undefined)}
    >
      {children}
      <SelectPrimitive.Icon
        render={
          <CaretDownIcon className="pointer-events-none size-4 text-muted-foreground" />
        }
      />
    </SelectPrimitive.Trigger>
  )
}

// casa: Merge instead of &; `children` may be a render function per item
type SelectContentProps = Merge<
  Merge<
    Omit<SelectPrimitive.Popup.Props, 'children'>,
    Pick<
      SelectPrimitive.Positioner.Props,
      'align' | 'alignOffset' | 'side' | 'sideOffset' | 'alignItemWithTrigger'
    >
  >,
  {
    /**
     * Without `children`, the list comes from the `Select` `items`. As a function, each
     * option goes through it; that serves whoever needs per-item style
     * (the DROPDOWN option color). As a node, the content goes raw, for the
     * grouped lists that `items` does not describe.
     */
    readonly children?:
      React.ReactNode | ((item: SelectItemData) => React.ReactNode)
  }
>

function SelectContent({
  className,
  children,
  side = 'bottom',
  sideOffset = 4,
  align = 'center',
  alignOffset = 0,
  alignItemWithTrigger = true,
  ...props
}: SelectContentProps): React.JSX.Element {
  const items = React.useContext(SelectItemsContext)

  // casa: the list comes from `items` when there are no children
  let content: React.ReactNode = null
  if (typeof children === 'function') {
    content = <SelectGroup>{items.map((item) => children(item))}</SelectGroup>
  }
  if (typeof children !== 'function' && children != null) {
    content = children
  }
  if (children == null) {
    content = (
      <SelectGroup>
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            className={item.className}
            style={item.style}
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectGroup>
    )
  }

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        alignItemWithTrigger={alignItemWithTrigger}
        className="isolate z-dropdown"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          data-align-trigger={alignItemWithTrigger}
          className={cn(
            // casa: as wide as the content, at least the trigger (the registry pins it to the trigger width)
            'relative isolate z-dropdown max-h-(--available-height) w-max max-w-(--available-width) min-w-[max(var(--anchor-width),9rem)] origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            className,
          )}
          {...props}
        >
          <SelectScrollUpButton />
          <SelectPrimitive.List>{content}</SelectPrimitive.List>
          <SelectScrollDownButton />
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: SelectPrimitive.GroupLabel.Props): React.JSX.Element {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-label"
      className={cn('px-1.5 py-1 text-xs text-muted-foreground', className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: SelectPrimitive.Item.Props): React.JSX.Element {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
        {children}
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator
        render={
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />
        }
      >
        <CheckIcon className="pointer-events-none" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: SelectPrimitive.Separator.Props): React.JSX.Element {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn('pointer-events-none -mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<
  typeof SelectPrimitive.ScrollUpArrow
>): React.JSX.Element {
  return (
    <SelectPrimitive.ScrollUpArrow
      data-slot="select-scroll-up-button"
      className={cn(
        "top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <CaretUpIcon />
    </SelectPrimitive.ScrollUpArrow>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<
  typeof SelectPrimitive.ScrollDownArrow
>): React.JSX.Element {
  return (
    <SelectPrimitive.ScrollDownArrow
      data-slot="select-scroll-down-button"
      className={cn(
        "bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <CaretDownIcon />
    </SelectPrimitive.ScrollDownArrow>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
