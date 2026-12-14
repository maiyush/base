import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ExportCsvButton } from '#/components/common/export-csv-button'
import {
  ListShell,
  ListShellActions,
  ListShellBody,
  ListShellDescription,
  ListShellFilterTrigger,
  ListShellFooter,
  ListShellHeader,
  ListShellHeading,
  ListShellTitle,
} from '#/components/common/list-shell'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { EmptyTrashDialog } from '#/components/common/permanent-delete-confirm-dialog'
import { TrashButton } from '#/components/common/trash-button'
import { buttonVariants } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useCsvExportMutation } from '#/integrations/tanstack-query/mutations/_shared'
import { useGroupEmptyTrashMutation } from '#/integrations/tanstack-query/mutations/user-group'
import { groupsQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { cn } from '#/lib/cn'
import { CSV_EXPORT_FEEDBACK } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { emptyTrashFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'

import { TableGroups } from './table-groups'

const route = getRouteApi('/_private/groups/')

export function GroupsTable(): React.JSX.Element {
  const search = route.useSearch()

  const navigate = route.useNavigate()

  // The same input as the loader (`loaderDeps`), not the raw `search`: the URL
  // drops `page=1` (stripSearchParams) and the loader uses `page ?? 1`, so the
  // two cache keys did not match and the list was fetched twice.
  const deps = route.useLoaderDeps()
  const { data } = useSuspenseQuery(groupsQueryOptions(deps))

  // Empty-trash/hard-delete is MASTER-only (intentional gate). Export/CSV is open
  // to any privileged user (MASTER/ADMINISTRATOR through the group closure).
  const { master, privileged: canExportCsv } = usePlaneAccess()
  const isTrashView = search.trashed === true

  const exportCsv = useCsvExportMutation(
    '/user-group/exports/csv',
    'grupos.csv',
    CSV_EXPORT_FEEDBACK,
  )

  const emptyTrash = useGroupEmptyTrashMutation(
    emptyTrashFeedback('group', queryKeys.groups.all),
  )

  const fieldFilters: Array<FilterField> = [
    {
      slug: 'search',
      name: m.common_name(),
      type: FIELD_TYPE.TEXT_SHORT,
      emptyFilter: false,
      multiple: false,
    },
  ]

  return (
    <ListShell
      fields={fieldFilters}
      search={search}
      data-testid="groups-page"
    >
      <ListShellHeader>
        <ListShellTitle>
          <ListShellHeading>{m.groups_table_groups()}</ListShellHeading>
          <ListShellDescription>
            {m.groups_table_manage_permission_groups()}
          </ListShellDescription>
        </ListShellTitle>
        <ListShellActions
          more={
            <>
              <TrashButton />
              {canExportCsv && (
                <ExportCsvButton
                  testId="export-groups-csv-btn"
                  isPending={exportCsv.isPending}
                  onClick={() => exportCsv.mutate(search)}
                />
              )}
              {isTrashView && master && (
                <EmptyTrashDialog
                  title={m.groups_table_empty_group_trash()}
                  testId="empty-trash-groups-dialog"
                  buttonTestId="empty-trash-groups-btn"
                  itemsCount={data.meta.total}
                  isPending={emptyTrash.isPending}
                  onConfirm={(close) => {
                    emptyTrash.mutate(undefined, { onSuccess: close })
                  }}
                >
                  {m.groups_table_action_irreversible_all_groups_trash()}
                </EmptyTrashDialog>
              )}
            </>
          }
        >
          <ListShellFilterTrigger />
          {!isTrashView && (
            <Link
              to="/groups/new"
              className={cn(
                buttonVariants({
                  size: 'sm',
                  className: 'disabled:cursor-not-allowed',
                }),
              )}
              data-slot="button"
              data-testid="create-group-btn"
            >
              <span>{m.groups_table_new_group()}</span>
            </Link>
          )}
        </ListShellActions>
      </ListShellHeader>

      <ListShellBody>
        <TableGroups data={data.data} />
      </ListShellBody>

      <ListShellFooter
        meta={data.meta}
        page={search.page}
        perPage={search.perPage}
        onPageChange={detached((page) =>
          navigate({ search: (prev) => ({ ...prev, page }) }),
        )}
        onPerPageChange={detached((perPage) =>
          navigate({ search: (prev) => ({ ...prev, perPage, page: 1 }) }),
        )}
      />
    </ListShell>
  )
}
