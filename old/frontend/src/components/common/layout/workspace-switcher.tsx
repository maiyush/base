import {
  BuildingsIcon,
  CaretUpDownIcon,
  CheckIcon,
  GearIcon,
  StackIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
} from '#/components/ui/sidebar'
import { useSession } from '#/hooks/use-session'
import { useActiveWorkspace } from '#/hooks/use-workspace-slug'
import { useWorkspaceSwitch } from '#/hooks/use-workspace-switch'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { isMaster } from '#/lib/permission'
import { consumeWorkspaceEnteredByLink } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'

/** The instance administration plan: what was left outside the workspaces. */
/**
 * Workspace switch at the top of the sidebar (same place as Baserow and ToolJet).
 *
 * The list is only workspaces. The **Installation** left it: once the installation
 * became the default workspace, the `null` plan no longer keeps domain data; it is the
 * instance administration, and shows as a separate entry, in the dropdown
 * footer, only for the instance MASTER.
 *
 * It disappears when there is no workspace at all; then there is nowhere to switch to, and a
 * single-option dropdown is noise.
 */
export function WorkspaceSwitcher(): React.ReactNode {
  // By the session: after sign-out `queryClient.clear()` recreated both
  // queries on the next render, and `/workspaces` went out without a session (401).
  const { user, isAuthenticated } = useSession()
  const { data: workspaces, isLoading } = useQuery({
    ...workspacesQueryOptions(),
    enabled: isAuthenticated,
  })
  const active = useActiveWorkspace()
  const { switchWorkspace, isSwitching } = useWorkspaceSwitch()

  // Entry through the `/w/<workspace>/...` link: the switch came through a reload, so the
  // notice comes from here, once, with the workspace name.
  React.useEffect(() => {
    if (!workspaces) return
    const slug = consumeWorkspaceEnteredByLink()
    if (!slug) return
    const entered = workspaces.find((item) => item.slug === slug)
    toast.info(
      m.layout_workspace_switcher_entered_environment({
        value: entered?.name ?? slug,
      }),
    )
  }, [workspaces])

  // There is no "keeping up to date": the list **is** the query, and the active one is its
  // intersection with the cookie slug. Losing access to a workspace removes it from the list, and the
  // active one becomes `null` by itself — with no effect at all to sync.

  if (isLoading) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuSkeleton showIcon />
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  if (!workspaces || workspaces.length === 0) return null

  // Only the instance MASTER sees the administration plan. An empty `allGroups`
  // is enough: `isMaster` has a fast path through the `user.group`/`groups` slugs,
  // which are the **installation** groups; instance authority never comes from the
  // membership of a workspace.
  const canAdministerInstance = isMaster(user, [])

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                disabled={isSwitching}
                data-testid="workspace-switcher"
                // On the icon rail (collapsed sidebar) the workspace name is
                // hidden and the button was left with only its icon, unnamed.
                // The name carries both visible lines (WCAG 2.5.3).
                aria-label={m.layout_workspace_switcher_switch_environment({
                  value: [
                    active?.name ?? m.layout_workspace_switcher_instance(),
                    active?.slug ??
                      m.layout_workspace_switcher_accounts_environments(),
                  ].join(' '),
                })}
                className="group-data-[collapsible=icon]:justify-center"
              />
            }
          >
            <StackIcon />
            <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate font-medium">
                {active?.name ?? m.layout_workspace_switcher_instance()}
              </span>
              {/* A space between the lines: without it the text read
                  "Ambiente E2Eambiente-e2e" and did not match the name. */}{' '}
              <span className="text-muted-foreground truncate text-xs">
                {active?.slug ??
                  m.layout_workspace_switcher_accounts_environments()}
              </span>
            </div>
            <CaretUpDownIcon className="ml-auto group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="start"
            className="w-56"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground text-xs">
                {m.layout_workspace_switcher_environments()}
              </DropdownMenuLabel>

              {workspaces.map((workspace) => (
                <DropdownMenuItem
                  key={workspace._id}
                  disabled={isSwitching}
                  onClick={() => {
                    if (workspace._id === active?._id) return
                    switchWorkspace(workspace)
                  }}
                >
                  <span className="truncate">{workspace.name}</span>
                  {workspace.isDefault && (
                    <Badge variant="secondary">
                      {m.layout_workspace_switcher_default()}
                    </Badge>
                  )}
                  {workspace._id === active?._id && (
                    <CheckIcon className="ml-auto" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>

            {canAdministerInstance && (
              <React.Fragment>
                <DropdownMenuSeparator />

                {/* A contextual action per item (edit on hover) would end up as a
                    nested control inside a `menuitem`, which breaks the
                    primitive keyboard navigation. The path is this shortcut:
                    the management screen already has edit, members, export and
                    archive in a single place.

                    `render={<Link/>}` as in the profile menu: navigation becomes a
                    real anchor, and the middle click opens another tab. */}
                <DropdownMenuGroup>
                  <DropdownMenuItem render={<Link to="/workspaces" />}>
                    <GearIcon />
                    <span className="truncate">
                      {m.layout_workspace_switcher_manage_environments()}
                    </span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    disabled={isSwitching}
                    onClick={() => {
                      if (!active) return
                      switchWorkspace(null)
                    }}
                  >
                    <BuildingsIcon />
                    <span className="truncate">
                      {m.layout_workspace_switcher_instance()}
                    </span>
                    {!active && <CheckIcon className="ml-auto" />}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </React.Fragment>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
