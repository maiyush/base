import { Menu as MenuPrimitive } from '@base-ui/react/menu'
import { CaretRightIcon, CheckIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

function DropdownMenu({
  ...props
}: MenuPrimitive.Root.Props): React.JSX.Element {
  return (
    <MenuPrimitive.Root
      data-slot="dropdown-menu"
      {...props}
    />
  )
}

function DropdownMenuPortal({
  ...props
}: MenuPrimitive.Portal.Props): React.JSX.Element {
  return (
    <MenuPrimitive.Portal
      data-slot="dropdown-menu-portal"
      {...props}
    />
  )
}

function DropdownMenuTrigger({
  ...props
}: MenuPrimitive.Trigger.Props): React.JSX.Element {
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      {...props}
    />
  )
}

function DropdownMenuContent({
  align = 'start',
  alignOffset = 0,
  side = 'bottom',
  sideOffset = 4,
  // casa: `keepMounted` passed to the Portal, for menus that keep their state closed
  keepMounted,
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Merge<
    MenuPrimitive.Popup.Props,
    Pick<
      MenuPrimitive.Positioner.Props,
      'align' | 'alignOffset' | 'side' | 'sideOffset'
    >
  >,
  Pick<MenuPrimitive.Portal.Props, 'keepMounted'>
>): React.JSX.Element {
  return (
    <MenuPrimitive.Portal keepMounted={keepMounted}>
      <MenuPrimitive.Positioner
        className="isolate z-dropdown outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            // casa: as wide as the content, at least the trigger (the registry pins it to the trigger width)
            'z-dropdown max-h-(--available-height) w-max max-w-(--available-width) min-w-[max(var(--anchor-width),8rem)] origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95',
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  )
}

// casa: group scope of this wrapper: the primitive's group context is not exported
/**
 * Marks that what is below lives inside a `DropdownMenuGroup` (or
 * `DropdownMenuRadioGroup`) of this wrapper. The primitive's group context is not
 * exported, so the wrapper publishes its own.
 */
const DropdownMenuGroupScope = React.createContext(false)

function DropdownMenuGroup({
  ...props
}: MenuPrimitive.Group.Props): React.JSX.Element {
  return (
    // casa: publishes the group scope for DropdownMenuLabel
    <DropdownMenuGroupScope.Provider value={true}>
      <MenuPrimitive.Group
        data-slot="dropdown-menu-group"
        {...props}
      />
    </DropdownMenuGroupScope.Provider>
  )
}

// casa: GroupLabel only inside a group; outside, a plain `div` (the primitive throws without a Group)
/**
 * Menu section header. **Every use goes inside a `DropdownMenuGroup`**:
 * there it is the primitive's `Menu.GroupLabel`, which gives the group
 * `aria-labelledby` and the name the screen reader announces on entering the section.
 *
 * Outside a group it falls back to a styled `<div>`, without the association. The
 * fallback exists because `Menu.GroupLabel` calls `useMenuGroupRootContext()`, which
 * **throws** without a `Menu.Group` around it ("MenuGroupRootContext is missing",
 * error #31) and brings down the whole menu the moment it opens; that is what the
 * Radix migration silently brought. A forgotten loose label degrades, it does not break.
 */
function DropdownMenuLabel({
  className,
  inset,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  { readonly inset?: boolean }
>): React.JSX.Element {
  const inGroup = React.useContext(DropdownMenuGroupScope)
  const labelClassName = cn(
    'px-1.5 py-1 text-xs font-medium text-muted-foreground data-inset:pl-7',
    className,
  )
  if (inGroup) {
    return (
      <MenuPrimitive.GroupLabel
        data-slot="dropdown-menu-label"
        data-inset={inset}
        className={labelClassName}
        {...props}
      />
    )
  }
  return (
    <div
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={labelClassName}
      {...props}
    />
  )
}

function DropdownMenuItem({
  className,
  inset,
  variant = 'default',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  MenuPrimitive.Item.Props,
  {
    readonly inset?: boolean
    readonly variant?: 'default' | 'destructive'
    /**
     * A Radix-ism that type-checks and does not work: Base UI `Menu.Item` only has
     * `onClick` and `closeOnClick`. Since `Item.Props` extends `div` props,
     * `onSelect` passed as the DOM text-selection event and was spread on the
     * element: the handler never fired on click, and the item stayed dead without
     * a single warning. `never` makes the intersection collapse to `undefined` and TS
     * reject any relapse.
     */
    // casa: `onSelect` is a Radix-ism that type-checks and never fires here
    readonly onSelect?: never
  }
>): React.JSX.Element {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
        className,
      )}
      {...props}
    />
  )
}

function DropdownMenuSub({
  ...props
}: MenuPrimitive.SubmenuRoot.Props): React.JSX.Element {
  return (
    <MenuPrimitive.SubmenuRoot
      data-slot="dropdown-menu-sub"
      {...props}
    />
  )
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  MenuPrimitive.SubmenuTrigger.Props,
  { readonly inset?: boolean }
>): React.JSX.Element {
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <CaretRightIcon className="ml-auto" />
    </MenuPrimitive.SubmenuTrigger>
  )
}

function DropdownMenuSubContent({
  align = 'start',
  alignOffset = -3,
  side = 'right',
  sideOffset = 0,
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>): React.JSX.Element {
  return (
    <DropdownMenuContent
      data-slot="dropdown-menu-sub-content"
      className={cn(
        'w-auto min-w-[96px] rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
        className,
      )}
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  MenuPrimitive.CheckboxItem.Props,
  { readonly inset?: boolean }
>): React.JSX.Element {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      checked={checked}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-checkbox-item-indicator"
      >
        <MenuPrimitive.CheckboxItemIndicator>
          <CheckIcon />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({
  ...props
}: MenuPrimitive.RadioGroup.Props): React.JSX.Element {
  return (
    // casa: publishes the group scope for DropdownMenuLabel
    <DropdownMenuGroupScope.Provider value={true}>
      <MenuPrimitive.RadioGroup
        data-slot="dropdown-menu-radio-group"
        {...props}
      />
    </DropdownMenuGroupScope.Provider>
  )
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  MenuPrimitive.RadioItem.Props,
  { readonly inset?: boolean }
>): React.JSX.Element {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props): React.JSX.Element {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground',
        className,
      )}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}
