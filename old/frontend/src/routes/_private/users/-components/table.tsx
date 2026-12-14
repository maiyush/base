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
import { useUserEmptyTrashMutation } from '#/integrations/tanstack-query/mutations/user'
import { usersQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { cn } from '#/lib/cn'
import { CSV_EXPORT_FEEDBACK } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { emptyTrashFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'

import { TableUsers } from './table-users'

const route = getRouteApi('/_private/users/')

export function UsersTable(): React.JSX.Element {
  const search = route.useSearch()

  const navigate = route.useNavigate()

  // The same input as the loader (`loaderDeps`), not the raw `search`: the URL
  // drops `page=1` (stripSearchParams) and the loader uses `page ?? 1`, so the
  // two cache keys did not match and the list was fetched twice.
  const deps = route.useLoaderDeps()
  const { data } = useSuspenseQuery(usersQueryOptions(deps))

  // Empty-trash/hard-delete is MASTER-only (intentional gate). Export/CSV is open
  // to any privileged user (MASTER/ADMINISTRATOR through the group closure).
  // Both resolved through the group closure (not only the main group).
  const { master, privileged: canExportCsv } = usePlaneAccess()
  const isTrashView = search.trashed === true

  const exportCsv = useCsvExportMutation(
    '/users/exports/csv',
    'usuarios.csv',
    CSV_EXPORT_FEEDBACK,
  )

  const emptyTrash = useUserEmptyTrashMutation(
    emptyTrashFeedback('user', queryKeys.users.all),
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
      data-testid="users-page"
    >
      <ListShellHeader>
        <ListShellTitle>
          <ListShellHeading>{m.users_table_users()}</ListShellHeading>
          <ListShellDescription>
            {m.users_table_manage_system_users()}
          </ListShellDescription>
        </ListShellTitle>
        <ListShellActions
          more={
            <>
              <TrashButton />
              {canExportCsv && (
                <ExportCsvButton
                  testId="export-users-csv-btn"
                  isPending={exportCsv.isPending}
                  onClick={() => exportCsv.mutate(search)}
                />
              )}
              {isTrashView && master && (
                <EmptyTrashDialog
                  title={m.users_table_empty_user_trash()}
                  testId="empty-trash-users-dialog"
                  buttonTestId="empty-trash-users-btn"
                  disabled={data.meta.total === 0}
                  itemsCount={data.meta.total}
                  isPending={emptyTrash.isPending}
                  onConfirm={(close) => {
                    emptyTrash.mutate(undefined, { onSuccess: close })
                  }}
                >
                  {m.users_table_action_irreversible_all_users_trash()}
                </EmptyTrashDialog>
              )}
            </>
          }
        >
          <ListShellFilterTrigger />
          {!isTrashView && (
            <Link
              to="/users/new"
              className={cn(
                buttonVariants({
                  size: 'sm',
                  className: 'disabled:cursor-not-allowed',
                }),
              )}
              data-slot="button"
              data-testid="create-user-btn"
            >
              <span>{m.users_table_new_user()}</span>
            </Link>
          )}
        </ListShellActions>
      </ListShellHeader>

      <ListShellBody>
        <TableUsers data={data.data} />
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
