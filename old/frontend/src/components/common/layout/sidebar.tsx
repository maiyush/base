import { CaretRightIcon, SignOutIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useRouter } from '@tanstack/react-router'
import React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogMedia,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { Picture } from '#/components/common/picture'
import { Badge } from '#/components/ui/badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Sidebar as Root,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '#/components/ui/sidebar'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { useSession, useSessionQuery } from '#/hooks/use-session'
import { useAuthenticationSignOutMutation } from '#/integrations/tanstack-query/mutations/user'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { cn } from '#/lib/cn'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { resolveInitialMenuRoute } from '#/lib/menu/initial-menu-route'
import type { MenuItem, MenuRoute } from '#/lib/menu/menu-route'
import { reopenSockets } from '#/lib/socket-registry'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'

import { LOGOUT_COPY, leaveSession, logoutDescription } from './logout-copy'
import { WorkspaceSwitcher } from './workspace-switcher'

type SidebarProps = {
  readonly menu: MenuRoute
}

const MAX_DEPTH = 4
const INDENT_PX = 16

/** The item indent by its level in the menu tree. */
function indent(depth: number): React.CSSProperties {
  return { paddingLeft: `${depth * INDENT_PX + 8}px` }
}

/**
 * The destination of an external menu item.
 *
 * The `url` was typed by whoever administers the menu and is stored in the database:
 * items created before the validator guard may still carry
 * `javascript:`, and the menu is rendered for everyone who sees the item.
 * Returning `undefined` removes the `href`, and an `<a>` without `href` stops being a link
 * -- the right degradation here, because the alternative is navigating to a scheme
 * that executes.
 */
function externalHref(url: string): string | undefined {
  if (isSafeHref(url)) return url
  return undefined
}

/** The item `data-testid`: the title in kebab-case. */
function menuTestId(title: string): string {
  return `sidebar-menu-${title.toLowerCase().replace(/\s+/g, '-')}`
}

/** The item path, without the trailing slash (it is what `pathname` compares). */
function menuPath(url: MenuItem['url'], fallback: string): string {
  return String(url?.toString() ?? fallback).replace(/\/$/, '')
}

/**
 * The item link: an `<a>` in a new tab for an external one, the router `Link` for an
 * internal one. An element, not a component: it goes in the menu button `render`, which
 * merges its props into the `<a>`.
 */
function menuLink({
  item,
  to,
  external,
  onNavigate,
  iconClassName,
  trailing,
}: {
  readonly item: MenuItem
  readonly to: string
  readonly external: boolean
  readonly onNavigate: () => void
  readonly iconClassName?: string
  readonly trailing?: React.ReactNode
}): React.ReactElement {
  const content = (
    <>
      <SidebarItemIcon
        item={item}
        className={iconClassName}
      />
      <span className="flex-1 truncate">{item.title}</span>
      {trailing}
    </>
  )

  if (external) {
    return (
      <a
        href={externalHref(to)}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={menuTestId(item.title)}
        onClick={onNavigate}
      >
        {content}
      </a>
    )
  }

  return (
    <Link
      to={to}
      data-testid={menuTestId(item.title)}
      onClick={onNavigate}
    >
      {content}
    </Link>
  )
}

/** Exported for its test only. */
export function SidebarItemIcon({
  item,
  className,
}: {
  readonly item: MenuItem
  readonly className?: string
}): React.JSX.Element {
  const wrapper = cn(
    'inline-flex size-4 shrink-0 items-center justify-center',
    className,
  )

  // The same guard as `externalHref`, for the same reason: `iconUrl` is typed
  // by whoever runs the menu, saved by the same form, and rendered for
  // everyone who sees the item. `javascript:` does not run in an `<img>`, but
  // `//host` and an unknown scheme still send every viewer's browser to a host
  // the menu admin picked.
  if (item.iconUrl && isSafeHref(item.iconUrl)) {
    return (
      <span
        aria-hidden="true"
        className={wrapper}
      >
        <Picture
          src={item.iconUrl}
          width={16}
          height={16}
          position="top"
          alt=""
          className="size-full object-contain"
        />
      </span>
    )
  }

  if (item.icon) {
    const Icon = item.icon
    return (
      <span
        aria-hidden="true"
        className={wrapper}
      >
        <Icon className="text-primary size-4" />
      </span>
    )
  }

  // Without an icon, the collapsed rail would show an empty square: the title initial
  // takes the place only there.
  return (
    <span
      aria-hidden="true"
      className={wrapper}
    >
      <span className="hidden text-xs font-semibold uppercase group-data-[collapsible=icon]:inline">
        {item.title.charAt(0)}
      </span>
    </span>
  )
}

function SidebarMenuItemRecursive({
  item,
  depth,
  location,
  setOpenMobile,
}: {
  readonly item: MenuItem
  readonly depth: number
  readonly location: { readonly pathname: string }
  readonly setOpenMobile: (open: boolean) => void
}): React.JSX.Element {
  const { state: sidebarState, setOpen: setSidebarOpen } = useSidebar()

  // An item with children: becomes a collapsible group.
  if (item.items && item.items.length > 0) {
    const testId = menuTestId(item.title)
    const hasUrl = Boolean(item.url)

    // A parent with url: the label navigates (Link/a) and the chevron, as a separate action,
    // only toggles the collapsible. A parent without url: the whole row toggles.
    let header: React.ReactNode

    if (hasUrl) {
      const headerLink = menuLink({
        item,
        to: menuPath(item.url, '/'),
        external: item.type === MENU_ITEM_TYPE.EXTERNAL,
        onNavigate: () => setOpenMobile(false),
      })

      header = (
        <>
          <SidebarMenuButton
            render={headerLink}
            tooltip={{ children: item.title, hidden: false }}
            style={indent(depth)}
          />
          <CollapsibleTrigger
            render={
              <SidebarMenuAction
                aria-label={m.layout_sidebar_toggle({ title: item.title })}
              />
            }
          >
            <CaretRightIcon className="transition-transform duration-200 group-data-[panel-open]/collapsible:rotate-90" />
          </CollapsibleTrigger>
        </>
      )
    }

    if (!hasUrl) {
      header = (
        <CollapsibleTrigger
          // On the icon rail the children stay hidden: opening the group without
          // opening the sidebar would show nothing.
          onClick={() => {
            if (sidebarState === 'collapsed') setSidebarOpen(true)
          }}
          render={
            <SidebarMenuButton
              data-testid={testId}
              tooltip={{ children: item.title, hidden: false }}
              style={indent(depth)}
            />
          }
        >
          <SidebarItemIcon item={item} />
          <span className="flex-1 truncate">{item.title}</span>
          <CaretRightIcon className="ml-auto transition-transform group-data-[collapsible=icon]:hidden duration-200 group-data-[panel-open]/collapsible:rotate-90" />
        </CollapsibleTrigger>
      )
    }

    return (
      <Collapsible
        key={item.title}
        render={<SidebarMenuItem />}
        className="group/collapsible"
      >
        {header}
        <CollapsibleContent>
          <SidebarMenuSub className="mx-0 border-l-0 px-0 py-0 translate-x-0">
            {item.items.map((subItem) => {
              // A child that also has children recurses, up to the levels limit.
              if (
                subItem.items &&
                subItem.items.length > 0 &&
                // The child comes in with `depth + 1` (the root is 0): it is what has to
                // fit the limit, otherwise the 4th level still became a parent of the 5th.
                depth + 1 < MAX_DEPTH
              ) {
                // No `SidebarMenuSubItem` around it: the recursive one already is an `<li>`
                // (`SidebarMenuItem`), and `<li>` inside `<li>` breaks
                // hydration.
                return (
                  <SidebarMenuItemRecursive
                    key={subItem.title}
                    item={subItem}
                    depth={depth + 1}
                    location={location}
                    setOpenMobile={setOpenMobile}
                  />
                )
              }

              const isExternal = subItem.type === MENU_ITEM_TYPE.EXTERNAL
              const subUrl = menuPath(subItem.url, '#')
              const subItemLink = menuLink({
                item: subItem,
                to: subUrl,
                external: isExternal,
                onNavigate: () => setOpenMobile(false),
              })

              return (
                <SidebarMenuSubItem key={subItem.title}>
                  <SidebarMenuSubButton
                    render={subItemLink}
                    size="md"
                    isActive={!isExternal && location.pathname === subUrl}
                    className="h-8 translate-x-0 text-sm"
                    style={indent(depth + 1)}
                    tooltip={{
                      children: subItem.title,
                      sideOffset: 8,
                      className: 'max-w-80',
                    }}
                  />
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>
    )
  }

  // SEPARATOR without children: render as a static label (no link, no collapsible)
  if (
    item.type === MENU_ITEM_TYPE.SEPARATOR &&
    (!item.items || item.items.length === 0)
  ) {
    return (
      // A label, not a control: a SidebarMenuButton here entered the tab order
      // doing nothing.
      <SidebarMenuItem>
        <SidebarGroupLabel
          data-testid={menuTestId(item.title)}
          style={indent(depth)}
        >
          <SidebarItemIcon item={item} />
          <span className="flex-1 truncate">{item.title}</span>
        </SidebarGroupLabel>
      </SidebarMenuItem>
    )
  }

  // Item folha: so o link.
  const to = menuPath(item.url, '/')
  const isExternal = item.type === MENU_ITEM_TYPE.EXTERNAL

  let badge: React.ReactNode
  if (!isExternal && item.badge) {
    badge = <Badge className="ml-auto rounded-full px-1">{item.badge}</Badge>
  }

  const itemLink = menuLink({
    item,
    to,
    external: isExternal,
    onNavigate: () => setOpenMobile(false),
    iconClassName: 'group-data-[active=true]:text-primary-foreground',
    trailing: badge,
  })

  return (
    <SidebarMenuItem key={item.title}>
      <SidebarMenuButton
        render={itemLink}
        className="group data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
        isActive={!isExternal && location.pathname === to}
        tooltip={{ children: item.title, hidden: false }}
        style={indent(depth)}
      />
    </SidebarMenuItem>
  )
}

function LogoLink({
  external,
  externalHref: href,
  path,
  onNavigate,
  children,
}: {
  readonly external: boolean
  readonly externalHref: string | undefined
  readonly path: string
  readonly onNavigate: () => void
  readonly children: React.ReactNode
}): React.JSX.Element {
  const className = 'cursor-pointer border-0 bg-transparent p-0'
  if (external) {
    return (
      <a
        href={href}
        aria-label={m.layout_sidebar_go_home_page()}
        data-testid="sidebar-logo-link"
        className={className}
        onClick={onNavigate}
      >
        {children}
      </a>
    )
  }
  return (
    <Link
      to={path}
      aria-label={m.layout_sidebar_go_home_page()}
      data-testid="sidebar-logo-link"
      className={className}
      onClick={onNavigate}
    >
      {children}
    </Link>
  )
}

export function Sidebar({ menu }: SidebarProps): React.JSX.Element {
  const { setOpenMobile } = useSidebar()
  const location = useLocation()

  const router = useRouter()

  const setting = useQuery(settingQueryOptions())

  const accountCount = useSession().accounts.length

  const menus = useSessionQuery(menusAllQueryOptions())

  // The logo is a real link (Ctrl+click, copy address): internal through the
  // router, external only with a safe scheme, in the same tab.
  const initialRoute = resolveInitialMenuRoute(menus.data ?? [])
  let initialExternalHref: string | undefined
  let initialPath = '/tables'
  if (initialRoute?.type === 'external') {
    initialExternalHref = externalHref(initialRoute.href)
  }
  if (initialRoute?.type === 'internal') initialPath = initialRoute.path

  const signOut = useAuthenticationSignOutMutation({
    onSuccess(data, _variables, _onMutateResult, { client }) {
      // Another account was left (signed out only of the current one): the session goes on, and the
      // navigation is client-side, without a reload that reopens the sockets.
      if (data.activeAccountId) reopenSockets()
      leaveSession(client, () => {
        void router.navigate({ to: '/', replace: true })
      })
    },
    onError(error) {
      handleApiError(error, { context: m.feedback_sidebar_error_signing_out() })
    },
  })

  return (
    <Root
      data-slot="sidebar"
      data-testid="app-sidebar"
      // Collapsed it becomes an icon rail, and does not vanish: it is the focus state of the
      // detail and form screens and the default below `lg` (tablet).
      collapsible="icon"
    >
      <SidebarHeader className="inline-flex items-center justify-center py-6 group-data-[collapsible=icon]:px-0">
        {setting.status === 'pending' && <Skeleton className="h-8 w-32" />}
        {setting.status === 'success' && (
          <LogoLink
            external={initialRoute?.type === 'external'}
            externalHref={initialExternalHref}
            path={initialPath}
            onNavigate={() => setOpenMobile(false)}
          >
            {/*
              `src=""` makes the browser resolve the page own URL and
              download it again — React warns about it. Without a logo, the
              `<img>` is not rendered.
            */}
            {setting.data.LOGO_LARGE_URL && (
              <Picture
                src={setting.data.LOGO_LARGE_URL}
                alt={m.layout_sidebar_logo()}
                width={128}
                height={32}
                position="top"
                className="w-32 dark:hidden group-data-[collapsible=icon]:hidden"
              />
            )}
            {(setting.data.LOGO_LARGE_DARK_URL ??
              setting.data.LOGO_LARGE_URL) && (
              <Picture
                src={
                  setting.data.LOGO_LARGE_DARK_URL ??
                  setting.data.LOGO_LARGE_URL ??
                  undefined
                }
                alt={m.layout_sidebar_logo()}
                width={128}
                height={32}
                position="top"
                className="hidden w-32 dark:block group-data-[collapsible=icon]:hidden!"
              />
            )}
            {/* On the icon rail (3rem) the large logo does not fit: the small one comes in,
                with the same light/dark rule. */}
            {setting.data.LOGO_SMALL_URL && (
              <Picture
                src={setting.data.LOGO_SMALL_URL}
                alt={m.layout_sidebar_logo()}
                width={32}
                height={32}
                position="top"
                className="hidden size-8 object-contain group-data-[collapsible=icon]:block dark:group-data-[collapsible=icon]:hidden!"
              />
            )}
            {(setting.data.LOGO_SMALL_DARK_URL ??
              setting.data.LOGO_SMALL_URL) && (
              <Picture
                src={
                  setting.data.LOGO_SMALL_DARK_URL ??
                  setting.data.LOGO_SMALL_URL ??
                  undefined
                }
                alt={m.layout_sidebar_logo()}
                width={32}
                height={32}
                position="top"
                className="hidden size-8 object-contain dark:group-data-[collapsible=icon]:block"
              />
            )}
          </LogoLink>
        )}
      </SidebarHeader>
      <div className="px-2 pb-2">
        <WorkspaceSwitcher />
      </div>
      <SidebarContent data-testid="sidebar-nav">
        {menu.map((props) => {
          if (props.isLoading) {
            return (
              <SidebarGroup key="dynamic-loading">
                {props.title && (
                  <SidebarGroupLabel>
                    <Skeleton className="h-4 w-24" />
                  </SidebarGroupLabel>
                )}
                <SidebarMenu>
                  {[1, 2, 3].map((i) => (
                    <SidebarMenuItem key={i}>
                      <SidebarMenuSkeleton showIcon />
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            )
          }

          return (
            <SidebarGroup key={props.title || 'dynamic-menu'}>
              {props.title && (
                <SidebarGroupLabel>{props.title}</SidebarGroupLabel>
              )}
              <SidebarMenu>
                {props.items.map((item) => (
                  <SidebarMenuItemRecursive
                    key={item.title}
                    item={item}
                    depth={0}
                    location={location}
                    setOpenMobile={setOpenMobile}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroup>
          )
        })}
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              {/* "Sair" itself is the trigger (`render`): no bare button opened through
                  `ref.click()`, and focus returns to it on close. */}
              <ConfirmDialog
                render={
                  <SidebarMenuButton
                    data-testid="sidebar-logout-btn"
                    tooltip={m.layout_sidebar_sign_out()}
                    className="rounded-none cursor-pointer"
                  >
                    {signOut.status !== 'pending' && (
                      <SignOutIcon className="text-primary" />
                    )}
                    {signOut.status === 'pending' && <Spinner />}
                    <span>{m.layout_sidebar_sign_out()}</span>
                  </SidebarMenuButton>
                }
                // Signing out erases nothing: red keeps meaning what it means for removing.
                destructive={false}
                isPending={signOut.status === 'pending'}
                onConfirm={(close) => {
                  signOut.mutate(undefined, { onSuccess: close })
                }}
                testId="sidebar-logout-confirm-dialog"
              >
                <ConfirmDialogHeader>
                  <ConfirmDialogMedia>
                    <SignOutIcon />
                  </ConfirmDialogMedia>
                  <ConfirmDialogTitle>
                    {LOGOUT_COPY.current.title}
                  </ConfirmDialogTitle>
                  <ConfirmDialogDescription>
                    {logoutDescription('current', accountCount)}
                  </ConfirmDialogDescription>
                </ConfirmDialogHeader>
                <ConfirmDialogFooter>
                  <ConfirmDialogCancel data-testid="sidebar-logout-cancel" />
                  <ConfirmDialogConfirm data-testid="sidebar-logout-confirm">
                    {LOGOUT_COPY.current.confirmLabel}
                  </ConfirmDialogConfirm>
                </ConfirmDialogFooter>
              </ConfirmDialog>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Root>
  )
}
