import type {
  Merge,
  InstallationImportConnectionCreateBody,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import type {
  ImportConnectionView,
  SourceCapabilities,
} from '#extensions/core/tools/installation-import/ir.types'
import MongoVersionDetectService from '#extensions/core/tools/installation-import/version-detect.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<InstallationImportConnectionCreateBody, WithActor>

type Response = Either<HTTPException, ImportConnectionView>

@Service()
export default class InstallationImportConnectionCreateUseCase {
  constructor(
    private readonly versionDetect: MongoVersionDetectService,
    private readonly store: MongoConnectionStoreService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const dataDatabase = payload.dataDatabase ?? null

    // Testing and detecting are the same operation: if detection completed, the
    // credential connects and manages to read the metadata. There is no reason to do a
    // separate ping first.
    let capabilities: SourceCapabilities
    try {
      capabilities = await this.versionDetect.detect(t, {
        url: payload.url,
        systemDatabase: payload.systemDatabase,
        dataDatabase,
      })
    } catch (error) {
      logger.error(
        { err: error },
        '[tools > installation-import][connection][error]',
      )
      return left(
        HTTPException.BadRequest(
          t('ext_core.import_connection_failed'),
          'IMPORT_CONNECTION_FAILED',
        ),
      )
    }

    // Reading the source only knows Mongo. With the data tables in
    // Postgres, going on would import zero rows without warning.
    if (capabilities.hasPostgresData) {
      return left(
        HTTPException.UnprocessableEntity(
          t('ext_core.source_data_driver_unsupported'),
          'SOURCE_DATA_DRIVER_UNSUPPORTED',
        ),
      )
    }

    // The source separates the data database but nobody said which one it is: going on from here
    // would produce a list of tables with zero records in all of them, which looks like
    // empty data instead of missing configuration.
    if (capabilities.hasSeparateDataDatabase && !dataDatabase) {
      return left(
        HTTPException.BadRequest(
          t('ext_core.import_data_database_required'),
          'IMPORT_DATA_DATABASE_REQUIRED',
          { dataDatabase: t('ext_core.field_error_data_database_required') },
        ),
      )
    }

    try {
      const connection = await this.store.save({
        name: payload.name,
        url: payload.url,
        systemDatabase: payload.systemDatabase,
        dataDatabase,
        capabilities,
        owner: payload.actor.id,
      })

      return right(connection)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][connection][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_CONNECTION_SAVE_ERROR',
        ),
      )
    }
  }
}
