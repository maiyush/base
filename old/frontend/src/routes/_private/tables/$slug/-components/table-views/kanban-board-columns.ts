import { compareRowsByField, getFieldBySlug } from '#/lib/kanban-helpers'
import type { FieldMap } from '#/lib/kanban-helpers'
import { readIds, readNumber } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { TransferTarget } from '../kanban'

export type KanbanColumns = {
  readonly byStatus: Record<string, Array<WorkspaceRowShowResponse>>
  readonly unassigned: Array<WorkspaceRowShowResponse>
}

type KanbanBoardColumnsInput = {
  readonly data: Array<WorkspaceRowShowResponse>
  readonly fields: FieldMap
  readonly activeFields: Array<WorkspaceFieldShowResponse>
  readonly orderedListOptions: Array<WorkspaceFieldDropdownResponse>
  readonly orderFieldSlug: string | null
  readonly transferFrom: string | null
}

type KanbanTransfer = {
  readonly source: TransferTarget | null
  readonly targets: Array<TransferTarget>
}

/**
 * Pure computation (no React hook inside): the board columns from the rows,
 * as a class with a static method like the other pure helpers (`typescript.md` §6).
 */
export class KanbanBoardColumns {
  /**
   * The cards of each column (by list, sorted by the list sort field or by the manual
   * order), the loose ones, and the source/targets of the transfer dialog.
   */
  static of({
    data,
    fields,
    activeFields,
    orderedListOptions,
    orderFieldSlug,
    transferFrom,
  }: KanbanBoardColumnsInput): {
    readonly columns: KanbanColumns
    readonly transfer: KanbanTransfer
  } {
    const byStatus: Record<string, Array<WorkspaceRowShowResponse>> = {}
    orderedListOptions.forEach((opt) => {
      byStatus[opt.id] = []
    })
    const unassigned: Array<WorkspaceRowShowResponse> = []
    const rowOrderIndex = new Map(data.map((row, index) => [row._id, index]))
    data.forEach((row) => {
      let raw: WorkspaceRowFieldValueResponse = null
      if (fields.list) raw = row[fields.list.slug]
      const [value] = readIds(raw)
      let column: Array<WorkspaceRowShowResponse> | undefined
      if (value) column = byStatus[value]
      if (column) {
        column.push(row)
      } else {
        unassigned.push(row)
      }
    })
    const optionById = new Map(
      orderedListOptions.map((opt) => [opt.id, opt] as const),
    )
    const sortByManualOrder = (rows: Array<WorkspaceRowShowResponse>): void => {
      if (!orderFieldSlug) return
      rows.sort((a, b) => {
        const aOrder = readNumber(a[orderFieldSlug])
        const bOrder = readNumber(b[orderFieldSlug])
        if (aOrder === null && bOrder === null) {
          return (
            (rowOrderIndex.get(a._id) ?? 0) - (rowOrderIndex.get(b._id) ?? 0)
          )
        }
        if (aOrder === null) return 1
        if (bOrder === null) return -1
        return aOrder - bOrder
      })
    }
    Object.entries(byStatus).forEach(([key, statusRows]) => {
      const option = optionById.get(key)
      const sortField = option?.sortField
      // Sorting by a field configured on the list takes priority over the manual
      // drag-drop order. If the configured field was removed, falls back to the manual
      // order.
      if (sortField) {
        const field = getFieldBySlug(activeFields, sortField)
        if (field) {
          let direction: 'asc' | 'desc' = 'asc'
          if (option?.sortDirection === 'desc') direction = 'desc'
          statusRows.sort((a, b) => compareRowsByField(a, b, field, direction))
          return
        }
      }
      sortByManualOrder(statusRows)
    })
    const columns = {
      byStatus,
      unassigned,
    }

    /**
     * The source column and the possible targets of the transfer dialog.
     *
     * The counts come from `columns`, which the screen already computed — there is no second
     * query just for the dialog box, and the number the user sees before
     * confirming is the same that is on the board behind it.
     */
    function computeTransfer(): KanbanTransfer {
      if (!transferFrom) return { source: null, targets: [] }

      const option = orderedListOptions.find((opt) => opt.id === transferFrom)
      if (!option) return { source: null, targets: [] }

      const toTransferColumn = (
        opt: WorkspaceFieldDropdownResponse,
      ): TransferTarget => ({
        id: opt.id,
        label: opt.label,
        color: opt.color ?? null,
        count: columns.byStatus[opt.id]?.length ?? 0,
      })
      const targets = orderedListOptions
        .filter((opt) => opt.id !== transferFrom)
        .map(toTransferColumn)

      return {
        source: toTransferColumn(option),
        targets: [
          ...targets,
          {
            id: null,
            label: m.views_no_list(),
            color: null,
            count: columns.unassigned.length,
          },
        ],
      }
    }

    return { columns, transfer: computeTransfer() }
  }
}
