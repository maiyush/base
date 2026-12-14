import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Storage as StorageRecord,
  Merge,
  WorkspaceFileCompletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { Storage } from '#domain/storage/storage.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  storageCompleteException,
  storageReportedSizeException,
} from '#features/workspace/files/_shared.file-refusal'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  DEFAULT_PART_SIZE,
  StorageContract,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageContentService from '#services/storage-content/storage-content.service'
import { CONTENT_SNIFF_BYTES } from '#services/storage-content/storage-content.service'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import { StorageOptimizationQueueContract } from '#services/storage-optimization-queue/storage-optimization-queue.contract'

type Payload = Readonly<
  Merge<Merge<WorkspaceFileCompletePayload, { _id: string }>, WithActor>
>
type Response = Either<HTTPException, StorageRecord>

@Service()
export default class WorkspaceFileCompleteUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly config: StorageConfigContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly optimization: StorageOptimizationQueueContract,
    private readonly storages: StorageRepository,
    private readonly content: StorageContentService,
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
        // A retry after a lost response finds the upload already completed:
        // same record, not 404 (`backend.md` §4.11).
        const completed = await this.findCompleted(payload)
        if (completed) return right(completed)

        return left(this.uploadNotFound(t))
      }
      const document = storage.snapshot()

      // The destination checks **the declared parts**, and only them: sending fewer than
      // the upload needs slipped through, the file was reassembled truncated and
      // marked UPLOADED. How many parts the upload has comes from the size declared in
      // `create`, which is the same number that generated the signed URLs.
      const expectedParts = this.storage.partCount(
        document.size,
        DEFAULT_PART_SIZE,
      )

      if (payload.parts.length !== expectedParts) {
        return left(
          HTTPException.BadRequest(
            t('storage.file_upload_complete_error'),
            'FILE_UPLOAD_COMPLETE_ERROR',
            {
              parts: t({
                key: 'storage.field_error_parts_mismatch',
                params: {
                  expected: String(expectedParts),
                  received: String(payload.parts.length),
                },
              }),
            },
          ),
        )
      }

      try {
        // Whoever closes the multipart is the server, and not the client: closing requires
        // a destination credential, and it is here that the parts list is checked
        // before the file starts to exist for the rest of the system.
        const { size } = await this.storage.completeMultipartUpload({
          filename: document.filename,
          uploadId: document.uploadId,
          parts: payload.parts,
        })

        // The `create` ceiling looked at the **declared** size; here what counts is what the
        // destination reported, which only exists now (`Storage.admitSize`).
        const fits = Storage.admitSize(size, await this.config.maxUploadSize())
        if (fits.isLeft()) {
          await this.reject(document.id, document.filename)
          return left(storageReportedSizeException(t, fits.value))
        }

        // The extension was declared by the client in `create`; the content is
        // what it actually sent. A `.png` with SVG bytes used to be served as
        // an image (`backend.md` §5.4).
        const head = await this.storage.readHead(
          document.filename,
          CONTENT_SNIFF_BYTES,
        )
        const matches = await this.content.matchesDeclared({
          head,
          originalName: document.originalName,
        })
        if (!matches) {
          await this.reject(document.id, document.filename)

          return left(
            HTTPException.UnprocessableEntity(
              t('storage.file_content_mismatch'),
              'FILE_CONTENT_MISMATCH',
            ),
          )
        }

        const completed = storage.complete(size)
        if (completed.isLeft())
          return left(storageCompleteException(t, completed.value))

        // Conditional claim: a concurrent `complete` that already promoted the
        // record wins, and this one answers with its result.
        const claimed = await this.storages.claimCompletion(completed.value)
        if (!claimed) {
          // Lost the claim and the winner's record is gone too (trashed in
          // between): same answer as when the upload is not found up front.
          const winner = await this.findCompleted(payload)
          if (!winner) return left(this.uploadNotFound(t))
          return right(winner)
        }

        // The metadata of this file may have been cached as non-existent
        // while the upload was in progress.
        this.metaCache.invalidate(document.filename)

        // The WebP conversion goes to the queue, and not to this request: the
        // binary is at the destination, and downloading it here would bring the application back to the
        // data path the multipart upload exists to avoid.
        if (completed.value.awaitsOptimization()) {
          await this.optimization.enqueue({ storageId: document.id })
        }

        return right(claimed)
      } catch (error) {
        // The destination refuses to close an upload a concurrent call has
        // just closed; that call's record is the answer.
        const completed = await this.findCompleted(payload)
        if (completed) return right(completed)

        logger.error({ err: error }, '[workspace/files > complete][error]')

        // The document **stays PENDING**. Marking it FAILED here killed the upload
        // forever: this use-case only accepts PENDING, so a wrong eTag —
        // or a drop in the middle of the complete — made it impossible to resend the part
        // and try again, and the only path was to start over from zero. Resuming is the
        // reason the upload is multipart.
        return left(
          HTTPException.BadRequest(
            t('storage.file_upload_complete_error'),
            'FILE_UPLOAD_COMPLETE_ERROR',
          ),
        )
      }
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > complete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FILE_COMPLETE_ERROR',
        ),
      )
    }
  }

  /** The actor's upload already promoted to UPLOADED, or `null`. */
  private async findCompleted(payload: Payload): Promise<StorageRecord | null> {
    return this.storages.findUploaded({
      id: payload._id,
      owner: payload.actor.id,
    })
  }

  /**
   * Upload refused after being stored: the binary and the record go together.
   * Leaving it PENDING would keep an already refused file taking up disk.
   */
  private async reject(id: string, filename: string): Promise<void> {
    await this.discard(filename)
    await this.storages.delete(id)
    this.metaCache.invalidate(filename)
  }

  /** A failure to delete cannot become 400: the upload was already refused. */
  private async discard(filename: string): Promise<void> {
    try {
      await this.storage.delete(filename)
    } catch (error) {
      logger.error({ err: error }, '[workspace/files > complete][discard]')
    }
  }

  private uploadNotFound(t: Translate): HTTPException {
    return HTTPException.NotFound(
      t('storage.file_upload_not_found'),
      'FILE_UPLOAD_NOT_FOUND',
    )
  }
}
