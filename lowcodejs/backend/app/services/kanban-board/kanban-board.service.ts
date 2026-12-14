import { FIELD_TYPE, RowValues } from '@lowcodejs/shared'
import type { Field, Row, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

/**
 * Where a row without a position goes in the ordering: `last` leaves the two unordered ones
 * tied at the end; `max` treats the absence as `Number.MAX_SAFE_INTEGER`
 * (the MCP `card_move`).
 */
export type KanbanNullOrder = 'last' | 'max'

/**
 * The Kanban board rules the backend needs to read the same way as the
 * frontend (`lib/kanban-helpers.ts`): which field is the column, what the position
 * of a card is and how to sort them. `bulk-move-list` and the MCP tools
 * each had their own copy.
 */
@Service()
export default class KanbanBoardService {
  /**
   * The field that defines the columns: `lista` (dropdown) by template
   * convention, otherwise the first live dropdown. Diverging from the frontend rule
   * would make the operation touch a field different from the one the user sees.
   */
  listField(table: Table): Field | undefined {
    const alive = (table.fields ?? []).filter((field) => !field.trashed)
    const byConvention = alive.find(
      (field) => field.slug === 'lista' && field.type === FIELD_TYPE.DROPDOWN,
    )

    if (byConvention) return byConvention

    return alive.find((field) => field.type === FIELD_TYPE.DROPDOWN)
  }

  /**
   * The card position in the `slug` field, or `null` without a field, without a value or with a
   * value that is not a number. The order field is TEXT_SHORT/INTEGER: it arrives as
   * text.
   */
  orderOf(row: Row, slug: string | null): number | null {
    if (!slug) return null

    const raw = row[slug]
    const number = RowValues.numberOrNull(raw)
    if (number !== null) return number
    const text = RowValues.filledText(raw)
    if (text === null) return null

    const parsed = Number(text)
    if (Number.isNaN(parsed)) return null

    return parsed
  }

  /** Comparator by position in the `slug` field (see `KanbanNullOrder`). */
  compareByOrder(
    slug: string | null,
    nulls: KanbanNullOrder,
  ): (a: Row, b: Row) => number {
    if (nulls === 'max') {
      return (a, b) =>
        (this.orderOf(a, slug) ?? Number.MAX_SAFE_INTEGER) -
        (this.orderOf(b, slug) ?? Number.MAX_SAFE_INTEGER)
    }

    return (a, b) => {
      const left = this.orderOf(a, slug)
      const right = this.orderOf(b, slug)
      if (left === null && right === null) return 0
      if (left === null) return 1
      if (right === null) return -1
      return left - right
    }
  }
}
