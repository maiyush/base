import { arrayMove } from '@dnd-kit/helpers'
import type { DragEndEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldCreateRawMutation,
  useFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import {
  useTableRowUpdateMutation,
  useTableRowsReorderMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { settle } from '#/lib/detached'
import type { createDragDomOrigin } from '#/lib/dnd'
import { dragData, moveByStep, moveToSlot, transferItem } from '#/lib/dnd'
import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import { KANBAN_CARD, KANBAN_COLUMN } from '#/lib/kanban-helpers'
import type { FieldMap } from '#/lib/kanban-helpers'
import { buildFieldPermissions } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type {
  RowFieldGroupItem,
  RowPayload,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import type { KanbanColumns } from './kanban-board-columns'
import type { useRowListCache } from '../../-use-row-list-cache'

type UseKanbanBoardDragParams = {
  readonly tableSlug: string
  readonly table: WorkspaceTableShowResponse
  readonly data: Array<WorkspaceRowShowResponse>
  readonly fields: FieldMap
  readonly columns: KanbanColumns
  readonly columnOrder: Array<string>
  readonly setColumnOrder: (value: Array<string>) => void
  readonly orderedListOptions: Array<WorkspaceFieldDropdownResponse>
  readonly orderField: WorkspaceFieldShowResponse | undefined
  readonly orderFieldSlug: string | null
  readonly setOrderFieldSlug: (value: string | null) => void
  readonly rowList: ReturnType<typeof useRowListCache>
  readonly dragOrigin: ReturnType<typeof createDragDomOrigin>
  readonly setActiveDragCardId: (value: string | null) => void
}

type KanbanBoardDrag = {
  readonly handleDragEnd: (event: DragEndEvent) => Promise<void>
  readonly moveColumn: (columnId: string, step: -1 | 1) => void
  readonly moveCard: (
    rowId: string,
    columnId: string,
    index: number,
    step: -1 | 1,
  ) => void
}

/**
 * Everything the board persists when something moves: the manual order field, the
 * column order, the card position and the column switch, from the drag or from the
 * "move" click.
 */
export function useKanbanBoardDrag({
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
}: UseKanbanBoardDragParams): KanbanBoardDrag {
  // Only each mutation `mutateAsync` (stable): the whole object changes on
  // every render and would recreate the drag callbacks that use it.
  const { mutateAsync: updateRow } = useTableRowUpdateMutation()
  const { mutateAsync: reorderRows } = useTableRowsReorderMutation()
  const { mutateAsync: createField } = useFieldCreateRawMutation()
  const { mutateAsync: updateField } = useFieldUpdateMutation()
  // Opening the kanban and dragging a card are not authorization to change the table
  // structure: creating or locking a field requires the field permission, as on the screen.
  const permission = useTablePermission(table)
  const canCreateField = permission.can('CREATE_FIELD')
  const canUpdateField = permission.can('UPDATE_FIELD')
  const queryClient = useQueryClient()

  const ensureOrderField = async (): Promise<string | null> => {
    if (orderField?.slug) {
      if (!orderField.locked && canUpdateField) {
        try {
          await updateField({
            slug: tableSlug,
            fieldId: orderField._id,
            body: { ...orderField, locked: true },
          })
        } catch {
          toast.error(m.views_table_kanban_view_error_locking_order_field(), {
            description: m.views_table_kanban_view_could_not_lock_order_field(),
          })
        }
      }
      return orderField.slug
    }
    if (orderFieldSlug) return orderFieldSlug
    // Without the order field and without being able to create it, the drag reorders only on screen.
    if (!canCreateField) return null
    try {
      const response = await createField({
        slug: tableSlug,
        body: {
          name: m.views_kanban_order_field_name(),
          type: FIELD_TYPE.TEXT_SHORT,
          required: false,
          multiple: false,
          format: FIELD_FORMAT.INTEGER,
          showInFilter: false,
          permissions: buildFieldPermissions(false, false, false),
          defaultValue: null,
          locked: true,
          relationship: null,
          dropdown: [],
          category: [],
          group: null,
        },
      })
      setOrderFieldSlug(response.slug)

      await rowList.setRows((prev) =>
        prev.map((row) => ({ ...row, [response.slug]: null })),
      )

      return response.slug
    } catch {
      toast.error(m.views_table_kanban_view_error_preparing_sorting(), {
        description: m.views_table_kanban_view_could_not_create_order_field(),
      })
      return null
    }
  }

  // They return whether it saved: whoever dragged undoes the optimistic order on failure, otherwise
  // the screen kept an order the server does not have.
  const updateListDropdownOrder = async (
    nextOrder: Array<string>,
  ): Promise<boolean> => {
    if (!fields.list) return false
    const byId = new Map(
      fields.list.dropdown.map((opt) => [opt.id, opt] as const),
    )
    // `filter(Boolean)` does not narrow the type; the named predicate does —
    // and the typed payload now enforces it, which JSON.stringify hid.
    const nextDropdown = nextOrder
      .map((id) => byId.get(id))
      .filter((option): option is WorkspaceFieldDropdownResponse =>
        Boolean(option),
      )
    try {
      await updateField({
        slug: tableSlug,
        fieldId: fields.list._id,
        body: { ...fields.list, dropdown: nextDropdown },
      })
      return true
    } catch {
      toast.error(m.views_table_kanban_view_error_sorting_columns(), {
        description: m.views_table_kanban_view_could_not_save_new_order(),
      })
      return false
    }
  }

  /**
   * Persists the result of a drag in at most TWO requests: the positions
   * go together in a PATCH /rows/reorder, which saves only the order field, and the
   * column switch in its own PUT, because it changes a business field and needs
   * to fire script and notification.
   */
  const persistDragResult = async (payload: {
    orderSlug: string | null
    orderItems: Array<{ _id: string; order: number }>
    columnChange: { rowId: string; data: RowPayload } | null
  }): Promise<boolean> => {
    const requests: Array<Promise<unknown>> = []

    if (payload.columnChange) {
      requests.push(
        updateRow({
          slug: tableSlug,
          rowId: payload.columnChange.rowId,
          data: payload.columnChange.data,
        }),
      )
    }

    if (payload.orderSlug && payload.orderItems.length > 0) {
      requests.push(
        reorderRows({
          slug: tableSlug,
          field: payload.orderSlug,
          items: payload.orderItems,
        }),
      )
    }

    if (requests.length === 0) return true

    try {
      await Promise.all(requests)
      void invalidateResources(queryClient, [['rowLists', tableSlug]])
      return true
    } catch {
      toast.error(m.views_table_kanban_view_error_reordering_cards(), {
        description: m.views_table_kanban_view_could_not_save_new_order(),
      })
      return false
    }
  }

  // During the drag dnd kit reorders the DOM and source and target become the same
  // element: the new position comes from the sortable item `index`/`group`. Only
  // a drop on a column body (a target that is not a card) sends the card to its
  // end (_doc-lib/dnd-kit.md#react/guides/sortable-state-management).
  // The new column order, from the drag or the click "move". The `next`
  // comes from the render state, and the save stays outside the updater: a
  // `setState` updater must be pure, and StrictMode runs it twice -- with the
  // call inside, the PUT went out twice.
  const applyColumnOrder = async (
    next: Array<string> | null,
  ): Promise<void> => {
    if (!next) return
    const previous = columnOrder
    setColumnOrder(next)
    const saved = await updateListDropdownOrder(next)
    if (!saved) setColumnOrder(previous)
  }

  // The card in the new place, from the drag or the click "move": optimistic cache
  // and save of the column and of the order.
  const placeCard = async ({
    activeId,
    sourceColumn,
    targetColumn,
    toIndex,
  }: {
    readonly activeId: string
    readonly sourceColumn: string
    readonly targetColumn: string
    readonly toIndex: number
  }): Promise<void> => {
    if (toIndex < 0) return

    // The slug comes out already narrowed: the `await` and the closures below lose the
    // `fields.list` narrowing.
    if (!fields.list) return
    const listSlug = fields.list.slug

    const orderSlug = await ensureOrderField()

    const sourceRows = columns.byStatus[sourceColumn] ?? []
    // On the same column, `targetColumn` and `sourceColumn` are the same key.
    const targetRows = columns.byStatus[targetColumn] ?? []

    const sourceIds = sourceRows.map((row) => row._id)
    const targetIds = targetRows.map((row) => row._id)

    const fromIndex = sourceIds.indexOf(activeId)
    if (fromIndex === -1) return

    let nextSourceIds = sourceIds
    let nextTargetIds = targetIds

    if (sourceColumn === targetColumn) {
      nextSourceIds = arrayMove(
        sourceIds,
        fromIndex,
        Math.min(toIndex, sourceIds.length - 1),
      )
      nextTargetIds = nextSourceIds
    } else {
      const moved = transferItem(sourceIds, targetIds, activeId, toIndex)
      if (!moved) return
      nextSourceIds = moved.from
      nextTargetIds = moved.to
    }

    const rowById = new Map(data.map((row) => [row._id, row] as const))

    const orderItems: Array<{ _id: string; order: number }> = []
    let columnChange: {
      rowId: string
      data: RowFieldGroupItem
    } | null = null

    const applyOrder = (ids: Array<string>, columnId: string): void => {
      ids.forEach((id, index) => {
        const row = rowById.get(id)
        if (!row) return
        // true only for the card that actually changes column
        const isColumnChange = sourceColumn !== targetColumn && id === activeId
        if (isColumnChange) {
          columnChange = {
            rowId: id,
            data: { [listSlug]: [columnId] },
          }
        }
        if (orderSlug) {
          orderItems.push({ _id: id, order: index + 1 })
        }
        rowById.set(id, {
          ...row,
          ...(isColumnChange && { [listSlug]: [columnId] }),
          ...(orderSlug && { [orderSlug]: String(index + 1) }),
        })
      })
    }

    applyOrder(nextSourceIds, sourceColumn)
    if (sourceColumn !== targetColumn) {
      applyOrder(nextTargetIds, targetColumn)
    }

    // Query optimistic recipe on the listing cache: cancel, keep,
    // write and return the snapshot if the server rejects. There are two mutations
    // (column and order), which is why the snapshot stays here and not in an `onMutate`.
    const snapshot = await rowList.applyOptimistic((prev) =>
      prev.map((row) => rowById.get(row._id) ?? row),
    )

    const saved = await persistDragResult({
      orderSlug,
      orderItems,
      columnChange,
    })
    if (!saved) rowList.restore(snapshot)
  }

  const handleDragEnd = async (event: DragEndEvent): Promise<void> => {
    setActiveDragCardId(null)
    if (event.canceled) {
      dragOrigin.clear()
      return
    }
    // Before the cache changes: the drop leaves the card node in the target
    // column, and React would fail to remove it from the source one. A canceled
    // drag is put back by the sorting plugin itself.
    dragOrigin.restore()
    const { source, target } = event.operation
    if (!isSortable(source)) return

    if (source.type === KANBAN_COLUMN) {
      await applyColumnOrder(
        moveToSlot(
          columnOrder,
          orderedListOptions.map((opt) => opt.id),
          String(source.id),
          source.index,
        ),
      )
      return
    }

    if (source.type !== KANBAN_CARD) return
    if (source.initialGroup === undefined || source.group === undefined) {
      return
    }
    const sourceColumn = String(source.initialGroup)
    let targetColumn = String(source.group)
    let toIndex = source.index
    const bodyColumn = dragData(target, 'columnId')
    if (bodyColumn !== undefined) {
      targetColumn = bodyColumn
      toIndex = Number.POSITIVE_INFINITY
    }
    if (sourceColumn === targetColumn && toIndex === source.initialIndex) {
      return
    }
    await placeCard({
      activeId: String(source.id),
      sourceColumn,
      targetColumn,
      toIndex,
    })
  }

  // "Move" by click, the single-pointer alternative to dragging: the column one
  // position on the board, the card one position within its column.
  const moveColumn = (columnId: string, step: -1 | 1): void => {
    settle(
      applyColumnOrder(
        moveByStep(
          columnOrder,
          orderedListOptions.map((opt) => opt.id),
          columnId,
          step,
        ),
      ),
    )
  }
  const moveCard = (
    rowId: string,
    columnId: string,
    index: number,
    step: -1 | 1,
  ): void => {
    settle(
      placeCard({
        activeId: rowId,
        sourceColumn: columnId,
        targetColumn: columnId,
        toIndex: index + step,
      }),
    )
  }

  return { handleDragEnd, moveColumn, moveCard }
}
