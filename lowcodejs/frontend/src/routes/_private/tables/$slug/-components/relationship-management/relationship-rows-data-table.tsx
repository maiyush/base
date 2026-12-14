import {
  LinkSimpleIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQueries, useQuery } from '@tanstack/react-query'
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
import { DisabledReason } from '#/components/common/disabled-reason'
import { DataTableEmpty, DataTablePagination } from '#/components/common/table'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Spinner } from '#/components/ui/spinner'
import { useTriggerDialog } from '#/hooks/use-open-on-request'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import { useRelationshipLinkDeleteMutation } from '#/integrations/tanstack-query/mutations/relationship'
import { relationshipLinksQueryOptions } from '#/integrations/tanstack-query/queries/relationship'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { readRows } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRelationshipLinkResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RelationshipItemSheet } from './relationship-item-sheet'
import {
  isRelatedListField,
  otherIdOf,
  useInvalidateRelationshipRows,
} from './relationship-rows-inline'
import { RelationshipSelectExistingSheet } from './relationship-select-existing-sheet'
import {
  NestedRowsTable,
  NestedRowsTableRow,
} from '../table-cells/field-cell-renderers'

type RelationshipRowsDataTableProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly record: WorkspaceRowShowResponse
  readonly parentTableSlug: string
  readonly canEdit: boolean
}

// Outside the component: with a stable reference `combine` only runs again
// when some result changes.
function pickRowData(
  results: ReadonlyArray<{
    readonly data: WorkspaceRowShowResponse | undefined
  }>,
): Array<WorkspaceRowShowResponse | undefined> {
  return results.map((result) => result.data)
}

type LinkedRow = {
  readonly linkId: string
  readonly otherId: string
  readonly row: WorkspaceRowShowResponse | null
}

export function RelationshipRowsDataTable({
  field,
  record,
  parentTableSlug,
  canEdit,
}: RelationshipRowsDataTableProps): React.JSX.Element {
  const relConfig = field.relationship
  const relationshipId = relConfig?.relationshipId ?? ''
  const side: 'source' | 'target' = relConfig?.side ?? 'source'
  const otherTableSlug = relConfig?.table?.slug ?? ''
  const isMultiple = Boolean(field.multiple)
  const recordId = String(record._id ?? '')

  const { isFieldVisible } = useFieldVisibility()
  const [page, setPage] = React.useState<number>(1)
  const [perPage, setPerPage] = React.useState<number>(10)

  const relatedTable = useQuery(tableQueryOptions(otherTableSlug))

  const linksQuery = useQuery(
    relationshipLinksQueryOptions({
      tableSlug: parentTableSlug,
      relationshipId,
      side,
      recordId,
      page,
      perPage,
    }),
  )

  const links: Array<WorkspaceRelationshipLinkResponse> =
    linksQuery.data?.data ?? []
  const meta = linksQuery.data?.meta ?? {
    total: 0,
    page,
    perPage,
    lastPage: 1,
    firstPage: 0,
  }

  // Map of the other side _id -> full record, from the
  // read-compat projection in record[field.slug] (already hydrated/populated on the record GET).
  const rowMap: Map<string, WorkspaceRowShowResponse> = new Map<
    string,
    WorkspaceRowShowResponse
  >()
  for (const item of readRows(record[field.slug])) {
    const id = String(item._id ?? '')
    if (id) rowMap.set(id, item)
  }

  // The record projection only brings the first page of links: what the
  // pagination reveals beyond it is fetched by id, or the row came out all "-".
  const missingIds = links
    .map((link) => otherIdOf(link, side))
    .filter((id) => !rowMap.has(id))
  const fetchedRows = useQueries({
    queries: missingIds.map((id) => rowQueryOptions(otherTableSlug, id)),
    combine: pickRowData,
  })

  const fetched = new Map<string, WorkspaceRowShowResponse>()
  for (const row of fetchedRows) {
    if (row) fetched.set(String(row._id), row)
  }
  const linkedRows: Array<LinkedRow> = links.map((link): LinkedRow => {
    const otherId = otherIdOf(link, side)
    const row = rowMap.get(otherId) ?? fetched.get(otherId) ?? null
    return { linkId: link._id, otherId, row }
  })

  const fields = relatedTable.data?.fields ?? []
  const columnFields: Array<WorkspaceFieldShowResponse> = fields.filter(
    (f: WorkspaceFieldShowResponse): boolean =>
      isRelatedListField(f) && isFieldVisible(f, 'list'),
  )

  const invalidate = useInvalidateRelationshipRows(parentTableSlug)

  const deleteLink = useRelationshipLinkDeleteMutation({
    tableSlug: parentTableSlug,
    relationshipId,
    onSuccess(): void {
      invalidate()
    },
    onError(): void {
      toast.error(
        m.fields_relationship_rows_data_table_could_not_unlink_record(),
      )
    },
  })

  if (!relationshipId) {
    return (
      <Empty className="border p-3">
        <EmptyHeader>
          <EmptyDescription>
            {m.fields_relationship_rows_data_table_relationship_unavailable()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const singleLocked = !isMultiple && meta.total >= 1

  return (
    <div
      data-slot="relationship-rows-data-table"
      className="flex flex-col gap-2"
    >
      {canEdit && relatedTable.data && (
        <div className="flex items-center justify-end gap-2">
          <DisabledReason
            reason={singleLocked && m.rows_relationship_single_locked()}
          >
            <RelationshipSelectExistingSheet
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={singleLocked}
                />
              }
              field={field}
              relatedTable={relatedTable.data}
              parentTableSlug={parentTableSlug}
              relationshipId={relationshipId}
              side={side}
              recordId={recordId}
              onChanged={invalidate}
            >
              <span>
                {m.fields_relationship_rows_data_table_link_existing()}
              </span>
            </RelationshipSelectExistingSheet>
          </DisabledReason>
          <DisabledReason
            reason={singleLocked && m.rows_relationship_single_locked()}
          >
            <RelationshipItemSheet
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={singleLocked}
                />
              }
              relatedTable={relatedTable.data}
              parentTableSlug={parentTableSlug}
              relationshipId={relationshipId}
              side={side}
              recordId={recordId}
              editRow={null}
              onChanged={invalidate}
            >
              <PlusIcon data-icon="inline-start" />
              <span>{m.fields_relationship_rows_data_table_create_new()}</span>
            </RelationshipItemSheet>
          </DisabledReason>
        </div>
      )}

      {canEdit && !relatedTable.data && (
        <div className="flex items-center justify-end gap-2">
          <DisabledReason reason={m.rows_relationship_related_loading()}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
            >
              <span>
                {m.fields_relationship_rows_data_table_link_existing()}
              </span>
            </Button>
          </DisabledReason>
          <DisabledReason reason={m.rows_relationship_related_loading()}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
            >
              <PlusIcon data-icon="inline-start" />
              <span>{m.fields_relationship_rows_data_table_create_new()}</span>
            </Button>
          </DisabledReason>
        </div>
      )}

      {linksQuery.isLoading && (
        <div className="flex items-center justify-center py-4">
          <Spinner className="opacity-50" />
        </div>
      )}

      {!linksQuery.isLoading && (
        <NestedRowsTable
          columnFields={columnFields}
          isEmpty={linkedRows.length === 0}
          empty={
            <DataTableEmpty
              icon={LinkSimpleIcon}
              title={m.fields_relationship_rows_data_table_no_linked_item_use_link()}
            />
          }
        >
          {linkedRows.map((linked) => (
            <RelationshipRow
              key={linked.linkId}
              linked={linked}
              columnFields={columnFields}
              canEdit={canEdit}
              relatedTable={relatedTable.data}
              parentTableSlug={parentTableSlug}
              relationshipId={relationshipId}
              side={side}
              recordId={recordId}
              onChanged={invalidate}
              onUnlink={(linkId, done): void =>
                deleteLink.mutate({ linkId }, { onSuccess: done })
              }
              // Only the link being removed is pending: the other rows stay usable.
              unlinkPending={
                deleteLink.isPending &&
                deleteLink.variables?.linkId === linked.linkId
              }
            />
          ))}
        </NestedRowsTable>
      )}

      {/* Pagination only when there is more than one page: for 1 item it took
          more space than the list itself. */}
      {(meta.lastPage > 1 || page > 1) && (
        <DataTablePagination
          meta={meta}
          page={page}
          perPage={perPage}
          onPageChange={(nextPage: number): void => setPage(nextPage)}
          onPerPageChange={(nextPerPage: number): void => {
            setPerPage(nextPerPage)
            setPage(1)
          }}
        />
      )}
    </div>
  )
}

type RelationshipRowProps = {
  readonly linked: LinkedRow
  readonly columnFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly canEdit: boolean
  readonly relatedTable?: WorkspaceTableShowResponse
  readonly parentTableSlug: string
  readonly relationshipId: string
  readonly side: 'source' | 'target'
  readonly recordId: string
  readonly onChanged: () => void
  readonly onUnlink: (linkId: string, done: () => void) => void
  readonly unlinkPending: boolean
}

function RelationshipRow({
  linked,
  columnFields,
  canEdit,
  relatedTable,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  onChanged,
  onUnlink,
  unlinkPending,
}: RelationshipRowProps): React.JSX.Element {
  const edit = useTriggerDialog()
  const canEditRow = canEdit && Boolean(relatedTable) && Boolean(linked.row)

  return (
    <NestedRowsTableRow
      columnFields={columnFields}
      row={linked.row}
      onClick={(): void => {
        if (canEditRow) edit.open()
      }}
      actions={
        <>
          {canEditRow && relatedTable && linked.row && (
            <RelationshipItemSheet
              handle={edit.handle}
              id={edit.triggerId}
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={m.fields_relationship_rows_data_table_edit_linked_record()}
                />
              }
              relatedTable={relatedTable}
              parentTableSlug={parentTableSlug}
              relationshipId={relationshipId}
              side={side}
              recordId={recordId}
              editRow={linked.row}
              onChanged={onChanged}
            >
              <PencilIcon />
            </RelationshipItemSheet>
          )}
          {canEdit && (
            <UnlinkConfirmDialog
              linkId={linked.linkId}
              pending={unlinkPending}
              onConfirm={onUnlink}
            />
          )}
        </>
      }
    />
  )
}

/**
 * Unlinking is destructive enough to be an `AlertDialog` (through
 * `ConfirmDialog`): before it was a `Dialog`, it closed on Esc, and "Desvincular" was a
 * `DialogClose`, that is, the dialog vanished before the mutation resolved, and the error
 * arrived without any context on the screen.
 */
function UnlinkConfirmDialog({
  linkId,
  pending,
  onConfirm,
}: {
  readonly linkId: string
  readonly pending: boolean
  readonly onConfirm: (linkId: string, done: () => void) => void
}): React.JSX.Element {
  return (
    <ConfirmDialog
      render={
        <Button
          aria-label={m.fields_relationship_rows_data_table_remove_link()}
          variant="ghost"
          size="icon-sm"
          disabled={pending}
        >
          <TrashIcon />
        </Button>
      }
      isPending={pending}
      // Closes on success: the dialog stays open (pending) until the response, and on
      // failure it stays with the error toast as context.
      onConfirm={(close) => onConfirm(linkId, close)}
    >
      <ConfirmDialogHeader>
        <ConfirmDialogTitle>
          {m.fields_relationship_rows_data_table_unlink_record()}
        </ConfirmDialogTitle>
        <ConfirmDialogDescription>
          {m.fields_relationship_rows_data_table_record_keeps_existing_only_link()}
        </ConfirmDialogDescription>
      </ConfirmDialogHeader>
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm>
          {m.fields_relationship_rows_data_table_unlink()}
        </ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}
