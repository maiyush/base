import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import { StorageContract } from '#services/storage/storage.contract'

type Payload = Readonly<Merge<WithActor, { _id: string }>>
type Response = Either<HTTPException, null>

/**
 * Aborts an upload that is not going to be completed: discards the parts at the destination and
 * deletes the `PENDING` record. Repeating the request answers 204 again.
 *
 * It only reaches an upload in progress, and of the owner. Deleting an already
 * completed file is still `DELETE /storage/:_id`, which has other rules.
 */
@Service()
export default class WorkspaceFileDeleteUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const storage = await this.storages.findPendingOwned({
        id: payload._id,
        owner: payload.actor.id,
      })

      if (!storage) {
        // Aborting is idempotent (`backend.md` §4.11): an upload the actor no
        // longer has is already aborted. Only a completed one is refused,
        // because that file is removed by `DELETE /storage/:_id`.
        const completed = await this.storages.hasSettledOwned({
          id: payload._id,
          owner: payload.actor.id,
        })
        if (!completed) return right(null)

        return left(
          HTTPException.NotFound(
            t('storage.file_upload_not_found'),
            'FILE_UPLOAD_NOT_FOUND',
          ),
        )
      }

      const document = storage.snapshot()
      try {
        await this.storage.abortMultipartUpload({
          filename: document.filename,
          uploadId: document.uploadId,
        })
      } catch (error) {
        // The record leaves anyway: an orphan part at the destination is cheap garbage,
        // an eternal PENDING record gets in the way of resuming and of the listing.
        logger.error({ err: error }, '[workspace/files > delete][abort]')
      }

      await this.storages.delete(document.id)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FILE_DELETE_ERROR',
        ),
      )
    }
  }
}
