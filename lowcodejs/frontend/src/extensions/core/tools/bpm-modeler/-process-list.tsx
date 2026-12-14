import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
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
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import {
  ListShell,
  ListShellActions,
  ListShellBody,
  ListShellColumnToggle,
  ListShellDescription,
  ListShellFilterTrigger,
  ListShellFooter,
  ListShellHeader,
  ListShellHeading,
  ListShellTitle,
} from '#/components/common/list-shell'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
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
import { DataTable } from '#/components/common/table'
import { TrashButton } from '#/components/common/trash-button'
import { buttonVariants } from '#/components/ui/button'
import { useDataTable } from '#/hooks/use-data-table'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useBpmProcessDeleteMutation,
  useBpmProcessRestoreMutation,
  useBpmProcessSendToTrashMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import { bpmProcessesQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import type { BpmProcess } from '#/integrations/tanstack-query/queries/extensions/core'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import { buildColumns } from './-process-columns'
import { ROUTE_ID, readSearch, toView } from './-search'

const route = getRouteApi(ROUTE_ID)

/** Processes list: the same shell as the tables, with trash. */
export function ProcessList(): React.JSX.Element {
  const navigate = route.useNavigate()
  const search = readSearch(route.useSearch())
  const page = search.page ?? 1
  const perPage = search.perPage ?? 50
  const isTrashView = search.trashed === true

  // Read on render: a module constant would freeze the label in the locale of the import.
  const filters: Array<FilterField> = [
    {
      slug: 'search',
      name: m.common_title(),
      type: FIELD_TYPE.TEXT_SHORT,
      emptyFilter: false,
      multiple: false,
    },
  ]

  const { data } = useSuspenseQuery(
    bpmProcessesQueryOptions({
      page,
      perPage,
      search: search.search,
      trashed: search.trashed,
      'order-title': search['order-title'],
      'order-created-at': search['order-created-at'],
    }),
  )

  // Dynamic target opened from the row menu: handle + nonce, as in users.
  const trashRequest = useRequestedTarget<BpmProcess, ConfirmHandle>(
    createConfirmHandle,
  )
  const restoreRequest = useRequestedTarget<BpmProcess, ConfirmHandle>(
    createConfirmHandle,
  )
  const deleteRequest = useRequestedTarget<BpmProcess, ConfirmHandle>(
    createConfirmHandle,
  )
  const trashTarget = trashRequest.target
  const restoreTarget = restoreRequest.target
  const deleteTarget = deleteRequest.target

  const sendToTrash = useBpmProcessSendToTrashMutation({
    async onSuccess(_data, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm']])
      toast.success(m.bpm_process_list_process_moved_trash())
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_process_list_error_moving_trash(),
      })
    },
  })
  const restore = useBpmProcessRestoreMutation({
    async onSuccess(_data, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm']])
      toast.success(m.bpm_process_list_process_restored())
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_process_list_error_restoring(),
      })
    },
  })
  const remove = useBpmProcessDeleteMutation({
    async onSuccess(_data, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm']])
      toast.success(m.bpm_process_list_process_permanently_deleted())
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_process_list_delete_failed(),
      })
    },
  })

  const isPending =
    sendToTrash.isPending || restore.isPending || remove.isPending

  const columns = buildColumns({
    isTrashView,
    isPending,
    onTrash: trashRequest.request,
    onRestore: restoreRequest.request,
    onDelete: deleteRequest.request,
  })

  const table = useDataTable({
    data: data.data,
    columns,
    getRowId: (row) => row._id,
    persistKey: 'tools:bpm-modeler',
    initialColumnPinning: { end: ['_actions'] },
  })

  return (
    <ListShell
      fields={filters}
      search={search}
      data-testid="bpm-list"
    >
      <ListShellHeader>
        <ListShellTitle>
          <ListShellHeading>
            {m.bpm_process_list_bpm_modeler()}
          </ListShellHeading>
          <ListShellDescription>
            {m.bpm_process_list_model_processes_generate_tables_methods()}
          </ListShellDescription>
        </ListShellTitle>
        <ListShellActions>
          <TrashButton />
          <ListShellFilterTrigger />
          {!isTrashView && (
            <Link
              {...toView('edit')}
              className={buttonVariants({ size: 'sm' })}
              data-slot="button"
              data-testid="bpm-new-btn"
            >
              {m.bpm_process_list_new_process()}
            </Link>
          )}
        </ListShellActions>
      </ListShellHeader>

      <ListShellBody>
        <ListShellColumnToggle table={table} />
        <DataTable
          data-testid="bpm-table"
          table={table}
          onRowClick={(process) => {
            if (!isTrashView) void navigate(toView('edit', process._id))
          }}
        />

        {trashTarget && (
          <ConfirmDialog
            key={trashTarget.nonce}
            handle={trashRequest.handle}
            isPending={sendToTrash.isPending}
            onConfirm={(close) => {
              sendToTrash.mutate(
                { _id: trashTarget.item._id },
                { onSuccess: close },
              )
            }}
            testId="bpm-trash-dialog"
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.bpm_process_list_move_trash({
                  title: trashTarget.item.title,
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.bpm_process_list_tables_methods_already_created_mapping()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>
                {m.common_move_to_trash()}
              </ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        )}

        {restoreTarget && (
          <ConfirmDialog
            key={restoreTarget.nonce}
            handle={restoreRequest.handle}
            destructive={false}
            isPending={restore.isPending}
            onConfirm={(close) => {
              restore.mutate(
                { _id: restoreTarget.item._id },
                { onSuccess: close },
              )
            }}
            testId="bpm-restore-dialog"
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.bpm_process_list_restore({
                  title: restoreTarget.item.title,
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.bpm_process_list_process_goes_back_list()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_restore()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        )}

        {deleteTarget && (
          <PermanentDeleteConfirmDialog
            key={deleteTarget.nonce}
            handle={deleteRequest.handle}
            itemsCount={1}
            isPending={remove.isPending}
            onConfirm={(close) => {
              remove.mutate(
                { _id: deleteTarget.item._id },
                { onSuccess: close },
              )
            }}
            testId="bpm-delete-dialog"
          >
            <PermanentDeleteHeader>
              <PermanentDeleteTitle>
                {m.bpm_process_list_delete_permanently({
                  title: deleteTarget.item.title,
                })}
              </PermanentDeleteTitle>
              <PermanentDeleteDescription>
                {m.bpm_process_list_diagram_mapping_go_away_tables()}
              </PermanentDeleteDescription>
            </PermanentDeleteHeader>
            <PermanentDeleteWarning />
            <PermanentDeleteChallenge />
            <PermanentDeleteFooter>
              <PermanentDeleteCancel />
              <PermanentDeleteConfirm>
                {m.common_delete_permanently()}
              </PermanentDeleteConfirm>
            </PermanentDeleteFooter>
          </PermanentDeleteConfirmDialog>
        )}
      </ListShellBody>

      <ListShellFooter
        meta={data.meta}
        page={page}
        perPage={perPage}
        onPageChange={detached((next) =>
          navigate({ search: (prev) => ({ ...prev, page: next }) }),
        )}
        onPerPageChange={detached((next) =>
          navigate({ search: (prev) => ({ ...prev, perPage: next, page: 1 }) }),
        )}
      />
    </ListShell>
  )
}
