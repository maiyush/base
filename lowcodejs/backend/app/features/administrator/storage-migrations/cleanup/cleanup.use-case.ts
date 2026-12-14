import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorStorageMigrationCleanupInput,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  StorageMigrationQueueContract,
  type StorageMigrationEnqueued,
} from '#services/storage-migration-queue/storage-migration-queue.contract'

type Response = Either<HTTPException, StorageMigrationEnqueued>

@Service()
export default class AdministratorStorageMigrationCleanupUseCase {
  constructor(
    private readonly queueService: StorageMigrationQueueContract,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorStorageMigrationCleanupInput>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    if (!payload.confirm) {
      return left(
        HTTPException.BadRequest(
          t('storage.cleanup_confirm_required'),
          'CONFIRM_REQUIRED',
        ),
      )
    }

    try {
      // The same readiness `status` publishes in `can_cleanup`.
      const plan = await this.queueService.plan()
      const currentDriver = plan.current
      const driverToClear = plan.previous

      if (plan.activeJob !== null) {
        return left(
          HTTPException.Conflict(
            t('storage.operation_already_running'),
            'MIGRATION_ALREADY_RUNNING',
          ),
        )
      }

      if (!plan.ready) {
        return left(
          HTTPException.Conflict(
            t('storage.cleanup_not_ready'),
            'CLEANUP_NOT_READY',
          ),
        )
      }

      // The cleanup deletes the binaries of the **old** driver. The Storage
      // documents already point to the new one (`location` = current), so the queue
      // receives the ids of all of them and the worker tries to delete each one in
      // `driver_to_clear`: the per-document origin is not kept.
      const fileIds = await this.storages.idsAtLocation(currentDriver)

      if (fileIds.length === 0) {
        return left(
          HTTPException.BadRequest(
            t('storage.no_files_to_cleanup'),
            'NO_FILES_TO_CLEANUP',
          ),
        )
      }

      const jobId = await this.queueService.enqueueCleanup({
        driver_to_clear: driverToClear,
        file_ids: fileIds,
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
        '[administrator/storage-migrations > cleanup][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('storage.migration_cleanup_error'),
          'ADMINISTRATOR_STORAGE_MIGRATION_CLEANUP_ERROR',
        ),
      )
    }
  }
}
