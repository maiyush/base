import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type { SourceTable } from '#extensions/core/tools/installation-import/ir.types'
import I18nService from '#services/i18n/i18n.service'

type Payload = {
  connectionId: string
  table: string
  sampleSize: number
  actor: Actor
}

type Response = Either<HTTPException, SourceTable>

@Service()
export default class InstallationImportConnectionTableShowUseCase {
  constructor(
    private readonly store: MongoConnectionStoreService,
    private readonly introspection: IntrospectionContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const source = await this.store.resolve(
        payload.connectionId,
        payload.actor.id,
      )

      if (!source) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_connection_not_found'),
            'IMPORT_CONNECTION_NOT_FOUND',
          ),
        )
      }

      try {
        const table = await this.introspection.describeTable(
          t,
          source,
          payload.table,
          payload.sampleSize,
        )

        if (!table) {
          return left(
            HTTPException.NotFound(
              t('ext_core.import_source_table_not_found'),
              'IMPORT_SOURCE_TABLE_NOT_FOUND',
            ),
          )
        }

        return right(table)
      } catch (error) {
        logger.error(
          { err: error },
          '[tools > installation-import][table][error]',
        )
        return left(
          HTTPException.BadRequest(
            t('ext_core.import_table_read_failed'),
            'IMPORT_INTROSPECTION_FAILED',
          ),
        )
      }
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][table][show][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_SOURCE_TABLE_ERROR',
        ),
      )
    }
  }
}
