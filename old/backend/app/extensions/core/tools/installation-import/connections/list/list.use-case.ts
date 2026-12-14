import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import type { ImportConnectionView } from '#extensions/core/tools/installation-import/ir.types'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { data: ImportConnectionView[] }>

@Service()
export default class InstallationImportConnectionListUseCase {
  constructor(
    private readonly store: MongoConnectionStoreService,
    private readonly i18n: I18nService,
  ) {}

  async execute(actor: Actor): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      const data = await this.store.list(actor.id)
      return right({ data })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][connections][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_CONNECTION_LIST_ERROR',
        ),
      )
    }
  }
}
