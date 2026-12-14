import {
  CaretDownIcon,
  CaretUpIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  UserPlusIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
} from '#/components/common/confirm-dialog'
import { UserMultiSelect } from '#/components/common/selectors'
import { DataTableEmpty } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemTitle,
} from '#/components/ui/item'
import { Separator } from '#/components/ui/separator'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useWorkspaceMemberInviteMutation,
  useWorkspaceMemberRemoveMutation,
  useWorkspaceMemberUpdateGroupsMutation,
} from '#/integrations/tanstack-query/mutations/workspace'
import {
  workspaceGroupsQueryOptions,
  workspaceMembersQueryOptions,
} from '#/integrations/tanstack-query/queries/workspace'
import type { DialogHandle } from '#/lib/dialog-handle'
import { targetElement } from '#/lib/dom-target'
import { handleApiError } from '#/lib/handle-api-error'
import { resolveGroupName } from '#/lib/labels'
import { toggleItem } from '#/lib/selection'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorWorkspaceMemberShowResponse,
  AdministratorWorkspaceShowResponse,
  Merge,
} from '@lowcodejs/shared'

type WorkspaceMembersSheetProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  {
    readonly workspace: AdministratorWorkspaceShowResponse
    /**
     * Opens without a trigger in the tree (e.g. a menu item). With a handle the component
     * does not render `SheetTrigger`: the bare trigger left an empty, unnamed
     * button per row.
     */
    readonly handle?: DialogHandle
  }
>

/**
 * Workspace members management.
 *
 * Being in the workspace is what gives access to it; the authority **inside** it comes
 * from the membership groups, not from the account. That is why the screen combines both
 * things in a single place: who gets in, and with which groups.
 */
export function WorkspaceMembersSheet({
  ref,
  workspace,
  handle,
  ...rest
}: WorkspaceMembersSheetProps): React.JSX.Element {
  return (
    <Sheet
      handle={handle}
      // Esc on the user selector closes only its list; without canceling, the
      // Escape reached the Sheet and closed the whole members sheet (#67).
      onOpenChange={(open, details) => {
        if (open) return
        if (details.reason !== 'escape-key') return
        if (
          targetElement(details.event.target)?.closest(
            '[data-slot="user-multi-select"]',
          )
        ) {
          details.cancel()
        }
      }}
    >
      {!handle && (
        <SheetTrigger
          {...rest}
          ref={ref}
        />
      )}
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {m.workspaces_members_sheet_members({ name: workspace.name })}
          </SheetTitle>
          <SheetDescription>
            {m.workspaces_members_sheet_who_enters_environment_which_groups()}
          </SheetDescription>
        </SheetHeader>

        <WorkspaceMembersContent workspace={workspace} />
      </SheetContent>
    </Sheet>
  )
}

/** The member whose user still exists: a link of a deleted account comes with `null`. */
type LiveMember = Merge<
  AdministratorWorkspaceMemberShowResponse,
  {
    readonly user: NonNullable<AdministratorWorkspaceMemberShowResponse['user']>
  }
>

type SortDirection = 'asc' | 'desc'

function hasUser(
  member: AdministratorWorkspaceMemberShowResponse,
): member is LiveMember {
  return member.user !== null
}

/**
 * Filters by name or e-mail and sorts by name. Client-side on purpose: the
 * members listing is not paginated (a workspace has dozens of members, not
 * thousands), and sending the search to the server would require paginating everything first.
 */
export function filterMembers(
  members: ReadonlyArray<AdministratorWorkspaceMemberShowResponse>,
  term: string,
  direction: SortDirection,
): Array<LiveMember> {
  const needle = term.trim().toLowerCase()

  // A link without a user (deleted) brought down the screen reading `member.user.name`.
  let visible = members.filter(hasUser)
  if (needle) {
    visible = visible.filter((member) => {
      const haystack = `${member.user.name} ${member.user.email}`
      return haystack.toLowerCase().includes(needle)
    })
  }

  return visible.toSorted((left, right) => {
    const comparison = left.user.name.localeCompare(
      right.user.name,
      getLocale(),
    )
    if (direction === 'desc') return -comparison
    return comparison
  })
}

function WorkspaceMembersContent({
  workspace,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
}): React.JSX.Element {
  const members = useQuery({
    ...workspaceMembersQueryOptions(workspace._id),
    enabled: Boolean(workspace._id),
  })
  const groups = useQuery({
    ...workspaceGroupsQueryOptions(workspace._id),
    enabled: Boolean(workspace._id),
  })
  const [term, setTerm] = React.useState('')
  const [direction, setDirection] = React.useState<SortDirection>('asc')

  const visible = filterMembers(members.data ?? [], term, direction)
  const hasMembers = (members.data?.length ?? 0) > 0

  return (
    <React.Fragment>
      <div className="grid flex-1 auto-rows-min gap-6 overflow-y-auto px-4 py-4">
        <InviteForm
          workspace={workspace}
          groups={groups.data ?? []}
        />

        <Separator />

        {members.isLoading && (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        )}

        {!members.isLoading && !hasMembers && (
          <DataTableEmpty
            icon={UsersIcon}
            title={m.workspaces_members_sheet_no_members_environment_yet()}
            description={m.workspaces_members_sheet_invite_someone_get_started()}
          />
        )}

        {hasMembers && (
          <div className="flex items-center gap-2">
            <InputGroup>
              <InputGroupInput
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder={m.workspaces_members_sheet_search_name_email()}
                aria-label={m.workspaces_members_sheet_search_members()}
              />
              <InputGroupAddon>
                <MagnifyingGlassIcon />
              </InputGroupAddon>
            </InputGroup>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDirection((previous) => {
                  if (previous === 'asc') return 'desc'
                  return 'asc'
                })
              }}
            >
              {m.common_name()}
              {direction === 'asc' && <CaretUpIcon data-icon="inline-end" />}
              {direction === 'desc' && <CaretDownIcon data-icon="inline-end" />}
            </Button>
          </div>
        )}

        {hasMembers && visible.length === 0 && (
          <p className="text-muted-foreground py-6 text-center text-sm">
            {m.workspaces_members_sheet_no_member_matches_try_another({ term })}
          </p>
        )}

        {visible.map((member) => (
          <MemberRow
            key={member._id}
            workspace={workspace}
            member={member}
            groups={groups.data ?? []}
          />
        ))}
      </div>

      <SheetFooter>
        <SheetClose render={<Button variant="outline" />}>
          {m.common_close()}
        </SheetClose>
      </SheetFooter>
    </React.Fragment>
  )
}

function InviteForm({
  workspace,
  groups,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
  readonly groups: ReadonlyArray<AdministratorUserGroupShowResponse>
}): React.JSX.Element {
  const [users, setUsers] = React.useState<Array<string>>([])
  const [selectedGroups, setSelectedGroups] = React.useState<Array<string>>([])

  const queryClient = useQueryClient()
  // The list is refetched once, at the end of the batch: invalidating on each invite
  // fetched `/members` again per person, several times in the same second.
  const invite = useWorkspaceMemberInviteMutation({
    onError: (error) => {
      handleApiError(error, {
        context: m.feedback_members_sheet_error_inviting(),
      })
    },
  })

  async function submit(): Promise<void> {
    // The endpoint invites one at a time; selecting several and inviting in sequence
    // avoids repeating the form for each person of the same team.
    //
    // An error does not stop the batch: the 409 of someone already a member ended the loop, and
    // the following invites vanished without warning. `onError` already notified each
    // failure; whoever failed stays selected to try again.
    let invited = 0
    const failed: typeof users = []
    for (const user of users) {
      try {
        await invite.mutateAsync({
          workspaceId: workspace._id,
          user,
          groups: selectedGroups,
        })
        invited++
      } catch {
        failed.push(user)
      }
    }

    if (invited > 0) {
      await invalidateResources(queryClient, [
        ['workspaceMembers', workspace._id],
      ])
      toast.success(m.workspaces_members_sheet_members_added({ invited }))
    }
    setUsers(failed)
    if (failed.length === 0) setSelectedGroups([])
  }

  const canSubmit =
    users.length > 0 && selectedGroups.length > 0 && !invite.isPending

  return (
    <FieldGroup className="gap-4">
      <Field>
        <FieldLabel htmlFor="workspace-invite-users">
          {m.common_add()}
        </FieldLabel>
        <UserMultiSelect
          id="workspace-invite-users"
          installationScope
          value={users}
          onValueChange={setUsers}
          placeholder={m.workspaces_members_sheet_select_users_installation()}
          disabled={invite.isPending}
        />
        <FieldDescription>
          {m.workspaces_members_sheet_only_accounts_already_exist_installation()}
        </FieldDescription>
      </Field>

      <FieldSet>
        <FieldLegend
          id="invite-member-groups"
          variant="label"
        >
          {m.workspaces_members_sheet_groups_environment()}
        </FieldLegend>
        <GroupPicker
          labelledBy="invite-member-groups"
          groups={groups}
          value={selectedGroups}
          onValueChange={setSelectedGroups}
          disabled={invite.isPending}
        />
        <FieldDescription>
          {m.workspaces_members_sheet_least_one_where_what_person()}
        </FieldDescription>
      </FieldSet>

      <Button
        disabled={!canSubmit}
        onClick={() => void submit()}
        data-testid="workspace-member-invite-submit"
      >
        {invite.isPending && <Spinner data-icon="inline-start" />}
        {!invite.isPending && <UserPlusIcon data-icon="inline-start" />}
        {m.workspaces_members_sheet_add_environment()}
      </Button>
    </FieldGroup>
  )
}

/**
 * The groups come from the workspace itself (they are few: the 4 system ones plus the ones the
 * customer creates), so checkboxes work better than a combobox: you can see
 * every option and the current state at once.
 */
function GroupPicker({
  groups,
  value,
  onValueChange,
  disabled,
  labelledBy,
}: {
  readonly groups: ReadonlyArray<AdministratorUserGroupShowResponse>
  readonly value: Array<string>
  readonly onValueChange: (next: Array<string>) => void
  readonly disabled?: boolean
  /** Id of the title that names the checkbox group. */
  readonly labelledBy?: string
}): React.JSX.Element {
  const idPrefix = React.useId()
  // Without a title naming it, the checkbox group carries its own label.
  let ariaLabel: string | undefined
  if (!labelledBy) ariaLabel = m.workspaces_members_groups_here()

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-label={ariaLabel}
      className="grid gap-2"
    >
      {groups.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {m.workspaces_members_sheet_environment_has_no_groups()}
        </p>
      )}

      {groups.map((group) => (
        <Field
          key={group._id}
          orientation="horizontal"
          data-disabled={disabled}
        >
          <Checkbox
            id={`${idPrefix}-${group._id}`}
            checked={value.includes(group._id)}
            onCheckedChange={() => onValueChange(toggleItem(value, group._id))}
            disabled={disabled}
          />
          <FieldLabel
            htmlFor={`${idPrefix}-${group._id}`}
            className="font-normal"
          >
            {resolveGroupName(group)}
          </FieldLabel>
        </Field>
      ))}
    </div>
  )
}

function MemberRow({
  workspace,
  member,
  groups,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
  readonly member: LiveMember
  readonly groups: ReadonlyArray<AdministratorUserGroupShowResponse>
}): React.JSX.Element {
  const [editing, setEditing] = React.useState(false)
  const memberGroupIds = (): Array<string> =>
    member.groups.map((group) => group._id)
  const [selected, setSelected] = React.useState<Array<string>>(memberGroupIds)

  const updateGroups = useWorkspaceMemberUpdateGroupsMutation({
    onSuccess: async (_data, variables, _onMutateResult, { client }) => {
      await invalidateResources(client, [
        ['workspaceMembers', variables.workspaceId],
      ])
      toast.success(m.workspaces_members_sheet_groups_updated())
      setEditing(false)
    },
    onError: (error) => {
      handleApiError(error, {
        context: m.feedback_members_sheet_error_updating_groups(),
      })
    },
  })

  const remove = useWorkspaceMemberRemoveMutation({
    onSuccess: async (_data, variables, _onMutateResult, { client }) => {
      await invalidateResources(client, [
        ['workspaceMembers', variables.workspaceId],
      ])
      toast.success(m.workspaces_members_sheet_member_removed_environment())
    },
    onError: (error) => {
      handleApiError(error, {
        context: m.feedback_members_sheet_error_removing_member(),
      })
    },
  })

  return (
    <Item
      variant="outline"
      className="items-start"
    >
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle>{member.user.name}</ItemTitle>
        <ItemDescription className="text-xs">
          {member.user.email}
        </ItemDescription>
      </ItemContent>

      <ItemActions>
        <ConfirmDialog
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.workspaces_members_sheet_remove({
                name: member.user.name,
              })}
            >
              <TrashIcon />
            </Button>
          }
          isPending={remove.isPending}
          onConfirm={(close) => {
            remove.mutate(
              { workspaceId: workspace._id, userId: member.user._id },
              { onSuccess: close },
            )
          }}
        >
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.workspaces_members_sheet_remove_environment()}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.workspaces_members_sheet_loses_access_account_installation_keeps(
                { name: member.user.name, name2: workspace.name },
              )}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
          <ConfirmDialogFooter>
            <ConfirmDialogCancel />
            <ConfirmDialogConfirm>{m.common_remove()}</ConfirmDialogConfirm>
          </ConfirmDialogFooter>
        </ConfirmDialog>
      </ItemActions>

      {!editing && (
        <ItemFooter className="flex-wrap justify-start gap-1">
          {member.groups.map((group) => (
            <Badge
              key={group._id}
              variant="secondary"
            >
              {resolveGroupName(group)}
            </Badge>
          ))}
          {member.groups.length === 0 && (
            <span className="text-muted-foreground text-xs">
              {m.workspaces_members_sheet_no_group()}
            </span>
          )}
          <Button
            variant="link"
            size="sm"
            onClick={() => setEditing(true)}
          >
            {m.workspaces_members_sheet_change()}
          </Button>
        </ItemFooter>
      )}

      {editing && (
        <ItemFooter className="grid justify-stretch gap-2">
          <GroupPicker
            groups={groups}
            value={selected}
            onValueChange={setSelected}
            disabled={updateGroups.isPending}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={updateGroups.isPending || selected.length === 0}
              onClick={() => {
                updateGroups.mutate({
                  workspaceId: workspace._id,
                  userId: member.user._id,
                  groups: selected,
                })
              }}
            >
              {updateGroups.isPending && <Spinner data-icon="inline-start" />}
              {m.common_save()}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelected(memberGroupIds())
                setEditing(false)
              }}
            >
              {m.common_cancel()}
            </Button>
          </div>
        </ItemFooter>
      )}
    </Item>
  )
}
