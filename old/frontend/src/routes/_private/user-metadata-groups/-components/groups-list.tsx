import { PlusIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type React from 'react'

import { EmptyState } from '#/components/common/empty-state'
import { MoveButtons } from '#/components/common/move-buttons'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useUserMetadataGroupReorderMutation } from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserMetadataGroupShowResponse } from '@lowcodejs/shared'

/** The new order after moving the group `index` one place: positions become 0..n-1. */
function reorderedItems(
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
  index: number,
  step: -1 | 1,
): Array<{ _id: string; order: number }> {
  const ids = groups.map((group) => group._id)
  const target = index + step
  const moving = ids[index]
  const other = ids[target]
  if (moving === undefined || other === undefined) return []
  ids[index] = other
  ids[target] = moving
  return ids.map((_id, order) => ({ _id, order }))
}

function fieldCount(group: AdministratorUserMetadataGroupShowResponse): string {
  if (group.fields.length === 1) return m.user_metadata_groups_field_count_one()
  return m.user_metadata_groups_field_count_other({
    count: group.fields.length,
  })
}

/** The list of the user metadata groups (MASTER only). */
export function MetadataGroupsList(): React.JSX.Element {
  const { data: groups } = useSuspenseQuery(userMetadataGroupsQueryOptions())

  const reorder = useUserMetadataGroupReorderMutation({
    async onSuccess(_saved, _variables, _context, { client }) {
      await client.invalidateQueries({
        queryKey: queryKeys.userMetadataGroups.all,
      })
    },
  })

  return (
    <PageShell data-testid="metadata-groups-page">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.user_metadata_groups_page_title()}
          </PageHeaderTitle>
        </PageHeader>

        <Button
          data-testid="metadata-group-create-btn"
          className="px-2 cursor-pointer max-w-40 w-full"
          size="sm"
          nativeButton={false}
          render={
            <Link
              role={undefined}
              to="/user-metadata-groups/new"
            />
          }
        >
          <PlusIcon data-icon="inline-start" />
          <span>{m.user_metadata_groups_new_group()}</span>
        </Button>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {groups.length === 0 && (
          <EmptyState data-testid="metadata-groups-empty">
            <EmptyHeader>
              <EmptyTitle>{m.user_metadata_groups_empty_title()}</EmptyTitle>
              <EmptyDescription>
                {m.user_metadata_groups_empty_description()}
              </EmptyDescription>
            </EmptyHeader>
          </EmptyState>
        )}

        {groups.length > 0 && (
          <ul
            className="flex flex-col divide-y rounded-lg border"
            data-testid="metadata-groups-list"
          >
            {groups.map((group, index) => (
              <li
                key={group._id}
                className="flex flex-wrap items-center gap-2 p-3"
                data-testid={`metadata-group-row-${group.slug}`}
              >
                <Link
                  to="/user-metadata-groups/$groupId"
                  params={{ groupId: group._id }}
                  className="flex min-w-0 flex-1 flex-col hover:underline"
                >
                  <span className="truncate font-medium">{group.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {group.description || group.slug}
                  </span>
                </Link>

                <Badge variant="outline">{fieldCount(group)}</Badge>
                {!group.active && (
                  <Badge variant="secondary">
                    {m.user_metadata_groups_inactive_badge()}
                  </Badge>
                )}

                <MoveButtons
                  item={group.name}
                  index={index}
                  count={groups.length}
                  disabled={reorder.isPending}
                  onMove={(step) =>
                    reorder.mutate({
                      items: reorderedItems(groups, index, step),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </PageShellContent>
    </PageShell>
  )
}
