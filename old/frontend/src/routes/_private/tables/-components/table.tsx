import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ChatSidebar, ChatTrigger } from '#/components/common/chat'
import { CsvDropdown } from '#/components/common/csv-dropdown'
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
import { useTableChat } from '#/hooks/use-table-chat'
import { usePermission } from '#/hooks/use-table-permission'
import { useCsvExportMutation } from '#/integrations/tanstack-query/mutations/_shared'
import { useTableEmptyTrashMutation } from '#/integrations/tanstack-query/mutations/table'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import { CSV_EXPORT_FEEDBACK } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { writeFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'

import { TableTables } from './table-tables'

const route = getRouteApi('/_private/tables/')

export function TablesTable(): React.JSX.Element {
  const search = route.useSearch()

  const navigate = route.useNavigate()

  // The same input as the loader (`loaderDeps`), not the raw `search`: the URL
  // drops `page=1` (stripSearchParams) and the loader uses `page ?? 1`, so the
  // two cache keys did not match and the list was fetched twice.
  const deps = route.useLoaderDeps()
  const { data } = useSuspenseQuery(tablesQueryOptions(deps))
  const permission = usePermission()
  const canExportCsv = usePlaneAccess().privileged
  const chat = useTableChat()

  const exportCsv = useCsvExportMutation(
    '/tables/exports/csv',
    'tabelas.csv',
    CSV_EXPORT_FEEDBACK,
  )

  const fieldFilters: Array<FilterField> = [
    {
      slug: 'name',
      name: m.common_name(),
      type: FIELD_TYPE.TEXT_SHORT,
      emptyFilter: false,
      multiple: false,
    },
    {
      slug: 'owner',
      name: m.logs_table_history_created(),
      type: FIELD_TYPE.USER,
      emptyFilter: false,
      multiple: true,
    },
  ]

  return (
    <ListShell
      data-testid="tables-page"
      fields={fieldFilters}
      search={search}
    >
      <ListShellHeader>
        <ListShellTitle>
          <ListShellHeading className="text-balance">
            {m.tables_tables()}
          </ListShellHeading>
          <ListShellDescription className="text-pretty">
            {m.tables_manage_platforms_dynamic_tables()}
          </ListShellDescription>
        </ListShellTitle>
        <ListShellActions
          more={
            <>
              {permission.can('REMOVE_TABLE') && search.trashed && (
                <TableEmptyTrashDialog disabled={data.meta.total === 0} />
              )}
              {permission.can('REMOVE_TABLE') && <TrashButton />}
              {canExportCsv && (
                <CsvDropdown
                  testId="tables-csv"
                  exportPending={exportCsv.isPending}
                  onExport={() => exportCsv.mutate(search)}
                />
              )}
              {chat.enabled && (
                <ChatTrigger
                  onClick={() => chat.onOpenChange(!chat.open)}
                  isOpen={chat.open}
                />
              )}
            </>
          }
        >
          <ListShellFilterTrigger />
          {/* Nothing is created in the trash: the button led out of it. */}
          {permission.can('CREATE_TABLE') && !search.trashed && (
            <Link
              to="/tables/new"
              className={cn(
                buttonVariants({
                  size: 'sm',
                  className: 'disabled:cursor-not-allowed',
                }),
              )}
              data-slot="button"
              data-testid="create-table-btn"
              // Link without `replace`: it is forward navigation, and replacing the
              // entry erased the listing from the history.
            >
              <span>{m.tables_new_table()}</span>
            </Link>
          )}
        </ListShellActions>
      </ListShellHeader>

      <ListShellBody
        aside={
          chat.enabled && (
            <ChatSidebar
              open={chat.open}
              onOpenChange={chat.onOpenChange}
            />
          )
        }
      >
        <TableTables
          data={data.data}
          isTrashView={Boolean(search.trashed)}
        />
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

type TableEmptyTrashDialogProps = {
  /** Empty trash: the button stays disabled, there is nothing to delete. */
  readonly disabled?: boolean
}

export function TableEmptyTrashDialog({
  disabled = false,
}: TableEmptyTrashDialogProps): React.JSX.Element {
  const emptyTrash = useTableEmptyTrashMutation(
    writeFeedback(
      queryKeys.tables.all,
      (result) => [
        m.feedback_table_trash_emptied(),
        m.tables_table_tables_permanently_deleted({ count: result.deleted }),
      ],
      m.feedback_table_error_emptying_trash(),
    ),
  )

  return (
    <EmptyTrashDialog
      title={m.tables_empty_trash()}
      testId="empty-trash-tables-dialog"
      disabled={disabled}
      isPending={emptyTrash.isPending}
      onConfirm={(close) => {
        emptyTrash.mutate(undefined, { onSuccess: close })
      }}
    >
      {m.tables_action_irreversible_all_tables_trash()}
    </EmptyTrashDialog>
  )
}
