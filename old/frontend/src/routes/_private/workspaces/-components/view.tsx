import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CheckIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  PencilIcon,
  StackIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import { DisabledReason } from '#/components/common/disabled-reason'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { DataTableEmpty } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemTitle,
} from '#/components/ui/item'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useActiveWorkspace } from '#/hooks/use-workspace-slug'
import { useWorkspaceSwitch } from '#/hooks/use-workspace-switch'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useWorkspaceDeleteMutation,
  useWorkspaceExportMutation,
  useWorkspacePermanentDeleteMutation,
  useWorkspaceRestoreMutation,
  useWorkspaceSetDefaultMutation,
} from '#/integrations/tanstack-query/mutations/workspace'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { createDialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { electDefaultWorkspace } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import type { AdministratorWorkspaceShowResponse } from '@lowcodejs/shared'

import { WorkspaceCreateDialog } from './create-dialog'
import { WorkspaceImportDialog } from './import-dialog'
import { WorkspaceMembersSheet } from './members-sheet'
import { WorkspaceUpdateDialog } from './update-dialog'
import { workspacesChanged } from './workspace-dialog'

export function WorkspacesView(): React.JSX.Element {
  // Local state, not a search param: the workspaces trash is an administration
  // detour, not a listing shared by link.
  const [showTrashed, setShowTrashed] = React.useState(false)
  const { data: workspaces, isLoading } = useQuery(
    workspacesQueryOptions(showTrashed),
  )
  const active = useActiveWorkspace()
  const { switchWorkspace, isSwitching } = useWorkspaceSwitch()

  const rows = workspaces ?? []

  // The same actions on the table row and on the mobile card.
  const renderActions = (
    workspace: AdministratorWorkspaceShowResponse,
  ): React.JSX.Element => (
    <>
      {showTrashed && <WorkspaceRestoreAction workspace={workspace} />}
      {!showTrashed && (
        <WorkspaceRowActions
          workspace={workspace}
          isActive={workspace._id === active?._id}
          isSwitching={isSwitching}
          onEnter={() => {
            void switchWorkspace(workspace)
          }}
          onLeave={() => {
            // The active one was archived: the cookie would point to a
            // workspace the API no longer finds (404 on every screen).
            switchWorkspace(
              electDefaultWorkspace(
                rows.filter((item) => item._id !== workspace._id),
              ),
            )
          }}
        />
      )}
    </>
  )

  let empty = (
    <DataTableEmpty
      icon={StackIcon}
      title={m.workspaces_view_no_environment_visible()}
      description={m.workspaces_view_ask_administrator_instance_access()}
    />
  )
  if (showTrashed) {
    empty = (
      <DataTableEmpty
        icon={ArchiveIcon}
        title={m.workspaces_view_no_archived_environment_archived_environments()}
      />
    )
  }

  return (
    <PageShell>
      <PageShellHeader>
        {/* Wraps on narrow screens: at 375px the three buttons next to the
            text pushed "Novo ambiente" off the screen. */}
        <div className="flex w-full flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 basis-64">
            <PageHeader>
              <PageHeaderTitle>
                {m.workspaces_view_environments()}
              </PageHeaderTitle>
            </PageHeader>
            <p className="text-muted-foreground text-sm">
              {m.workspaces_view_isolated_environments_installation_each_one()}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setShowTrashed((previous) => !previous)}
            >
              <TrashIcon data-icon="inline-start" />
              {showTrashed && m.workspaces_view_view_active()}
              {!showTrashed && m.workspaces_view_view_archived()}
            </Button>
            {!showTrashed && (
              <WorkspaceImportDialog
                render={
                  <Button
                    variant="outline"
                    data-testid="workspace-import-trigger"
                  />
                }
              >
                {m.common_import()}
              </WorkspaceImportDialog>
            )}
            {!showTrashed && (
              <WorkspaceCreateDialog
                render={<Button data-testid="workspace-create-trigger" />}
              >
                {m.workspaces_view_new_environment()}
              </WorkspaceCreateDialog>
            )}
          </div>
        </div>
      </PageShellHeader>

      <PageShellContent>
        {/* On the phone the four-column table did not fit: below `md`
            each workspace becomes a card with name, identifier, state and the
            same actions. */}
        <ul
          className="flex flex-col gap-3 md:hidden"
          data-testid="workspace-cards"
        >
          {isLoading && (
            <li>
              <Skeleton className="h-24 w-full" />
            </li>
          )}
          {!isLoading && rows.length === 0 && <li>{empty}</li>}
          {rows.map((workspace) => (
            <Item
              key={workspace._id}
              variant="outline"
              className="bg-card"
              render={<li />}
            >
              <ItemContent className="min-w-0">
                <ItemTitle className="flex-wrap">
                  {workspace.name}
                  <WorkspaceBadges
                    workspace={workspace}
                    isActive={workspace._id === active?._id}
                  />
                  {showTrashed && (
                    <Badge variant="outline">
                      {m.workspaces_view_archived()}
                    </Badge>
                  )}
                </ItemTitle>
                <span className="text-muted-foreground font-mono text-xs">
                  {workspace.slug}
                </span>
                {workspace.description && (
                  <ItemDescription>{workspace.description}</ItemDescription>
                )}
              </ItemContent>
              <ItemFooter className="flex-wrap justify-end">
                {renderActions(workspace)}
              </ItemFooter>
            </Item>
          ))}
        </ul>

        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{m.common_name()}</TableHead>
                <TableHead>{m.workspaces_view_identifier()}</TableHead>
                <TableHead>{m.common_description()}</TableHead>
                <TableHead className="w-64" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={4}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              )}

              {!isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="whitespace-normal p-0"
                  >
                    {empty}
                  </TableCell>
                </TableRow>
              )}

              {rows.map((workspace) => (
                <TableRow key={workspace._id}>
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-2">
                      {workspace.name}
                      <WorkspaceBadges
                        workspace={workspace}
                        isActive={workspace._id === active?._id}
                      />
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {workspace.slug}
                  </TableCell>
                  {/* Wraps: on one line a long description pushed the
                      actions column out of the table (`frontend.md` §10.4). */}
                  <TableCell className="text-muted-foreground min-w-64 whitespace-normal">
                    {workspace.description ?? m.common_not_provided()}
                  </TableCell>
                  <TableCell className="text-right">
                    {renderActions(workspace)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </PageShellContent>
    </PageShell>
  )
}

function WorkspaceBadges({
  workspace,
  isActive,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
  readonly isActive: boolean
}): React.JSX.Element {
  return (
    <>
      {workspace.isDefault && (
        <Badge variant="outline">{m.workspaces_view_default()}</Badge>
      )}
      {isActive && (
        <Badge variant="secondary">
          <CheckIcon data-icon="inline-start" />
          {m.workspaces_view_active()}
        </Badge>
      )}
    </>
  )
}

function WorkspaceRestoreAction({
  workspace,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
}): React.JSX.Element {
  const restore = useWorkspaceRestoreMutation(
    workspacesChanged(
      () => m.workspaces_restored({ name: workspace.name }),
      m.workspaces_restore_error(),
    ),
  )

  const permanentDelete = useWorkspacePermanentDeleteMutation(
    workspacesChanged(
      () => m.workspaces_deleted({ name: workspace.name }),
      m.workspaces_delete_error(),
    ),
  )

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={restore.isPending}
        onClick={() => restore.mutate({ _id: workspace._id })}
      >
        {restore.isPending && <Spinner data-icon="inline-start" />}
        {!restore.isPending && (
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
        )}
        {m.common_restore()}
      </Button>
      <PermanentDeleteConfirmDialog
        itemsCount={1}
        isPending={permanentDelete.isPending}
        onConfirm={(close) => {
          permanentDelete.mutate({ _id: workspace._id }, { onSuccess: close })
        }}
        testId="workspace-permanent-delete-dialog"
        render={
          <Button
            variant="destructive"
            size="sm"
          >
            {m.workspaces_view_delete_permanently()}
          </Button>
        }
      >
        <PermanentDeleteHeader>
          <PermanentDeleteTitle>
            {m.workspaces_view_delete_permanently_2({ name: workspace.name })}
          </PermanentDeleteTitle>
          <PermanentDeleteDescription>
            {m.workspaces_view_erases_environment_members_settings_tables()}
          </PermanentDeleteDescription>
        </PermanentDeleteHeader>
        <PermanentDeleteWarning />
        <PermanentDeleteChallenge />
        <PermanentDeleteFooter>
          <PermanentDeleteCancel />
          <PermanentDeleteConfirm>
            {m.workspaces_view_delete_permanently()}
          </PermanentDeleteConfirm>
        </PermanentDeleteFooter>
      </PermanentDeleteConfirmDialog>
    </div>
  )
}

function WorkspaceRowActions({
  workspace,
  isActive,
  isSwitching,
  onEnter,
  onLeave,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
  readonly isActive: boolean
  readonly isSwitching: boolean
  readonly onEnter: () => void
  readonly onLeave: () => void
}): React.JSX.Element {
  // Handles, not a `ref` on a bare trigger: each row left two
  // empty unnamed buttons in the DOM.
  const [membersHandle] = React.useState(createDialogHandle)
  const [editHandle] = React.useState(createDialogHandle)
  // Confirmations through a handle: the bare trigger through `ref` was an invisible button.
  const [setDefaultHandle] = React.useState(createConfirmHandle)
  const [archiveHandle] = React.useState(createConfirmHandle)
  const setDefault = useWorkspaceSetDefaultMutation(
    workspacesChanged(
      () => m.workspaces_set_default_done({ name: workspace.name }),
      m.workspaces_set_default_error(),
    ),
  )

  // Exporting requires being **inside** the workspace: the backend target guard
  // refuses to export a workspace that is not the current plan.
  const exportWorkspace = useWorkspaceExportMutation({
    onError: (error) => {
      handleApiError(error, {
        context: m.feedback_view_error_exporting_environment(),
      })
    },
  })

  const remove = useWorkspaceDeleteMutation({
    onSuccess: async (_data, _variables, _onMutateResult, { client }) => {
      // The active one leaves through a hard reload to the default, which redoes everything. Invalidating
      // before refetched the list with the just-archived workspace `X-Workspace`:
      // 404 `WORKSPACE_NOT_FOUND` in the console.
      if (isActive) {
        onLeave()
        return
      }
      await invalidateResources(client, [['workspaceLists']])
      toast.success(
        m.workspaces_view_environment_archived({ name: workspace.name }),
      )
    },
    onError: (error) => {
      handleApiError(error, {
        context: m.feedback_view_error_archiving_environment(),
      })
    },
  })

  // "Entrar" always stays in the same column (disabled on the current workspace) and
  // the rest goes to the "..." menu: the icons column changed width from
  // row to row (the default does not archive, the active does not enter) and misaligned.
  return (
    <div className="flex items-center justify-end gap-1">
      <DisabledReason reason={isActive && m.workspaces_already_here()}>
        <Button
          variant="outline"
          size="sm"
          disabled={isActive || isSwitching}
          onClick={onEnter}
        >
          {m.common_sign_in()}
        </Button>
      </DisabledReason>

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={m.workspaces_view_more_actions({
                name: workspace.name,
              })}
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          aria-label={m.workspaces_view_actions({ name: workspace.name })}
        >
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => membersHandle.open(null)}>
              <UsersIcon data-icon="inline-start" />
              <span>{m.workspaces_view_members()}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => editHandle.open(null)}>
              <PencilIcon data-icon="inline-start" />
              <span>{m.common_edit()}</span>
            </DropdownMenuItem>
            {/* Exporting requires being inside the workspace: the item says why. */}
            <DropdownMenuItem
              disabled={!isActive || exportWorkspace.isPending}
              onClick={() => {
                exportWorkspace.mutate({
                  _id: workspace._id,
                  slug: workspace.slug,
                  rows: true,
                })
              }}
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              <span>
                {isActive && m.common_export()}
                {!isActive && m.workspaces_view_export_enter_environment()}
              </span>
            </DropdownMenuItem>
            {/* Promoting to default only makes sense on one that is not yet.
                Instance authority: the backend rejects if whoever asks is not an
                installation MASTER. */}
            {!workspace.isDefault && (
              <DropdownMenuItem onClick={() => setDefaultHandle.open(null)}>
                <StarIcon data-icon="inline-start" />
                <span>{m.workspaces_view_make_default()}</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          {/* The default has no archive action: it is the converted installation
              and the sign-in destination, and the backend rejects with 409. */}
          {!workspace.isDefault && (
            <React.Fragment>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => archiveHandle.open(null)}
                >
                  <TrashIcon data-icon="inline-start" />
                  <span>{m.workspaces_view_archive()}</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </React.Fragment>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <WorkspaceMembersSheet
        handle={membersHandle}
        workspace={workspace}
      />

      <WorkspaceUpdateDialog
        handle={editHandle}
        workspace={workspace}
      />

      {!workspace.isDefault && (
        <ConfirmDialog
          handle={setDefaultHandle}
          isPending={setDefault.isPending}
          onConfirm={(close) => {
            setDefault.mutate({ _id: workspace._id }, { onSuccess: close })
          }}
        >
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.workspaces_view_make_default_environment()}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.workspaces_view_becomes_sign_destination_every_account({
                name: workspace.name,
              })}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
          <ConfirmDialogFooter>
            <ConfirmDialogCancel />
            <ConfirmDialogConfirm>
              {m.workspaces_view_make_default()}
            </ConfirmDialogConfirm>
          </ConfirmDialogFooter>
        </ConfirmDialog>
      )}

      {!workspace.isDefault && (
        <ConfirmDialog
          handle={archiveHandle}
          isPending={remove.isPending}
          onConfirm={(close) => {
            remove.mutate({ _id: workspace._id }, { onSuccess: close })
          }}
        >
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.workspaces_view_archive_environment()}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.workspaces_view_stops_showing_up_members_lose({
                name: workspace.name,
                slug: workspace.slug,
              })}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
          <ConfirmDialogFooter>
            <ConfirmDialogCancel />
            <ConfirmDialogConfirm>
              {m.workspaces_view_archive()}
            </ConfirmDialogConfirm>
          </ConfirmDialogFooter>
        </ConfirmDialog>
      )}
    </div>
  )
}
