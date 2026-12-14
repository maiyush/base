import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { SidebarIcon } from '@phosphor-icons/react'
import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Kbd, KbdGroup } from '#/components/ui/kbd'
import { Separator } from '#/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { useIsMobile } from '#/hooks/use-mobile'
import { cn } from '#/lib/cn'
import type { CSSVariables } from '#/lib/cn'
import { isSidebarShortcut } from '#/lib/sidebar-shortcut'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

const SIDEBAR_COOKIE_NAME = 'sidebar_state'
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7
const SIDEBAR_WIDTH = '16rem'
const SIDEBAR_WIDTH_MOBILE = '18rem'
const SIDEBAR_WIDTH_ICON = '3rem'
// casa: typed CSS variables instead of `as React.CSSProperties`; the shortcut lives in lib/sidebar-shortcut
const MOBILE_SIDEBAR_STYLE: CSSVariables = {
  '--sidebar-width': SIDEBAR_WIDTH_MOBILE,
}

// casa: the `sidebar_state` cookie is read back (the registry only writes it)
/**
 * The `sidebar_state` written by `setOpen`. It only exists in the browser; the only
 * provider lives in `_private`, which is `ssr: 'data-only'` and never renders the
 * component on the server, so there is no SSR HTML to diverge.
 */
function readSidebarCookie(): boolean | undefined {
  if (typeof document === 'undefined') return undefined
  const match = new RegExp(
    `(?:^|;\\s*)${SIDEBAR_COOKIE_NAME}=(true|false)`,
  ).exec(document.cookie)
  if (!match) return undefined
  return match[1] === 'true'
}

type SidebarContextProps = {
  // casa: readonly context props
  readonly state: 'expanded' | 'collapsed'
  readonly open: boolean
  readonly setOpen: (open: boolean) => void
  readonly openMobile: boolean
  readonly setOpenMobile: (open: boolean) => void
  readonly isMobile: boolean
  readonly toggleSidebar: () => void
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar(): SidebarContextProps {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.')
  }

  return context
}

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  // casa: `collapsed`: focus mode and tablet width close it without touching the saved preference
  collapsed = false,
  className,
  style,
  children,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  {
    readonly defaultOpen?: boolean
    readonly open?: boolean
    readonly onOpenChange?: (open: boolean) => void
    /**
     * Collapses without touching the preference: it is the focus mode of the detail,
     * form and table view routes, and the tablet width. While it holds, the toggle
     * opens and closes only for this visit (no cookie); when it stops holding, the
     * stored preference comes back.
     */
    readonly collapsed?: boolean
  }
>): React.JSX.Element {
  const isMobile = useIsMobile()
  const [openMobile, setOpenMobile] = React.useState(false)

  // The user preference: what the manual toggle writes to the cookie. The cookie
  // written in `setOpen` was written and never read: the collapsed sidebar
  // came back open on F5.
  // casa: preference from the cookie, and a `peek` while `collapsed` holds
  const [preference, setPreference] = React.useState(
    () => readSidebarCookie() ?? defaultOpen,
  )

  // Opened by hand while `collapsed` holds. Resets when the request changes (leaving
  // the focus route, or crossing the tablet width): the adjustment is in render, not
  // in an effect, so as not to paint a frame with the stale value.
  const [peek, setPeek] = React.useState(false)
  const [lastCollapsed, setLastCollapsed] = React.useState(collapsed)
  if (lastCollapsed !== collapsed) {
    setLastCollapsed(collapsed)
    setPeek(false)
  }

  let open = openProp ?? preference
  if (collapsed) open = peek

  const setOpen = (value: boolean | ((value: boolean) => boolean)): void => {
    // casa: no ternary (typescript.md §13)
    let openState: boolean
    if (typeof value === 'function') openState = value(open)
    else openState = value

    // Effective state, not preference: the cookie stays as it was.
    if (collapsed) {
      setPeek(openState)
      return
    }

    if (setOpenProp) {
      setOpenProp(openState)
    } else {
      setPreference(openState)
    }

    document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
  }

  const toggleSidebar = (): void => {
    // casa: no ternary (typescript.md §13)
    if (isMobile) return setOpenMobile((current) => !current)
    return setOpen((current) => !current)
  }

  // The shortcut reads the current render's `toggleSidebar` through an effect event:
  // the listener is added once (react.dev/reference/react/useEffectEvent).
  // casa: shortcut through an effect event: the listener is added once
  const onShortcut = React.useEffectEvent((event: KeyboardEvent): void => {
    if (isSidebarShortcut(event)) {
      event.preventDefault()
      toggleSidebar()
    }
  })

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => onShortcut(event)
    window.addEventListener('keydown', handleKeyDown)
    return (): void => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // We add a state so that we can do data-state="expanded" or "collapsed".
  // This makes it easier to style the sidebar with Tailwind classes.
  // casa: no ternary (typescript.md §13)
  let state: 'expanded' | 'collapsed' = 'collapsed'
  if (open) state = 'expanded'

  // casa: no `useMemo` (the React Compiler memoizes)
  const contextValue: SidebarContextProps = {
    state,
    open,
    setOpen,
    isMobile,
    openMobile,
    setOpenMobile,
    toggleSidebar,
  }

  // casa: typed CSS variables instead of `as React.CSSProperties` (typescript.md: no `as`)
  const wrapperStyle: CSSVariables = {
    '--sidebar-width': SIDEBAR_WIDTH,
    '--sidebar-width-icon': SIDEBAR_WIDTH_ICON,
    ...style,
  }

  return (
    <SidebarContext.Provider value={contextValue}>
      <div
        data-slot="sidebar-wrapper"
        style={wrapperStyle}
        className={cn(
          'group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({
  side = 'left',
  variant = 'sidebar',
  collapsible = 'offcanvas',
  className,
  children,
  dir,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  {
    readonly side?: 'left' | 'right'
    readonly variant?: 'sidebar' | 'floating' | 'inset'
    readonly collapsible?: 'offcanvas' | 'icon' | 'none'
  }
>): React.JSX.Element {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar()

  if (collapsible === 'none') {
    return (
      <div
        data-slot="sidebar"
        className={cn(
          'flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    )
  }

  if (isMobile) {
    return (
      <Sheet
        open={openMobile}
        onOpenChange={setOpenMobile}
        {...props}
      >
        <SheetContent
          dir={dir}
          data-sidebar="sidebar"
          data-slot="sidebar"
          data-mobile="true"
          // With the same `data-[side=*]:` prefix as the Sheet: its `w-3/4`
          // beat the unprefixed `w-(--sidebar-width)`, and the 18rem became 3/4
          // of the screen.
          // casa: width with the Sheet's `data-[side=*]:` prefix, so the 18rem wins over its `w-3/4`
          className="data-[side=left]:w-(--sidebar-width) data-[side=right]:w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden"
          style={MOBILE_SIDEBAR_STYLE}
          side={side}
        >
          <SheetHeader className="sr-only">
            {/* casa: translated labels (`m.*()`) */}
            <SheetTitle>{m.kit_sidebar_sidebar()}</SheetTitle>
            <SheetDescription>
              {m.kit_sidebar_main_system_navigation()}
            </SheetDescription>
          </SheetHeader>
          <div className="flex h-full w-full flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    )
  }

  // casa: no ternary (typescript.md §13)
  let collapsibleState = ''
  if (state === 'collapsed') collapsibleState = collapsible
  // casa: `isFloating` read once for the class objects below
  const isFloating = variant === 'floating' || variant === 'inset'

  return (
    <div
      className="group peer hidden text-sidebar-foreground md:block"
      data-state={state}
      data-collapsible={collapsibleState}
      data-variant={variant}
      data-side={side}
      data-slot="sidebar"
    >
      {/* This is what handles the sidebar gap on desktop */}
      <div
        data-slot="sidebar-gap"
        className={cn(
          'relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear',
          'group-data-[collapsible=offcanvas]:w-0',
          'group-data-[side=right]:rotate-180',
          // casa: no ternary (typescript.md §13)
          {
            'group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]':
              isFloating,
            'group-data-[collapsible=icon]:w-(--sidebar-width-icon)':
              !isFloating,
          },
        )}
      />
      <div
        data-slot="sidebar-container"
        data-side={side}
        className={cn(
          'fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear data-[side=left]:left-0 data-[side=left]:group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)] data-[side=right]:right-0 data-[side=right]:group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)] md:flex',
          // Adjust the padding for floating and inset variants.
          {
            'p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]':
              isFloating,
            'group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l':
              !isFloating,
          },
          className,
        )}
        {...props}
      >
        <div
          data-sidebar="sidebar"
          data-slot="sidebar-inner"
          className="flex size-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:shadow-sm group-data-[variant=floating]:ring-1 group-data-[variant=floating]:ring-sidebar-border"
        >
          {children}
        </div>
      </div>
    </div>
  )
}

function SidebarTrigger({
  className,
  onClick,
  // casa: shortcut hint modifier comes from the caller; ui/ reads no app hook
  shortcutModifier = 'Ctrl',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<typeof Button>,
  { readonly shortcutModifier?: string }
>): React.JSX.Element {
  const { toggleSidebar } = useSidebar()

  return (
    // casa: tooltip with the shortcut (`Kbd`) and `aria-keyshortcuts` on the trigger
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            data-sidebar="trigger"
            data-slot="sidebar-trigger"
            variant="ghost"
            size="icon-sm"
            className={cn(className)}
            aria-keyshortcuts="Control+B Meta+B"
            onClick={(event) => {
              onClick?.(event)
              toggleSidebar()
            }}
            {...props}
          />
        }
      >
        <SidebarIcon />
        {/* casa: translated label (`m.*()`) */}
        <span className="sr-only">{m.kit_sidebar_toggle_sidebar()}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {m.kit_sidebar_toggle_sidebar()}
        <KbdGroup>
          <Kbd>{shortcutModifier}</Kbd>
          <Kbd>B</Kbd>
        </KbdGroup>
      </TooltipContent>
    </Tooltip>
  )
}

function SidebarRail({
  className,
  ...props
}: React.ComponentProps<'button'>): React.JSX.Element {
  const { toggleSidebar } = useSidebar()

  return (
    <button
      data-sidebar="rail"
      data-slot="sidebar-rail"
      // casa: translated labels (`m.*()`)
      aria-label={m.kit_sidebar_toggle_sidebar()}
      tabIndex={-1}
      onClick={toggleSidebar}
      title={m.kit_sidebar_toggle_sidebar()}
      className={cn(
        // casa: `transition` instead of the registry `transition-all`
        'absolute inset-y-0 z-20 hidden w-4 transition ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:start-1/2 after:w-[2px] hover:after:bg-sidebar-border sm:flex ltr:-translate-x-1/2 rtl:-translate-x-1/2',
        'in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize',
        '[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize',
        'group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full hover:group-data-[collapsible=offcanvas]:bg-sidebar',
        '[[data-side=left][data-collapsible=offcanvas]_&]:-right-2',
        '[[data-side=right][data-collapsible=offcanvas]_&]:-left-2',
        className,
      )}
      {...props}
    />
  )
}

function SidebarInset({
  className,
  ...props
}: React.ComponentProps<'main'>): React.JSX.Element {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        'relative flex w-full flex-1 flex-col bg-background md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow-sm md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2',
        className,
      )}
      {...props}
    />
  )
}

function SidebarInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>): React.JSX.Element {
  return (
    <Input
      data-slot="sidebar-input"
      data-sidebar="input"
      className={cn('h-8 w-full bg-background shadow-none', className)}
      {...props}
    />
  )
}

function SidebarHeader({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-header"
      data-sidebar="header"
      className={cn('flex flex-col gap-2 p-2', className)}
      {...props}
    />
  )
}

function SidebarFooter({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-footer"
      data-sidebar="footer"
      className={cn('flex flex-col gap-2 p-2', className)}
      {...props}
    />
  )
}

function SidebarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>): React.JSX.Element {
  return (
    <Separator
      data-slot="sidebar-separator"
      data-sidebar="separator"
      className={cn('mx-2 w-auto bg-sidebar-border', className)}
      {...props}
    />
  )
}

function SidebarContent({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-content"
      data-sidebar="content"
      className={cn(
        'no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto group-data-[collapsible=icon]:overflow-hidden',
        className,
      )}
      {...props}
    />
  )
}

function SidebarGroup({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-group"
      data-sidebar="group"
      className={cn('relative flex w-full min-w-0 flex-col p-2', className)}
      {...props}
    />
  )
}

function SidebarGroupLabel({
  className,
  render,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  useRender.ComponentProps<'div'>,
  React.ComponentProps<'div'>
>): React.ReactElement {
  return useRender({
    defaultTagName: 'div',
    props: mergeProps<'div'>(
      {
        className: cn(
          'flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0',
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: 'sidebar-group-label',
      sidebar: 'group-label',
    },
  })
}

function SidebarGroupAction({
  className,
  render,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  useRender.ComponentProps<'button'>,
  React.ComponentProps<'button'>
>): React.ReactElement {
  return useRender({
    defaultTagName: 'button',
    props: mergeProps<'button'>(
      {
        className: cn(
          'absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0',
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: 'sidebar-group-action',
      sidebar: 'group-action',
    },
  })
}

function SidebarGroupContent({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-group-content"
      data-sidebar="group-content"
      className={cn('w-full text-sm', className)}
      {...props}
    />
  )
}

function SidebarMenu({
  className,
  ...props
}: React.ComponentProps<'ul'>): React.JSX.Element {
  return (
    <ul
      data-slot="sidebar-menu"
      data-sidebar="menu"
      className={cn('flex w-full min-w-0 flex-col gap-0', className)}
      {...props}
    />
  )
}

function SidebarMenuItem({
  className,
  ...props
}: React.ComponentProps<'li'>): React.JSX.Element {
  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className={cn('group/menu-item relative', className)}
      {...props}
    />
  )
}

const sidebarMenuButtonVariants = cva(
  'peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-sidebar-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate',
  {
    variants: {
      variant: {
        default: 'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        outline:
          'bg-background shadow-[0_0_0_1px_var(--sidebar-border)] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_var(--sidebar-accent)]',
      },
      size: {
        default: 'h-8 text-sm',
        sm: 'h-7 text-xs',
        lg: 'h-12 text-sm group-data-[collapsible=icon]:p-0!',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function SidebarMenuButton({
  render,
  isActive = false,
  variant = 'default',
  size = 'default',
  tooltip,
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Merge<
    Merge<useRender.ComponentProps<'button'>, React.ComponentProps<'button'>>,
    {
      readonly isActive?: boolean
      readonly tooltip?: string | React.ComponentProps<typeof TooltipContent>
    }
  >,
  VariantProps<typeof sidebarMenuButtonVariants>
>): React.JSX.Element {
  const { isMobile, state } = useSidebar()
  // casa: no ternary (typescript.md §13)
  let triggerRender = render
  if (tooltip) triggerRender = <TooltipTrigger render={render} />
  const comp = useRender({
    defaultTagName: 'button',
    props: mergeProps<'button'>(
      {
        className: cn(sidebarMenuButtonVariants({ variant, size }), className),
      },
      props,
    ),
    render: triggerRender,
    state: {
      slot: 'sidebar-menu-button',
      sidebar: 'menu-button',
      size,
      active: isActive,
    },
  })

  // casa: no tooltip, the plain button; a string tooltip becomes its children
  if (!tooltip) {
    return comp
  }

  if (typeof tooltip === 'string') {
    tooltip = {
      children: tooltip,
    }
  }

  return (
    <Tooltip>
      {comp}
      <TooltipContent
        side="right"
        align="center"
        hidden={state !== 'collapsed' || isMobile}
        {...tooltip}
      />
    </Tooltip>
  )
}

function SidebarMenuAction({
  className,
  render,
  showOnHover = false,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Merge<useRender.ComponentProps<'button'>, React.ComponentProps<'button'>>,
  { readonly showOnHover?: boolean }
>): React.ReactElement {
  return useRender({
    defaultTagName: 'button',
    props: mergeProps<'button'>(
      {
        className: cn(
          'absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0',
          showOnHover &&
            'group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 peer-data-active/menu-button:text-sidebar-accent-foreground aria-expanded:opacity-100 md:opacity-0',
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: 'sidebar-menu-action',
      sidebar: 'menu-action',
    },
  })
}

function SidebarMenuBadge({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn(
        'pointer-events-none absolute right-1 flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium text-sidebar-foreground tabular-nums select-none group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 peer-data-active/menu-button:text-sidebar-accent-foreground',
        className,
      )}
      {...props}
    />
  )
}

function SidebarMenuSkeleton({
  className,
  showIcon = false,
  // casa: fixed `width` instead of `Math.random()` (the random width broke hydration)
  // Upstream picked the width with `Math.random()` in a `useState`
  // initializer, which runs on the server **and** the client with different
  // results; a hydration mismatch is guaranteed. Whoever wants to vary the
  // width across rows passes `width`, which is deterministic.
  width = '70%',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  { readonly showIcon?: boolean; readonly width?: string }
>): React.JSX.Element {
  // casa: typed CSS variables instead of `as React.CSSProperties` (typescript.md: no `as`)
  const textStyle: CSSVariables = { '--skeleton-width': width }
  return (
    <div
      data-slot="sidebar-menu-skeleton"
      data-sidebar="menu-skeleton"
      className={cn('flex h-8 items-center gap-2 rounded-md px-2', className)}
      {...props}
    >
      {showIcon && (
        <Skeleton
          className="size-4 rounded-md"
          data-sidebar="menu-skeleton-icon"
        />
      )}
      <Skeleton
        className="h-4 max-w-(--skeleton-width) flex-1"
        data-sidebar="menu-skeleton-text"
        style={textStyle}
      />
    </div>
  )
}

function SidebarMenuSub({
  className,
  ...props
}: React.ComponentProps<'ul'>): React.JSX.Element {
  return (
    <ul
      data-slot="sidebar-menu-sub"
      data-sidebar="menu-sub"
      className={cn(
        'mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  )
}

function SidebarMenuSubItem({
  className,
  ...props
}: React.ComponentProps<'li'>): React.JSX.Element {
  return (
    <li
      data-slot="sidebar-menu-sub-item"
      data-sidebar="menu-sub-item"
      className={cn('group/menu-sub-item relative', className)}
      {...props}
    />
  )
}

function SidebarMenuSubButton({
  render,
  size = 'md',
  isActive = false,
  // casa: SidebarMenuSubButton takes a `tooltip` for a truncated title
  tooltip,
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Merge<useRender.ComponentProps<'a'>, React.ComponentProps<'a'>>,
  {
    readonly size?: 'sm' | 'md'
    readonly isActive?: boolean
    readonly tooltip?: string | React.ComponentProps<typeof TooltipContent>
  }
>): React.JSX.Element {
  // The subitem only shows with the sidebar expanded, so the tooltip (full
  // label of a truncated title) does not hide like the SidebarMenuButton one.
  let triggerRender = render
  if (tooltip) {
    triggerRender = (
      <TooltipTrigger
        delay={250}
        // eslint-disable-next-line jsx-a11y/anchor-has-content, jsx-a11y/anchor-is-valid -- the slot element: href and text arrive through the merged props
        render={render ?? <a />}
      />
    )
  }
  const comp = useRender({
    defaultTagName: 'a',
    props: mergeProps<'a'>(
      {
        className: cn(
          'flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground ring-sidebar-ring outline-hidden group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[size=md]:text-sm data-[size=sm]:text-xs data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground',
          className,
        ),
      },
      props,
    ),
    render: triggerRender,
    state: {
      slot: 'sidebar-menu-sub-button',
      sidebar: 'menu-sub-button',
      size,
      active: isActive,
    },
  })

  // casa: no tooltip, the plain link; a string tooltip becomes its children
  if (!tooltip) {
    return comp
  }

  if (typeof tooltip === 'string') {
    tooltip = {
      children: tooltip,
    }
  }

  return (
    <Tooltip>
      {comp}
      <TooltipContent
        side="right"
        align="center"
        {...tooltip}
      />
    </Tooltip>
  )
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
}
