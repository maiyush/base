import type {
  Either,
  Merge,
  RowRequesterSignals,
  Table,
} from '@lowcodejs/shared'
import { left, right, VIEW_ORDER_FIELD_SLUGS } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TableRepository } from '#repositories/table/table.repository'
import RowService from '#services/row/row.service'
import type { RowReorderItem } from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/** The positions to write in the `field` order field of the `slug` table. */
export type RowReorderInput = Merge<
  {
    readonly slug: string
    readonly field: string
    readonly items: RowReorderItem[]
  },
  RowRequesterSignals
>

/** Why the reordering did not happen. A fact, not an HTTP response. */
export const ROW_REORDER_FAILURE = {
  /** The `slug` table does not exist or is in the trash. */
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
  /** The `field` field does not exist on the table, or is in the trash. */
  FIELD_NOT_FOUND: 'FIELD_NOT_FOUND',
  /** The field exists, but is not an order field managed by the view. */
  FIELD_NOT_REORDERABLE: 'FIELD_NOT_REORDERABLE',
} as const

export type RowReorderFailure =
  | { readonly code: typeof ROW_REORDER_FAILURE.TABLE_NOT_FOUND }
  | { readonly code: typeof ROW_REORDER_FAILURE.FIELD_NOT_FOUND }
  | { readonly code: typeof ROW_REORDER_FAILURE.FIELD_NOT_REORDERABLE }

/**
 * Writes only the position of several rows in a single database round trip.
 *
 * It exists because dragging ONE card in the kanban rewrote the order of ALL the cards
 * in the column, one PUT /rows/:id per card. Each PUT carries the full
 * edit path (guard, payload validation, beforeSave script, notifications and
 * populate of the whole row in the response). None of that applies to changing position.
 * The column change still goes through the edit: it changes a business field and
 * needs to fire script and notification.
 *
 * It lives here because the row `reorder` route and the MCP `card_move` tool
 * do the same write, and before the MCP injected the route use-case (feature
 * importing feature). Returns the refusal reason; the translation lives in
 * `features/_shared.row-reorder`.
 */
@Service()
export default class RowReorderService {
  constructor(
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
  ) {}

  /**
   * The target field needs to be a view order field
   * (`VIEW_ORDER_FIELD_SLUGS`), `locked` and not native. `locked` alone was not enough:
   * the natives (`creator`, `status`, `trashedAt`, `_id`) are `locked`, and the shortcut
   * wrote to them without validation -- swapping the row creator, taking it out of the trash.
   */
  async reorder(
    input: RowReorderInput,
  ): Promise<Either<RowReorderFailure, number>> {
    const table = await this.tables.activeDetailBySlug(input.slug)

    if (!table) return left({ code: ROW_REORDER_FAILURE.TABLE_NOT_FOUND })

    const field = table.fields?.find(
      (item) => item.slug === input.field && !item.trashed,
    )

    if (!field) return left({ code: ROW_REORDER_FAILURE.FIELD_NOT_FOUND })

    const isViewOrderField =
      VIEW_ORDER_FIELD_SLUGS.includes(field.slug) &&
      field.locked &&
      !field.native

    if (!isViewOrderField) {
      return left({ code: ROW_REORDER_FAILURE.FIELD_NOT_REORDERABLE })
    }

    const allowed = await this.filterWritableItems(input, table)

    if (allowed.length === 0) return right(0)

    let creatorId: string | undefined
    if (input.__ownOnly) creatorId = input.actorUserId

    return right(
      await this.rowService.reorder({
        table,
        fieldSlug: field.slug,
        items: allowed,
        ...(creatorId && { creatorId }),
      }),
    )
  }

  /**
   * Discards the items whose rows the requester cannot write. Reads the rows in
   * a single query without populate — the guard only evaluates scalars (creator,
   * createdAt, validity window, visibility).
   */
  private async filterWritableItems(
    input: RowReorderInput,
    table: Table,
  ): Promise<RowReorderItem[]> {
    const ctx = await this.rowAccessGuard.resolveContext(input.actorUserId)
    if (ctx.isPrivileged) return input.items

    const ids = input.items.map((item) => item._id)
    const rows = await this.rowService.findManyByIds(table, ids)
    const writable = await this.rowAccessGuard.filterWritableRows({
      table,
      rows,
      ctx,
      operation: 'update',
    })
    const allowedIds = new Set(writable.map((row) => row._id))

    return input.items.filter((item) => allowedIds.has(item._id))
  }
}
