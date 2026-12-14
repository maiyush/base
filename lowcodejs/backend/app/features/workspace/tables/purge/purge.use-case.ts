import type { Either } from '@lowcodejs/shared'
import { left, right, TABLE_TYPE, TableOwnership } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import TablePurgeService from '#services/table-purge/table-purge.service'

type Response = Either<HTTPException, { deleted: number }>
type Payload = WithActor

@Service()
export default class WorkspaceTablePurgeUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly tablePurge: TablePurgeService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const all = await this.tables.listTrashedNewestFirst(TABLE_TYPE.TABLE)

      // Emptying the trash reached everyone's: the route has no `:slug`,
      // so the guard loads no table and permanently deleted what the
      // others discarded. In bulk only what is yours falls.
      const tables = all.filter((table) =>
        TableOwnership.isOwnedBy(table, payload.actor.id),
      )

      // The unit `delete` always cleaned definitions and links (§9); emptying the
      // trash did not. Now both go through the same `purge`.
      for (const table of tables) {
        await this.tablePurge.purge(table)
      }

      return right({ deleted: tables.length })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > purge][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_PURGE_ERROR',
        ),
      )
    }
  }
}
