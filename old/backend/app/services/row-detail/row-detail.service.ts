import type { Either, Merge, RowViewerSignals } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TableRepository } from '#repositories/table/table.repository'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type { RowWithTable } from '#services/row-projection/row-projection.service'

/** A record to read: the table by `slug`, the row by `_id`. */
export type RowShowInput = Merge<
  { readonly slug: string; readonly _id: string },
  RowViewerSignals
>

/** Why the read did not happen. A fact, not an HTTP response. */
export const ROW_SHOW_FAILURE = {
  /** The `slug` table does not exist or is in the trash. */
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
  /**
   * The record does not exist, or the read guard or the forum private channel
   * hide it: both answer as missing, so as not to leak that it exists.
   */
  ROW_NOT_FOUND: 'ROW_NOT_FOUND',
} as const

export type RowShowFailure = {
  readonly code:
    | typeof ROW_SHOW_FAILURE.TABLE_NOT_FOUND
    | typeof ROW_SHOW_FAILURE.ROW_NOT_FOUND
}

/**
 * Reading a record by `_id`, guard included: the row `show` route and the
 * MCP `card_read` tool do the same read, and before the MCP injected
 * the route use-case (feature importing feature). Returns the raw record and the
 * table; the reader projection belongs to the use-case (`RowProjectionService`, 6.19).
 * Returns the refusal reason; the translation lives in `features/_shared.row-detail`.
 */
@Service()
export default class RowDetailService {
  constructor(
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
  ) {}

  async show(
    input: RowShowInput,
  ): Promise<Either<RowShowFailure, RowWithTable>> {
    const table = await this.tables.activeDetailBySlug(input.slug)

    if (!table) return left({ code: ROW_SHOW_FAILURE.TABLE_NOT_FOUND })

    // With the trash: the `?trashed=true` listing shows the record to whoever has
    // VIEW_ROW and offers "Visualizar", and the detail has the "na lixeira" state
    // (notice, Restaurar, Excluir permanentemente). Without this both doors
    // gave 404.
    const row = await this.rowService.findOne({
      table,
      query: { _id: input._id },
      includeTrashed: true,
    })

    if (!row) return left({ code: ROW_SHOW_FAILURE.ROW_NOT_FOUND })

    // Read guard and forum private channel, both as 404 (not
    // 403) so as not to leak the record existence.
    const denied = await this.rowAccessGuard.assertCanReadParentRow({
      table,
      row,
      actorUserId: input.actorUserId,
    })
    if (denied) return left({ code: ROW_SHOW_FAILURE.ROW_NOT_FOUND })

    return right({ row, table })
  }
}
