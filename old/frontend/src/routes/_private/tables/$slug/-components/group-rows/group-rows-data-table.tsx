import {
  GearIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'

import { DisabledReason } from '#/components/common/disabled-reason'
import { DataTableEmpty, DataTablePagination } from '#/components/common/table'
import { Button } from '#/components/ui/button'
import { FieldTitle } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useTriggerDialog } from '#/hooks/use-open-on-request'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import { groupRowsQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { FIELD_TYPE } from '#/lib/entity'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GroupFieldManagementSheet } from './group-field-management-sheet'
import { GroupRowDeleteDialog } from './group-row-delete-dialog'
import { GroupRowFormDialog } from './group-row-form-dialog'
import { groupFormFields } from './group-row-form-helpers'
import {
  NestedRowsTable,
  NestedRowsTableRow,
} from '../table-cells/field-cell-renderers'

type GroupRowsDataTableProps = {
  readonly tableSlug: string
  readonly rowId: string
  readonly field: WorkspaceFieldShowResponse
  readonly table: WorkspaceTableShowResponse
  readonly canManage?: boolean
}

export function GroupRowsDataTable({
  tableSlug,
  rowId,
  field,
  table,
  canManage = false,
}: GroupRowsDataTableProps): React.JSX.Element {
  const groupSlug = field.group?.slug

  const group: WorkspaceTableGroupResponse | undefined = table.groups?.find(
    (g) => g?.slug === groupSlug,
  )

  const [page, setPage] = React.useState(1)
  const [perPage, setPerPage] = React.useState(6)

  const { isFieldVisible } = useFieldVisibility()

  const { data, status } = useQuery(
    groupRowsQueryOptions(tableSlug, rowId, groupSlug ?? '', {
      page,
      perPage,
    }),
  )

  const items = data?.data ?? []
  const meta = data?.meta ?? {
    total: 0,
    page,
    perPage,
    lastPage: 1,
    firstPage: 0,
  }

  const formFields = groupFormFields(group)

  const displayableFields = (group?.fields ?? []).filter(
    (f): f is WorkspaceFieldShowResponse =>
      !!f &&
      f.type !== FIELD_TYPE.FIELD_GROUP &&
      f.type !== FIELD_TYPE.STATUS &&
      f.type !== FIELD_TYPE.TRASHED_AT &&
      !f.trashed,
  )

  function computeColumnFields(): Array<WorkspaceFieldShowResponse> {
    const visible = displayableFields.filter((f) => isFieldVisible(f, 'list'))
    const hasAnyUserField = displayableFields.some((f) => !f.native)
    if (hasAnyUserField) return visible
    return formFields
  }
  const columnFields = computeColumnFields()

  if (!groupSlug || !group) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  if (status === 'pending') {
    return (
      <div className="flex items-center justify-center py-4">
        <Spinner />
      </div>
    )
  }

  return (
    <div
      data-slot="group-rows-data-table"
      data-testid="group-rows-table"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <FieldTitle className="ml-2">{resolveFieldLabel(field)}</FieldTitle>
        <div className="inline-flex items-center gap-2">
          {canManage && (
            <GroupFieldManagementSheet
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                />
              }
              table={table}
              groupSlug={groupSlug}
            >
              <GearIcon data-icon="inline-start" />
              <span>{m.rows_group_rows_data_table_manage_fields()}</span>
            </GroupFieldManagementSheet>
          )}
          <DisabledReason
            reason={
              field.multiple === false &&
              meta.total >= 1 &&
              m.rows_group_single_item()
            }
          >
            <GroupRowFormDialog
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={field.multiple === false && meta.total >= 1}
                />
              }
              tableSlug={tableSlug}
              rowId={rowId}
              groupSlug={groupSlug}
              groupFields={formFields}
              editItem={null}
            >
              <PlusIcon data-icon="inline-start" />
              <span>{m.rows_group_rows_data_table_add_item()}</span>
            </GroupRowFormDialog>
          </DisabledReason>
        </div>
      </div>

      <NestedRowsTable
        columnFields={columnFields}
        isEmpty={items.length === 0}
        empty={
          <DataTableEmpty
            title={m.rows_group_rows_data_table_no_item_found_add_first()}
          />
        }
      >
        {items.map((item) => (
          <GroupRowItem
            key={item._id}
            item={item}
            columnFields={columnFields}
            formFields={formFields}
            tableSlug={tableSlug}
            rowId={rowId}
            groupSlug={groupSlug}
          />
        ))}
      </NestedRowsTable>

      {field.multiple !== false && meta.total > 0 && (
        <DataTablePagination
          meta={meta}
          page={page}
          perPage={perPage}
          onPageChange={(nextPage) => setPage(nextPage)}
          onPerPageChange={(nextPerPage) => {
            setPerPage(nextPerPage)
            setPage(1)
          }}
        />
      )}
    </div>
  )
}

type GroupRowItemProps = {
  readonly item: WorkspaceRowShowResponse
  readonly columnFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly formFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly tableSlug: string
  readonly rowId: string
  readonly groupSlug: string
}

function GroupRowItem({
  item,
  columnFields,
  formFields,
  tableSlug,
  rowId,
  groupSlug,
}: GroupRowItemProps): React.JSX.Element {
  const edit = useTriggerDialog()

  return (
    <NestedRowsTableRow
      columnFields={columnFields}
      row={item}
      onClick={edit.open}
      actions={
        <>
          <GroupRowFormDialog
            handle={edit.handle}
            id={edit.triggerId}
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.rows_group_rows_data_table_edit_item()}
              />
            }
            tableSlug={tableSlug}
            rowId={rowId}
            groupSlug={groupSlug}
            groupFields={formFields}
            editItem={item}
          >
            <PencilIcon />
          </GroupRowFormDialog>
          <GroupRowDeleteDialog
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.rows_group_rows_data_table_delete_item()}
              />
            }
            tableSlug={tableSlug}
            rowId={rowId}
            groupSlug={groupSlug}
            itemId={item._id}
          >
            <TrashIcon />
          </GroupRowDeleteDialog>
        </>
      }
    />
  )
}
