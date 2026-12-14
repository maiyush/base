import { DragDropProvider, DragOverlay } from '@dnd-kit/react'
import { KanbanIcon, PlusIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  useOpenOnRequest,
  useRequestedTarget,
} from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { detached } from '#/lib/detached'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { DND_PLUGINS, createDragDomOrigin, dndSensors } from '#/lib/dnd'
import { FIELD_TYPE, TABLE_PERMISSION } from '#/lib/entity'
import {
  KANBAN_CARD,
  ORDER_FIELD_SLUG,
  SORTABLE_FIELD_TYPES,
  TEMPLATE_FIELD_SLUGS,
  buildListFieldPayload,
  mergeColumnOrder,
  resolveKanbanFieldMap,
} from '#/lib/kanban-helpers'
import type { FieldMap, KanbanEditTarget } from '#/lib/kanban-helpers'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldDropdownResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { useBoardSync } from '../../-use-board-sync'
import { useDeepLinkRow } from '../../-use-deep-link-row'
import { useRowListCache } from '../../-use-row-list-cache'
import {
  KanbanAddListDialog,
  KanbanCard,
  KanbanColumn,
  KanbanCreateCardDialog,
  KanbanRowDialog,
  KanbanSortableCard,
  KanbanTransferDialog,
  KanbanUnassignedColumn,
} from '../kanban'
import { KanbanBoardColumns } from './kanban-board-columns'
import { useKanbanBoardDrag } from './use-kanban-board-drag'
import { useKanbanCreateCard } from './use-kanban-create-card'
import { useKanbanListOptions } from './use-kanban-list-options'
import type { StatefulTableViewProps } from './view-props'

// The distance is what separates "I clicked" from "I dragged" on the column; the card has its
// own sensors (`kanban-card.tsx`). At module level: a new function on every
// render would reconfigure the sensors.
const KANBAN_SENSORS = dndSensors(10)

// Stable empty: without `dropdown`, a new `?? []` on every render would make the
// `columnOrder` adjustment (which compares the reference) never stop.
const NO_LIST_OPTIONS: Array<WorkspaceFieldDropdownResponse> = []

export function TableKanbanView({
  data,
  headers,
  tableSlug,
  table,
  listParams,
}: StatefulTableViewProps): React.JSX.Element {
  const rowList = useRowListCache(tableSlug, listParams)

  const queryClient = useQueryClient()
  const currentUserId = useSession().user?._id ?? ''
  const [activeRow, setActiveRow] =
    React.useState<WorkspaceRowShowResponse | null>(null)
  const [dragOrigin] = React.useState(createDragDomOrigin)
  const activeRowId = activeRow?._id ?? null
  const [rowNonce, setRowNonce] = React.useState(0)
  const transferRequest = useRequestedTarget<string, DialogHandle>(
    createDialogHandle,
  )
  const transferFrom = transferRequest.target?.item ?? null

  const [rowHandle] = React.useState(createDialogHandle)
  const [activeDragCardId, setActiveDragCardId] = React.useState<string | null>(
    null,
  )
  const [rowEditTarget, setRowEditTarget] =
    React.useState<KanbanEditTarget | null>(null)
  useBoardSync(tableSlug, listParams, activeDragCardId !== null)

  const fields: FieldMap = resolveKanbanFieldMap(headers)
  // The lists are the options of the list field: adding, renaming, colouring and moving
  // them is a field update (PUT /fields, UPDATE_FIELD). A locked field refuses it
  // (403 FIELD_LOCKED), and so does a member without the permission: the controls
  // stayed on screen for them and ended in a 403 (PERM-07, F-PERM-155).
  const permission = useTablePermission(table)
  const listEditable =
    !fields.list?.locked && permission.can(TABLE_PERMISSION.UPDATE_FIELD)

  // The listing brings only what the CARD draws (`?fields=` in index.lazy.tsx). The
  // card content — description, tasks, comments, extra fields — arrives
  // through this on-demand fetch, when the card is opened. Until it comes back,
  // the dialog uses the list partial row and resets the forms on switch.
  const activeRowDetail = useQuery(
    rowQueryOptions(tableSlug, activeRowId ?? ''),
  )
  let dialogRow = activeRow
  if (activeRowDetail.data && activeRowDetail.data._id === activeRowId) {
    dialogRow = activeRowDetail.data
  }

  const listOptions = fields.list?.dropdown ?? NO_LIST_OPTIONS
  const orderField = headers.find(
    (field) => !field.trashed && field.slug === ORDER_FIELD_SLUG,
  )
  const [orderFieldSlug, setOrderFieldSlug] = React.useState<string | null>(
    orderField?.slug ?? null,
  )

  const [columnOrder, setColumnOrder] = React.useState<Array<string>>(
    listOptions.map((opt) => opt.id),
  )

  const [seenListOptions, setSeenListOptions] = React.useState(listOptions)
  if (seenListOptions !== listOptions) {
    setSeenListOptions(listOptions)
    setColumnOrder((prev) => mergeColumnOrder(prev, listOptions))
  }

  const [seenOrderSlug, setSeenOrderSlug] = React.useState(orderField?.slug)
  if (seenOrderSlug !== orderField?.slug) {
    setSeenOrderSlug(orderField?.slug)
    setOrderFieldSlug(orderField?.slug ?? null)
  }

  const listOptionById = new Map(
    listOptions.map((opt) => [opt.id, opt] as const),
  )
  const orderedListOptions = columnOrder
    .map((id) => listOptionById.get(id))
    .filter((opt): opt is (typeof listOptions)[number] => opt !== undefined)

  const activeFields = headers.filter(
    (field) => !field.trashed && !field.native,
  )
  // Fields available to sort the cards of a list (excludes the list field
  // and the Kanban internal manual order field).
  const sortFieldOptions = activeFields
    .filter(
      (field) =>
        field.slug !== ORDER_FIELD_SLUG &&
        field.slug !== fields.list?.slug &&
        SORTABLE_FIELD_TYPES.has(field.type),
    )
    .map((field) => ({ label: field.name, value: field.slug }))
  // `form` context: this mounts the **create** card dialog, so what rules
  // is the Gerenciar campos "formularios" tab, not the details one.

  const createDialogExtraFields = sortFieldsFor(
    table,
    'form',
    table.fields.filter(
      (field) =>
        !field.trashed &&
        !field.native &&
        !TEMPLATE_FIELD_SLUGS.has(field.slug) &&
        field.slug !== fields.attachments?.slug &&
        field.slug !== ORDER_FIELD_SLUG &&
        field.type !== FIELD_TYPE.REACTION &&
        field.type !== FIELD_TYPE.EVALUATION,
    ),
  )

  const { addListOption, updateListOption, onValidAddList } =
    useKanbanListOptions({ tableSlug, fields })

  const { columns, transfer } = KanbanBoardColumns.of({
    data,
    fields,
    activeFields,
    orderedListOptions,
    orderFieldSlug,
    transferFrom,
  })

  // The open card follows the row version that is on the board.
  const [seenBoard, setSeenBoard] = React.useState({
    rows: data,
    rowId: activeRowId,
  })
  if (seenBoard.rows !== data || seenBoard.rowId !== activeRowId) {
    setSeenBoard({ rows: data, rowId: activeRowId })
    const updated = data.find((row) => row._id === activeRowId)
    if (activeRowId && updated) setActiveRow(updated)
  }

  // Single path for opening the card: selects the row and increments the nonce,
  // which is what fires the click on the dialog trigger. Whoever only does
  // `setActiveRow` mounts the dialog and never opens it.
  const openRow = (
    row: WorkspaceRowShowResponse,
    editTarget: KanbanEditTarget | null,
  ): void => {
    setActiveRow(row)
    setRowEditTarget(editTarget)
    setRowNonce((value) => value + 1)
  }

  // Deep link: ?rowId=... opens the card automatically.
  useDeepLinkRow(data, (row) => openRow(row, null))

  const {
    createColumnId,
    createCardHandle,
    createCardDefaultValues,
    createColumnOption,
    isCreating,
    openCreateCard,
    onValidCreate,
  } = useKanbanCreateCard({
    tableSlug,
    fields,
    activeFields,
    orderedListOptions,
    orderFieldSlug,
    columns,
    currentUserId,
    rowList,
  })
  const activeDragCard = data.find((row) => row._id === activeDragCardId)

  const handleRowDuplicated = (createdRow: WorkspaceRowShowResponse): void => {
    void rowList.setRows((prev) => [...prev, createdRow])
    // `setActiveRow` and not `openRow` on purpose: duplicating happens with the
    // dialog already open, and only swaps the displayed record. Incrementing the nonce
    // here would click the trigger again over the open dialog.
    setActiveRow(createdRow)
    void invalidateResources(queryClient, [['rowLists', tableSlug]])
  }

  const handleRowUpdated = (row: WorkspaceRowShowResponse): void => {
    setActiveRow(row)
    // `setActiveRow` alone does not hold: the next render gives precedence to
    // `activeRowDetail.data`, and the `data` effect reseeds the listing
    // **partial** row. Without invalidating the detail, what the PUT just
    // saved vanishes for up to `staleTime` (60s) -- that is how a new comment
    // vanished right after being sent.
    // The board card comes from the listing: a new attachment, title and list only
    // reached it with F5. The saved row goes into every list right away; the
    // invalidation then reconciles with the server.
    void rowList.replaceInAllLists(row)
    void invalidateResources(queryClient, [
      ['row', tableSlug, row._id],
      ['rowLists', tableSlug],
    ])
  }

  const handleRowDeleted = (rowId: string): void => {
    void rowList.setRows((prev) => prev.filter((row) => row._id !== rowId))
    setActiveRow((prev) => {
      if (prev && prev._id === rowId) return null
      return prev
    })
    void invalidateResources(queryClient, [['rowLists', tableSlug]])
  }

  useOpenOnRequest({ nonce: rowNonce }, rowHandle)

  const { handleDragEnd, moveColumn, moveCard } = useKanbanBoardDrag({
    tableSlug,
    table,
    data,
    fields,
    columns,
    columnOrder,
    setColumnOrder,
    orderedListOptions,
    orderField,
    orderFieldSlug,
    setOrderFieldSlug,
    rowList,
    dragOrigin,
    setActiveDragCardId,
  })

  // A board without a list and without a loose card: the columns draw nothing and the screen
  // was left with just the new list button, without saying why it was empty.
  const isBoardEmpty =
    orderedListOptions.length === 0 && columns.unassigned.length === 0

  return (
    <DragDropProvider
      plugins={DND_PLUGINS}
      sensors={KANBAN_SENSORS}
      onDragStart={(event) => {
        const { source } = event.operation
        if (source?.type !== KANBAN_CARD) return
        dragOrigin.capture(source.element)
        setActiveDragCardId(String(source.id))
      }}
      onDragEnd={detached(handleDragEnd)}
    >
      <div
        // On mobile each column snaps on scroll (proximity: the dnd-kit drag
        // stays free to scroll between columns).
        className="flex gap-4 h-full overflow-x-auto p-2 max-md:snap-x max-md:snap-proximity max-md:scroll-px-2"
        data-testid="table-kanban-view"
      >
        {orderedListOptions.map((option, columnIndex) => {
          // `byStatus` has one list per `orderedListOptions` option.
          const columnRows = columns.byStatus[option.id]
          if (!columnRows) return null
          return (
            <KanbanColumn
              key={option.id}
              option={option}
              index={columnIndex}
              columnCount={orderedListOptions.length}
              onMove={(step) => moveColumn(option.id, step)}
              count={columnRows.length}
              sortFieldOptions={sortFieldOptions}
              isUpdating={updateListOption.status === 'pending'}
              locked={!listEditable}
              onTransfer={transferRequest.request}
              onUpdate={(optionId, update) => {
                if (!fields.list) return

                updateListOption.mutate({
                  slug: tableSlug,
                  fieldId: fields.list._id,
                  body: buildListFieldPayload(
                    fields.list,
                    fields.list.dropdown.map((opt) => {
                      if (opt.id !== optionId) return opt
                      return { ...opt, ...update }
                    }),
                  ),
                })
              }}
            >
              {columnRows.length === 0 && (
                <Empty
                  data-testid="kanban-column-empty"
                  className="gap-1 border border-dashed p-4"
                >
                  <EmptyHeader>
                    <EmptyTitle className="text-muted-foreground font-normal">
                      {m.views_table_kanban_view_no_card_list()}
                    </EmptyTitle>
                  </EmptyHeader>
                </Empty>
              )}
              {columnRows.map((row, rowIndex) => (
                <KanbanSortableCard
                  key={row._id}
                  row={row}
                  fields={fields}
                  columnId={option.id}
                  index={rowIndex}
                  count={columnRows.length}
                  onMove={(step) =>
                    moveCard(row._id, option.id, rowIndex, step)
                  }
                  onClick={() => openRow(row, null)}
                  onFieldClick={(field) => openRow(row, field)}
                />
              ))}
              <Button
                type="button"
                variant="ghost"
                className="w-full justify-start text-muted-foreground cursor-pointer"
                onClick={() => openCreateCard(option.id)}
              >
                <PlusIcon data-icon="inline-start" />
                <span>{m.views_table_kanban_view_add_card()}</span>
              </Button>
            </KanbanColumn>
          )
        })}

        {isBoardEmpty && (
          <Empty
            data-testid="kanban-board-empty"
            className="border border-dashed"
          >
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KanbanIcon />
              </EmptyMedia>
              <EmptyTitle className="text-base">
                {m.views_table_kanban_view_no_list_board()}
              </EmptyTitle>
              <EmptyDescription>
                {m.views_table_kanban_view_create_list_start_organizing_cards()}
              </EmptyDescription>
            </EmptyHeader>
            {listEditable && (
              <EmptyContent>
                <KanbanAddListDialog
                  onValid={onValidAddList}
                  isSubmitting={addListOption.status === 'pending'}
                  disabled={!fields.list}
                  render={
                    <Button
                      type="button"
                      className="cursor-pointer"
                    />
                  }
                >
                  <PlusIcon data-icon="inline-start" />
                  <span>{m.views_table_kanban_view_add_list()}</span>
                </KanbanAddListDialog>
              </EmptyContent>
            )}
          </Empty>
        )}

        <KanbanUnassignedColumn
          rows={columns.unassigned}
          fields={fields}
          onSelectRow={(row) => openRow(row, null)}
          onFieldClick={(row, field) => openRow(row, field)}
        />

        {/* The API rejects a new option on a locked list (403 FIELD_LOCKED) and
            for whoever cannot update fields. */}
        {listEditable && !isBoardEmpty && (
          <section className="w-72 shrink-0 rounded-xl border border-dashed bg-muted/10 p-4 flex items-center justify-center">
            <KanbanAddListDialog
              onValid={onValidAddList}
              isSubmitting={addListOption.status === 'pending'}
              disabled={!fields.list}
              render={
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer"
                />
              }
            >
              <PlusIcon data-icon="inline-start" />
              <span>{m.views_table_kanban_view_add_another_list()}</span>
            </KanbanAddListDialog>
          </section>
        )}

        <KanbanRowDialog
          handle={rowHandle}
          row={dialogRow}
          onRowUpdated={handleRowUpdated}
          onRowDuplicated={handleRowDuplicated}
          onRowDeleted={handleRowDeleted}
          tableSlug={tableSlug}
          table={table}
          fields={fields}
          initialEditTarget={rowEditTarget}
        />

        <KanbanTransferDialog
          key={transferRequest.target?.nonce ?? 0}
          handle={transferRequest.handle}
          tableSlug={tableSlug}
          source={transfer.source}
          targets={transfer.targets}
        />

        <KanbanCreateCardDialog
          key={createColumnId ?? 'create-card'}
          handle={createCardHandle}
          defaultValues={createCardDefaultValues}
          onValid={onValidCreate}
          fields={fields}
          extraFields={createDialogExtraFields}
          tableSlug={tableSlug}
          createColumnOption={createColumnOption}
          isSubmitting={isCreating}
        />
      </div>
      {/* Only the card gets a preview; the dragged column is itself. */}
      <DragOverlay disabled={!activeDragCard}>
        {activeDragCard && (
          <div className="w-68">
            <KanbanCard
              row={activeDragCard}
              fields={fields}
              onClick={() => {}}
            />
          </div>
        )}
      </DragOverlay>
    </DragDropProvider>
  )
}
