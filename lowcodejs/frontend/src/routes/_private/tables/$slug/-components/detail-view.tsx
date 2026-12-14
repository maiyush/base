import { useQuery } from '@tanstack/react-query'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Picture } from '#/components/common/picture'
import { Badge } from '#/components/ui/badge'
import { Item, ItemActions, ItemContent, ItemGroup } from '#/components/ui/item'
import { TableCell, TableRow } from '#/components/ui/table'
import { useUserLookupReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-lookup-read-paginated-infinite'
import { userLookupQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { PERMISSION_TARGET, TABLE_PROFILE } from '#/lib/entity'
import {
  PERMISSION_LABEL_MAPPER,
  TABLE_PROFILE_MAPPER,
  TABLE_STYLE_OPTIONS,
  optionLabel,
  resolveGroupName,
} from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  PermissionBinding,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { TablePermissionGroups } from './table-permission-groups'

type TableViewProps = {
  readonly data: WorkspaceTableShowResponse
}

// Readable label of a binding (Group|Public|Nobody) for display.
function bindingLabel(
  binding: PermissionBinding | undefined,
  groupNameById: ReadonlyMap<string, string>,
): string {
  if (!binding) return m.kit_permission_binding_nobody()
  if (binding.kind === PERMISSION_TARGET.PUBLIC)
    return m.tables_binding_public()
  if (binding.kind === PERMISSION_TARGET.NOBODY)
    return m.kit_permission_binding_nobody()
  if (!binding.group) return m.kit_permission_binding_nobody()
  return groupNameById.get(binding.group) ?? binding.group
}

/**
 * Guest name. The first page of users covers the common case; whoever
 * was left out of it is fetched by id, instead of showing as an ObjectId. Through
 * `lookup`: here only the name is read, and the table detail does not require
 * MANAGE_USERS (VIEW-FORUM-01a).
 */
function MemberName({
  userId,
  knownName,
}: {
  readonly userId: string
  readonly knownName: string | undefined
}): React.JSX.Element {
  const user = useQuery({
    ...userLookupQueryOptions(userId),
    enabled: !knownName && Boolean(userId),
  })

  return (
    <span className="truncate text-sm">
      {knownName ?? user.data?.name ?? userId}
    </span>
  )
}

/** "Campo (Ascendente)", by the field name when it still exists. */
function orderLabel(table: WorkspaceTableShowResponse): string {
  if (!table.order) return '-'
  const field = table.fields?.find((f) => f.slug === table.order?.field)
  const name = field?.name ?? table.order.field
  if (table.order.direction === 'asc')
    return m.tables_order_asc_option({ name })
  return m.tables_order_desc_option({ name })
}

export function TableView({ data }: TableViewProps): React.JSX.Element {
  const styleLabel = optionLabel(TABLE_STYLE_OPTIONS, data.style)

  // The owner has its own row ("Dono"); among the guests it was repeated.
  const members = (data.members ?? []).filter(
    (member) => member.profile !== TABLE_PROFILE.OWNER,
  )

  const groups = useQuery(groupsAllQueryOptions())
  const groupNameById = new Map<string, string>()
  for (const group of groups.data ?? []) {
    groupNameById.set(group._id, resolveGroupName(group))
  }

  // `perPage` 20 is the `/users/lookup` cap.
  const users = useUserLookupReadPaginatedInfinite({ perPage: 20 })
  const userNameById = new Map<string, string>()
  for (const page of users.data?.pages ?? []) {
    for (const user of page.data) {
      userNameById.set(user._id, user.name)
    }
  }

  return (
    <React.Fragment>
      <section
        className="flex flex-col gap-4 p-2"
        data-testid="table-detail-view"
      >
        <DescriptionList className="[&_dd]:text-muted-foreground">
          <DescriptionItem label={m.tables_detail_view_logo()}>
            {data.logo?.url && (
              <Picture
                src={data.logo.url}
                alt={data.logo.filename || m.tables_detail_view_table_logo()}
                width={128}
                height={64}
                position="top"
                className="h-16 w-auto border rounded"
              />
            )}
            {!data.logo?.url && '-'}
          </DescriptionItem>

          <DescriptionItem label={m.common_name()}>
            {data.name || '-'}
          </DescriptionItem>

          <DescriptionItem label={m.common_description()}>
            {data.description || '-'}
          </DescriptionItem>

          <DescriptionItem label={m.tables_detail_view_display_layout()}>
            {styleLabel}
          </DescriptionItem>
        </DescriptionList>

        {/* Table permissions (Group | Public | Nobody per action),
            grouped by Table / Field / Record */}
        <div className="flex flex-col gap-2">
          <p
            id="table-permissions-title"
            className="text-sm font-medium"
          >
            {m.tables_detail_view_table_permissions()}
          </p>
          <TablePermissionGroups
            aria-labelledby="table-permissions-title"
            renderAction={(action) => (
              <TableRow key={action}>
                <TableCell className="text-muted-foreground">
                  {PERMISSION_LABEL_MAPPER[action]?.() ?? action}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    {bindingLabel(data.permissions?.[action], groupNameById)}
                  </Badge>
                </TableCell>
              </TableRow>
            )}
          />
        </div>

        <DescriptionList>
          <DescriptionItem label={m.tables_detail_view_owner()}>
            <span className="text-muted-foreground">
              {data.owner?.name || '-'}
            </span>
          </DescriptionItem>

          <DescriptionItem label={m.tables_detail_view_guests()}>
            {members.length > 0 && (
              <ItemGroup className="gap-2">
                {members.map((member) => (
                  <Item
                    key={member.user}
                    role="listitem"
                    variant="outline"
                    size="sm"
                    className="text-foreground"
                  >
                    <ItemContent className="min-w-0">
                      <MemberName
                        userId={member.user}
                        knownName={userNameById.get(member.user)}
                      />
                    </ItemContent>
                    <ItemActions>
                      <Badge variant="secondary">
                        {TABLE_PROFILE_MAPPER[member.profile]?.() ??
                          member.profile}
                      </Badge>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
            {members.length === 0 && (
              <span className="text-muted-foreground">-</span>
            )}
          </DescriptionItem>

          <DescriptionItem label={m.tables_detail_view_default_sorting()}>
            <span className="text-muted-foreground">{orderLabel(data)}</span>
          </DescriptionItem>
        </DescriptionList>
      </section>
    </React.Fragment>
  )
}
