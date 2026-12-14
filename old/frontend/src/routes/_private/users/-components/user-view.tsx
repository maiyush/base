import { ShieldIcon, UserIcon } from '@phosphor-icons/react'

import {
  DescriptionCard,
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { MetadataView } from '#/components/common/user-metadata'
import { Badge } from '#/components/ui/badge'
import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import { USER_STATUS_MAPPER, resolveGroupName } from '#/lib/labels'
import { USER_STATUS_BADGE } from '#/lib/status-badge'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserShowResponse,
} from '@lowcodejs/shared'

type UserViewProps = {
  readonly data: AdministratorUserShowResponse
  /** The metadata groups definition; without it the read mode has no metadata cards. */
  readonly groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
}

/** The user status as a badge: on the detail and on the listing column. */
export function UserStatusBadge({
  status,
  className,
}: {
  readonly status: AdministratorUserShowResponse['status']
  readonly className?: string
}): React.JSX.Element {
  return (
    <Badge
      variant={USER_STATUS_BADGE[status] ?? 'secondary'}
      className={className}
    >
      {USER_STATUS_MAPPER[status]?.() ?? status}
    </Badge>
  )
}

export function UserView({ data, groups }: UserViewProps): React.JSX.Element {
  const inWorkspace = Boolean(useWorkspaceSlug())

  return (
    <section
      className="flex flex-col gap-6 p-4"
      data-testid="user-detail-view"
    >
      <DescriptionCard
        icon={UserIcon}
        title={m.users_user_view_personal_information()}
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.common_name()}>
            {data.name || '-'}
          </DescriptionItem>
          <DescriptionItem label="E-mail">{data.email || '-'}</DescriptionItem>
        </DescriptionList>
      </DescriptionCard>

      <DescriptionCard
        icon={ShieldIcon}
        title={m.users_user_view_access()}
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.common_status()}>
            <UserStatusBadge status={data.status} />
          </DescriptionItem>

          {inWorkspace && <WorkspaceGroups user={data} />}
          {!inWorkspace && <InstallationGroups user={data} />}
        </DescriptionList>
      </DescriptionCard>

      <MetadataView
        groups={groups}
        values={data.metadata}
      />
    </section>
  )
}

/** Badges of the groups with a name (only the populated ones have something to show). */
function GroupBadges({
  groups,
}: {
  readonly groups: ReadonlyArray<AdministratorUserGroupShowResponse>
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1">
      {groups.map((group) => (
        <Badge
          key={group._id}
          variant="outline"
        >
          {resolveGroupName(group)}
        </Badge>
      ))}
    </div>
  )
}

/**
 * Inside a workspace what gives access is the membership, and `groups` comes
 * from it. The account `group` is the installation's (REGISTERED for a custom
 * workspace group): shown as "Group", it made the account of a read-only group
 * look like it had `CREATE_ROW`, and the chosen group look additional.
 */
function WorkspaceGroups({
  user,
}: {
  readonly user: AdministratorUserShowResponse
}): React.JSX.Element {
  const groups = (user.groups ?? []).filter(
    (group, index, all) =>
      Boolean(group.name) &&
      all.findIndex((other) => other.slug === group.slug) === index,
  )

  return (
    <DescriptionItem label={m.users_user_view_workspace_groups()}>
      {groups.length > 0 && <GroupBadges groups={groups} />}
      {groups.length === 0 && '-'}
    </DescriptionItem>
  )
}

function InstallationGroups({
  user,
}: {
  readonly user: AdministratorUserShowResponse
}): React.JSX.Element {
  const additionalGroups = (user.groups ?? []).filter(
    (group) =>
      Boolean(group.name) &&
      group._id !== user.group._id &&
      group.slug !== user.group.slug,
  )

  return (
    <>
      <DescriptionItem label={m.common_group()}>
        <Badge variant="outline">{resolveGroupName(user.group) || '-'}</Badge>
      </DescriptionItem>

      {/* The additional groups also give access; the card only showed the main one. */}
      {additionalGroups.length > 0 && (
        <DescriptionItem label={m.users_user_view_additional_groups()}>
          <GroupBadges groups={additionalGroups} />
        </DescriptionItem>
      )}
    </>
  )
}
