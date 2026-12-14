import {
  CheckIcon,
  SignOutIcon,
  UserIcon,
  UserPlusIcon,
} from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'
import React, { useState } from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogMedia,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import {
  useAuthenticationSignOutMutation,
  useAuthenticationSwitchAccountMutation,
} from '#/integrations/tanstack-query/mutations/user'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { handleApiError } from '#/lib/handle-api-error'
import { resolveInitialMenuRoute } from '#/lib/menu/initial-menu-route'
import { DEFAULT_ROUTE } from '#/lib/menu/menu-access-permissions'
import { setPendingToast } from '#/lib/pending-toast'
import { refInitials } from '#/lib/populated-ref'
import {
  electDefaultWorkspace,
  writeWorkspaceCookie,
} from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'

import type { LogoutMode } from './logout-copy'
import { LOGOUT_COPY, leaveSession, logoutDescription } from './logout-copy'

const LOGOUT_PAYLOAD = {
  current: {},
  all: { all: true },
} satisfies Record<LogoutMode, { all?: boolean }>

export function Profile(): React.JSX.Element {
  const user = useQuery(profileQueryOptions())
  const accounts = useSession().accounts
  const activeAccountId = useSession().activeAccountId
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(
    null,
  )
  // Logout target (the mode), opened through the handle once per request.
  const logoutRequest = useRequestedTarget<LogoutMode, ConfirmHandle>(
    createConfirmHandle,
  )
  const logoutTarget = logoutRequest.target
  const requestLogout = logoutRequest.request

  const router = useRouter()
  const queryClient = useQueryClient()

  const navigateToInitialRoute = async (): Promise<void> => {
    // The workspace comes **before** the menu: the previous account had its own
    // workspaces, and the menu is scoped by the `X-Workspace` header. Fetching the menu first
    // would bring the old account one, in the old workspace.
    // Through the factory, not through `request()` directly: it is the same key the
    // switcher reads, so the list stays in the cache instead of being thrown away.
    const workspaces = await queryClient.query(workspacesQueryOptions())
    writeWorkspaceCookie(electDefaultWorkspace(workspaces)?.slug ?? null)

    const menus = await queryClient.query(menusAllQueryOptions())
    const initialRoute = resolveInitialMenuRoute(menus)

    if (initialRoute?.type === 'external') {
      // Same guard as `sidebar.tsx`: the destination comes from the `url` of a menu
      // item, and this path navigates **without a click** on account switch.
      if (isSafeHref(initialRoute.href)) {
        window.location.assign(initialRoute.href)
      }
      return
    }

    // Hard reload, not `router.navigate`: the account and the workspace changed, and
    // every loaded cache belongs to the previous ones. `queryClient.clear()` is not
    // enough — it destroys the queries and notifies only the cache listeners, leaving
    // each mounted observer (menu, notifications, group closure) stuck on the data
    // of whoever left. Same decision as the workspace switcher
    // (`hooks/use-workspace-switch.tsx`).
    window.location.assign(initialRoute?.path ?? DEFAULT_ROUTE)
  }

  const switchAccountMutation = useAuthenticationSwitchAccountMutation()

  const switchAccount = async (accountId: string): Promise<void> => {
    if (accountId === activeAccountId) return

    try {
      setSwitchingAccountId(accountId)
      await switchAccountMutation.mutateAsync({ accountId })
      // switch-account already rewrote the cookies (accessToken +
      // activeAccountId) for the new account, and the whole cache belongs to the account that
      // left. What really discards that cache is the document reload, at the
      // end of `navigateToInitialRoute`; the `clear()` here serves another purpose:
      // beating the one-minute `staleTime`, so the election `/workspaces`
      // below goes out fresh instead of returning the previous account list.
      queryClient.clear()

      // The active workspace belongs to the account that left. Clearing here is what makes the
      // `navigateToInitialRoute` `/workspaces` go out in the installation plan
      // instead of carrying the previous account `X-Workspace` — which the new account
      // may not even have permission to access. The new account workspace is elected
      // right after, right there.
      //
      // `/profile` and `/accounts` are not refilled here: the `_private`
      // `beforeLoad` seeds both on the new load, through the same factories.
      writeWorkspaceCookie(null)

      // The `navigateToInitialRoute` hard reload would erase the toast: whoever
      // shows it is the next load (FE-094).
      setPendingToast({
        title: m.feedback_profile_account_switched_successfully(),
        description: m.feedback_profile_active_session_updated(),
      })
      await navigateToInitialRoute()
    } catch (error) {
      handleApiError(error, {
        context: m.feedback_profile_error_switching_account(),
      })
    } finally {
      setSwitchingAccountId(null)
    }
  }

  const signOut = useAuthenticationSignOutMutation({
    async onSuccess(response) {
      if (response.activeAccountId) {
        // The whole cache belongs to the account that just left, and the
        // `queryKeys` carry neither user nor workspace: without clearing here,
        // the promoted account reads profile, rows, settings and password vault of the
        // previous one. Before `query()` on purpose -- clearing afterwards would throw
        // away the just-fetched profile.
        queryClient.clear()

        const nextUser = await queryClient.query(profileQueryOptions())
        const removed = {
          title: m.layout_profile_account_removed(),
          description: m.layout_profile_other_account_active(),
        }
        if (!nextUser) {
          toast.success(removed.title, { description: removed.description })
          return
        }
        // Same case as the account switch: the hard reload erased the toast before
        // it was read (FE-094, AUTH-08).
        setPendingToast(removed)
        await navigateToInitialRoute()
        return
      }

      leaveSession(queryClient, () => {
        void router.navigate({ to: '/', replace: true })
      })
    },
    onError(error) {
      handleApiError(error, { context: m.feedback_profile_error_signing_out() })
    },
  })

  return (
    <React.Fragment>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              data-testid="profile-btn"
              variant="ghost"
              size="icon"
              className="rounded-full p-0"
              // The initials on the button go into the name too: whoever
              // drives by voice says what they see (WCAG 2.5.3, axe
              // `label-content-name-mismatch`).
              aria-label={
                (user.status === 'success' &&
                  m.layout_profile_user_menu_2({
                    initials: refInitials(user.data),
                    name: user.data.name,
                  })) ||
                m.layout_profile_user_menu()
              }
            />
          }
        >
          {/* While the account loads the circle stays empty: a made-up
              letter would not match the generic name of the button. */}
          <Avatar>
            <AvatarFallback className="text-xs font-bold">
              {user.status === 'success' && refInitials(user.data)}
            </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          data-slot="profile"
          data-testid="profile-dropdown"
          className="w-56"
          align="end"
          keepMounted
          aria-label={m.layout_profile_user_menu()}
        >
          {user.status === 'success' && (
            <React.Fragment>
              {/* Without indexed accounts there is nothing to switch: shows only who
                  is signed in, without suggesting an accounts list. With accounts, this
                  header would repeat the active account item. */}
              {accounts.length === 0 && (
                <React.Fragment>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex flex-col font-normal">
                      <span className="text-sm font-medium text-foreground">
                        {user.data.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {user.data.email}
                      </span>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator />
                </React.Fragment>
              )}

              {accounts.length > 0 && (
                <React.Fragment>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                      {m.layout_profile_accounts()}
                    </DropdownMenuLabel>

                    {accounts.map((account) => {
                      const isActive = account._id === activeAccountId

                      return (
                        <DropdownMenuItem
                          key={account._id}
                          data-testid={`account-switch-${account._id}`}
                          onClick={detached(() => switchAccount(account._id))}
                          className="cursor-pointer"
                        >
                          <Avatar size="sm">
                            <AvatarFallback className="text-meta font-bold">
                              {refInitials(account)}
                            </AvatarFallback>
                          </Avatar>
                          {/* The e-mail is the only tie-breaker between namesakes:
                              without it two accounts are indistinguishable. */}
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm">
                              {account.name}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {account.email}
                            </span>
                          </span>
                          {switchingAccountId === account._id && <Spinner />}
                          {isActive && switchingAccountId !== account._id && (
                            <CheckIcon />
                          )}
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuGroup>

                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      render={(props) => (
                        // The link text is the item `children`, which Base
                        // UI hands in the `render` props.
                        <a
                          {...props}
                          href="/?addAccount=1"
                          className={cn(
                            props.className,
                            'flex items-center gap-2',
                          )}
                        >
                          {props.children}
                        </a>
                      )}
                      className="cursor-pointer"
                    >
                      <UserPlusIcon />
                      <span>{m.layout_profile_add_another_account()}</span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator />
                </React.Fragment>
              )}

              <DropdownMenuGroup>
                <DropdownMenuItem
                  render={
                    <Link
                      to="/profile"
                      data-testid="profile-link"
                      className="flex items-center gap-2"
                    />
                  }
                  className="cursor-pointer"
                >
                  <UserIcon />
                  <span>{m.layout_profile_my_profile()}</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>

              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                <DropdownMenuItem
                  data-testid="logout-btn"
                  onClick={() => requestLogout('current')}
                  className="cursor-pointer"
                >
                  {signOut.status !== 'pending' && <SignOutIcon />}
                  {signOut.status === 'pending' && <Spinner />}
                  {/* Naming the account removes the doubt of "desta" when there is more than
                      one session open. */}
                  {accounts.length > 1 && (
                    <span className="truncate">
                      {m.layout_profile_sign_out_account_2({
                        name: user.data.name,
                      })}
                    </span>
                  )}
                  {accounts.length <= 1 && (
                    <span>{m.layout_profile_sign_out_account()}</span>
                  )}
                </DropdownMenuItem>

                {accounts.length > 1 && (
                  <DropdownMenuItem
                    data-testid="logout-all-btn"
                    onClick={() => requestLogout('all')}
                    className="cursor-pointer"
                  >
                    {signOut.status !== 'pending' && <SignOutIcon />}
                    {signOut.status === 'pending' && <Spinner />}
                    <span>{m.layout_profile_sign_out_all_accounts()}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </React.Fragment>
          )}

          {user.status === 'pending' && (
            <div className="flex justify-center px-2 py-1.5">
              <Spinner />
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {logoutTarget && (
        <ConfirmDialog
          key={logoutTarget.nonce}
          handle={logoutRequest.handle}
          // Signing out erases nothing: red keeps meaning what it means for removing.
          destructive={false}
          isPending={signOut.status === 'pending'}
          onConfirm={(close) => {
            signOut.mutate(LOGOUT_PAYLOAD[logoutTarget.item], {
              onSuccess: close,
            })
          }}
          testId="profile-logout-confirm-dialog"
        >
          <ConfirmDialogHeader>
            <ConfirmDialogMedia>
              <SignOutIcon />
            </ConfirmDialogMedia>
            <ConfirmDialogTitle>
              {LOGOUT_COPY[logoutTarget.item].title}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {logoutDescription(logoutTarget.item, accounts.length)}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
          <ConfirmDialogFooter>
            <ConfirmDialogCancel data-testid="profile-logout-cancel" />
            <ConfirmDialogConfirm data-testid="profile-logout-confirm">
              {LOGOUT_COPY[logoutTarget.item].confirmLabel}
            </ConfirmDialogConfirm>
          </ConfirmDialogFooter>
        </ConfirmDialog>
      )}
    </React.Fragment>
  )
}
