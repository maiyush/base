import { left, right, KANBAN_ORDER_FIELD_SLUG } from '@lowcodejs/shared'
import type { Either, Field, Row, Table, QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowBulkMoveListPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import KanbanBoardService from '#services/kanban-board/kanban-board.service'
import RowService from '#services/row/row.service'
import type { RowMoveListItem } from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/**
 * Ceiling per call.
 *
 * It is not disguised pagination: `remaining` comes back in the response and the screen says how many
 * were left. A column with more than a thousand cards is a case rare enough not to
 * be worth a cursor, and a `bulkWrite` without a ceiling would be a cheap way to hold the
 * database.
 */
const MAX_PER_CALL = 1000

type Result = {
  moved: number
  /** Visible at the source but not writable by the requester. */
  skipped: number
  /** Left out because of the ceiling of this call. */
  remaining: number
}

type Response = Either<HTTPException, Result>

/**
 * Moves **all** the cards of one column to another, at once.
 *
 * ## What this path deliberately does not do
 *
 * **It does not run `beforeSave` nor `afterSave`.** The Kanban template sends an e-mail on
 * each change of `lista`; transferring a column of 40 cards through the normal path
 * would fire 40 e-mails to the same people. It was a product decision, and the screen
 * warns before confirming.
 *
 * **It does not reindex the source.** After the transfer the source column is
 * empty from the point of view of whoever transferred; and rewriting the order of cards
 * the requester cannot see would be writing on what they do not see. Those
 * left (by the guard) keep the position they had.
 *
 * ## What it keeps doing
 *
 * Reading the source goes through `composeListQuery`, and each row goes through
 * `composeWriteDecision`: the batch reaches exactly the rows the requester
 * would reach one by one. The denied ones become `skipped`, and not an error — whoever asked
 * does not need to know they exist.
 */
@Service()
export default class WorkspaceRowBulkMoveListUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly kanban: KanbanBoardService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The order field, **only** if it is the board's and is `locked`.
   *
   * `locked` is what separates "a field managed by the view" from "a business
   * field": it is the same guard as `reorder`, and without it this path would become a
   * write without validation on any TEXT_SHORT of the table.
   *
   * No field slug comes from the client: with `orderFieldSlug` in the body,
   * `"trashed"` received `"1"`, `"2"`… (the cards vanished) and `"creator"`
   * rewrote the authorship the guards themselves depend on.
   */
  private orderField(table: Table): Field | null {
    const found = (table.fields ?? []).find(
      (field) =>
        !field.trashed &&
        field.slug === KANBAN_ORDER_FIELD_SLUG &&
        field.locked === true,
    )

    return found ?? null
  }

  /** The filter of a column. `null` = the cards that are in no column at all. */
  private columnQuery(slug: string, column: string | null): QueryFilter {
    if (column === null) {
      return {
        $or: [{ [slug]: { $exists: false } }, { [slug]: null }, { [slug]: [] }],
      }
    }

    return { [slug]: column }
  }

  async execute(payload: WorkspaceRowBulkMoveListPayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      // The same column rule as the board (`frontend/src/lib/kanban-helpers.ts`):
      // diverging from it would make the transfer operate on another field.
      const list = this.kanban.listField(table)

      if (!list) {
        return left(
          HTTPException.NotFound(
            t('row.board_list_field_not_found'),
            'FIELD_NOT_FOUND',
          ),
        )
      }

      const known = new Set((list.dropdown ?? []).map((option) => option.id))

      if (payload.from !== null && !known.has(payload.from)) {
        return left(
          HTTPException.BadRequest(
            t('row.board_source_column_not_found'),
            'INVALID_PARAMETERS',
          ),
        )
      }

      if (payload.to !== null && !known.has(payload.to)) {
        return left(
          HTTPException.BadRequest(
            t('row.board_target_column_not_found'),
            'INVALID_PARAMETERS',
          ),
        )
      }

      if (payload.from === payload.to) {
        return left(
          HTTPException.BadRequest(
            t('row.board_same_column'),
            'INVALID_PARAMETERS',
          ),
        )
      }

      const order = this.orderField(table)
      const orderSlug = order?.slug ?? null
      const ctx = await this.rowAccessGuard.resolveContext(payload.actor?.id)
      const tableId = table._id.toString()

      const source = await this.rowService.findMany({
        table,
        skip: 0,
        // One more than the ceiling: that is how one knows something was left, without an extra
        // count that would count what the guard already hid.
        limit: MAX_PER_CALL + 1,
        guardQuery: await this.rowAccessGuard.composeListQuery(
          tableId,
          this.columnQuery(list.slug, payload.from),
          ctx,
          table,
        ),
      })

      let remaining = 0
      let batch = source
      if (source.length > MAX_PER_CALL) {
        remaining = source.length - MAX_PER_CALL
        batch = source.slice(0, MAX_PER_CALL)
      }

      const writable = await this.rowAccessGuard.filterWritableRows({
        table,
        rows: batch,
        ctx,
        operation: 'update',
      })

      const skipped = batch.length - writable.length

      if (writable.length === 0) {
        return right({ moved: 0, skipped, remaining })
      }

      const items = await this.buildItems(
        table,
        list.slug,
        orderSlug,
        payload.to,
        writable,
        ctx,
        tableId,
      )

      let creatorId: string | undefined
      if (payload.__ownOnly) creatorId = payload.actor?.id

      let listValue: string[] = []
      if (payload.to !== null) listValue = [payload.to]

      const moved = await this.rowService.moveList({
        table,
        listFieldSlug: list.slug,
        listValue,
        orderFieldSlug: orderSlug,
        items,
        ...(creatorId && { creatorId }),
      })

      return right({ moved, skipped, remaining })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > bulk-move-list][error]')

      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_BULK_MOVE_LIST_ERROR',
        ),
      )
    }
  }

  /**
   * The arriving cards go in **after** those already at the destination,
   * preserving among themselves the relative order they had at the source.
   *
   * The destination is read **with** the guards, and not without: reading what the requester
   * cannot see just to compute a number would leak the existence of those rows
   * through the resulting position. The price is that a row invisible at the destination may
   * end up sharing a position with one that arrived — a sort tie-break,
   * not an access failure.
   */
  private async buildItems(
    table: Table,
    listSlug: string,
    orderSlug: string | null,
    to: string | null,
    rows: Row[],
    ctx: Awaited<ReturnType<RowAccessGuardService['resolveContext']>>,
    tableId: string,
  ): Promise<RowMoveListItem[]> {
    if (!orderSlug) {
      return rows.map((row) => ({ _id: String(row._id), order: null }))
    }

    const destination = await this.rowService.findMany({
      table,
      skip: 0,
      limit: MAX_PER_CALL,
      guardQuery: await this.rowAccessGuard.composeListQuery(
        tableId,
        this.columnQuery(listSlug, to),
        ctx,
        table,
      ),
    })

    let base = 0
    for (const row of destination) {
      const value = this.kanban.orderOf(row, orderSlug)
      if (value !== null && value > base) base = value
    }

    const ordered = [...rows].sort(
      this.kanban.compareByOrder(orderSlug, 'last'),
    )

    return ordered.map((row, index) => ({
      _id: String(row._id),
      order: base + index + 1,
    }))
  }
}
