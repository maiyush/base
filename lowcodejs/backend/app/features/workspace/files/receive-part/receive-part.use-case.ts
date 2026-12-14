import type { Readable } from 'node:stream'

import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import {
  StorageContract,
  type StoragePart,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'

type Payload = Merge<
  Readonly<{
    uploadId: string
    partNumber: number
    body: Readable
    /** Original path and query, to check the URL signature. */
    path: string
    /** The upload's `Content-Length`, checked against the signed size. */
    contentLength: string | undefined
    query: Readonly<Record<string, string | undefined>>
  }>,
  WithLocale
>

type Response = Either<HTTPException, StoragePart>

/**
 * Receives a part when the destination is the local filesystem. It is the equivalent of
 * S3's `UploadPart`: the URL was signed by the server, has an expiration, and the
 * client does not know that on the other side is the application itself.
 *
 * There is no JWT here on purpose — the signature **is** the authorization, as in a
 * real pre-signed URL.
 */
@Service()
export default class WorkspaceFileReceivePartUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly config: StorageConfigContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      if (!this.config.verifySignedUrl(payload.path, payload.query)) {
        return left(
          HTTPException.Forbidden(
            t('storage.file_upload_url_invalid'),
            'FILE_UPLOAD_URL_INVALID',
          ),
        )
      }

      // The part size is in the signature, as in S3's `UploadPart`: an upload
      // larger or smaller than planned gets the same 403 as the bucket.
      // Without `Content-Length` (`chunked` body) there is no number to check,
      // so it is refused too.
      if (
        payload.query.size === undefined ||
        payload.query.size !== payload.contentLength
      ) {
        return left(
          HTTPException.Forbidden(
            t('storage.file_upload_url_invalid'),
            'FILE_UPLOAD_URL_INVALID',
          ),
        )
      }

      try {
        const part = await this.storage.receiveUploadPart({
          uploadId: payload.uploadId,
          partNumber: payload.partNumber,
          body: payload.body,
        })

        return right(part)
      } catch (error) {
        logger.error({ err: error }, '[workspace/files > receive-part][error]')
        return left(
          HTTPException.BadRequest(
            t('storage.file_upload_part_error'),
            'FILE_UPLOAD_PART_ERROR',
          ),
        )
      }
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > receive-part][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FILE_RECEIVE_PART_ERROR',
        ),
      )
    }
  }
}
