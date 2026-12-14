import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  DEFAULT_PART_SIZE,
  StorageContract,
  UPLOAD_URL_TTL_SECONDS,
  type StoragePart,
  type StoragePresignedPart,
} from '#services/storage/storage.contract'

type FilePartsResponse = {
  uploadId: string | null
  partSize: number
  partCount: number
  /** Parts the destination already has. The client skips all of them. */
  uploaded: StoragePart[]
  /** New URLs only for what is missing, already with a renewed expiration. */
  parts: StoragePresignedPart[]
}

type Payload = Readonly<Merge<WithActor, { _id: string }>>
type Response = Either<HTTPException, FilePartsResponse>

@Service()
export default class WorkspaceFilePartsUseCase {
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
        return left(
          HTTPException.NotFound(
            t('storage.file_upload_not_found'),
            'FILE_UPLOAD_NOT_FOUND',
          ),
        )
      }

      const document = storage.snapshot()
      const partSize = document.partSize ?? DEFAULT_PART_SIZE
      const partCount = this.storage.partCount(document.size, partSize)

      const uploaded = await this.storage.listParts({
        filename: document.filename,
        uploadId: document.uploadId,
      })

      const received = new Set(uploaded.map((part) => part.partNumber))
      const missing = Array.from(
        { length: partCount },
        (_, index) => index + 1,
      ).filter((partNumber) => !received.has(partNumber))

      // The URLs come out renewed on purpose: a 15 GB upload over a bad
      // connection passes the original expiration, and without this the resume would die with
      // the destination's 403 instead of continuing.
      //
      // Nothing missing ends here: on a simple upload the provider returns the URL
      // of part 1 regardless of the requested list, and the client would resend a
      // file that is already whole at the destination.
      let parts: StoragePresignedPart[] = []
      if (missing.length > 0) {
        parts = await this.storage.generatePresignedUploadUrls({
          filename: document.filename,
          mimetype: document.mimetype,
          uploadId: document.uploadId,
          parts: this.storage.partPlan(document.size, partSize, missing),
          expiresIn: UPLOAD_URL_TTL_SECONDS,
        })
      }

      return right({
        uploadId: document.uploadId,
        partSize,
        partCount,
        uploaded,
        parts,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > parts][error]')
      return left(
        HTTPException.InternalServerError(
          t('storage.file_upload_parts_error'),
          'WORKSPACE_FILE_PARTS_ERROR',
        ),
      )
    }
  }
}
