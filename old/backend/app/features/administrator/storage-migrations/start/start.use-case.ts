import { left, right, STORAGE_LOCATION } from '@lowcodejs/shared'
import type { Either, TStorageLocation, Merge } from '@lowcodejs/shared'
import type { AdministratorStorageMigrationStartInput } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import {
  StorageMigrationQueueContract,
  type StorageMigrationEnqueued,
} from '#services/storage-migration-queue/storage-migration-queue.contract'
import { Env } from '#start/env'

type Response = Either<HTTPException, StorageMigrationEnqueued>

@Service()
export default class AdministratorStorageMigrationStartUseCase {
  constructor(
    private readonly queueService: StorageMigrationQueueContract,
    private readonly setting: SettingService,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorStorageMigrationStartInput>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const activeJob = await this.queueService.getActiveJob()
      if (activeJob !== null) {
        return left(
          HTTPException.Conflict(
            t('storage.migration_already_running'),
            'MIGRATION_ALREADY_RUNNING',
          ),
        )
      }

      // The Setting read stays here, and not in the queue's `plan()`: the OpenAPI
      // generator documents the `SettingService` errors on this route through the call.
      const setting = await this.setting.current()
      let targetDriver: TStorageLocation = STORAGE_LOCATION.LOCAL
      if (setting?.STORAGE_DRIVER === STORAGE_LOCATION.S3) {
        targetDriver = STORAGE_LOCATION.S3
      }
      let sourceDriver: TStorageLocation = STORAGE_LOCATION.LOCAL
      if (targetDriver === STORAGE_LOCATION.LOCAL) {
        sourceDriver = STORAGE_LOCATION.S3
      }

      // Each file once: the sweep is paginated by `_id`, and `skip` without
      // `sort` would mean a file never migrated and a file migrated twice.
      let fileIds: string[] = []
      if (payload.retry_failed_only) {
        fileIds = await this.storages.idsWithFailedMigration()
      } else {
        fileIds = await this.storages.idsAtLocation(sourceDriver)
      }

      if (fileIds.length === 0) {
        return left(
          HTTPException.BadRequest(
            t('storage.no_files_to_migrate'),
            'NO_FILES_TO_MIGRATE',
          ),
        )
      }

      const jobId = await this.queueService.enqueueMigration({
        source_driver: sourceDriver,
        target_driver: targetDriver,
        file_ids: fileIds,
        // Without a value in the request, the installation default.
        concurrency: payload.concurrency ?? Env.STORAGE_MIGRATION_CONCURRENCY,
      })

      return right({
        job_id: jobId,
        queued_count: fileIds.length,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/storage-migrations > start][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('storage.migration_start_error'),
          'ADMINISTRATOR_STORAGE_MIGRATION_START_ERROR',
        ),
      )
    }
  }
}
