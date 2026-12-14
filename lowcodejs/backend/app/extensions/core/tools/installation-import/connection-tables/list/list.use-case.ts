import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type { SourceTableSummary } from '#extensions/core/tools/installation-import/ir.types'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { data: SourceTableSummary[] }>

@Service()
export default class InstallationImportConnectionTableListUseCase {
  constructor(
    private readonly store: MongoConnectionStoreService,
    private readonly introspection: IntrospectionContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(connectionId: string, actor: Actor): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      const source = await this.store.resolve(connectionId, actor.id)

      if (!source) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_connection_not_found'),
            'IMPORT_CONNECTION_NOT_FOUND',
          ),
        )
      }

      try {
        const data = await this.introspection.listTables(t, source)
        return right({ data })
      } catch (error) {
        logger.error(
          { err: error },
          '[tools > installation-import][tables][error]',
        )
        return left(
          HTTPException.BadRequest(
            t('ext_core.import_tables_read_failed'),
            'IMPORT_INTROSPECTION_FAILED',
          ),
        )
      }
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][tables][list][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_SOURCE_TABLES_ERROR',
        ),
      )
    }
  }
}
