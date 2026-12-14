import { left, right, STORAGE_MIGRATION_STATUS } from '@lowcodejs/shared'
import type { Either, TStorageLocation, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import { StorageMigrationQueueContract } from '#services/storage-migration-queue/storage-migration-queue.contract'

type StorageMigrationStatusResponse = {
  current_driver: TStorageLocation
  previous_driver: TStorageLocation
  total_files: number
  by_location: Record<TStorageLocation, number>
  by_status: Record<ValueOf<typeof STORAGE_MIGRATION_STATUS>, number>
  migration_in_progress: boolean
  active_job_id: string | null
  last_run_at: Date | null
  can_cleanup: boolean
}

type Response = Either<HTTPException, StorageMigrationStatusResponse>

@Service()
export default class AdministratorStorageMigrationStatusUseCase {
  constructor(
    private readonly queueService: StorageMigrationQueueContract,
    private readonly setting: SettingService,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The driver derivation and the readiness come from `plan()`: they were written
      // here, in `start` and in `cleanup`, and the `cleanup` one checked two of the
      // four conditions of this one — one could read `can_cleanup: true` and get a 409.
      const [plan, countIdle, countPending, countInProgress, setting] =
        await Promise.all([
          this.queueService.plan(),
          this.storages.countByMigrationStatus(STORAGE_MIGRATION_STATUS.IDLE),
          this.storages.countByMigrationStatus(
            STORAGE_MIGRATION_STATUS.PENDING,
          ),
          this.storages.countByMigrationStatus(
            STORAGE_MIGRATION_STATUS.IN_PROGRESS,
          ),
          this.setting.current(),
        ])

      return right({
        current_driver: plan.current,
        previous_driver: plan.previous,
        total_files: plan.counts.total,
        by_location: {
          local: plan.counts.local,
          s3: plan.counts.s3,
        },
        by_status: {
          idle: countIdle,
          pending: countPending,
          in_progress: countInProgress,
          failed: plan.counts.failed,
        },
        migration_in_progress: plan.activeJob !== null,
        active_job_id: plan.activeJob?.id ?? null,
        last_run_at: setting?.STORAGE_MIGRATION_LAST_RUN_AT ?? null,
        can_cleanup: plan.ready,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/storage-migrations > status][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('storage.migration_status_error'),
          'ADMINISTRATOR_STORAGE_MIGRATION_STATUS_ERROR',
        ),
      )
    }
  }
}
