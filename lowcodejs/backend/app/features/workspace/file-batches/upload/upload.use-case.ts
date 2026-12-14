import {
  left,
  right,
  ArchiveEntries,
  STORAGE_OPTIMIZATION,
} from '@lowcodejs/shared'
import type {
  Either,
  RowFileBatch as RowFileBatchRecord,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { archiveOpenException } from '#features/workspace/file-batches/_shared.file-batch-refusal'
import { fileBatchArchiveException } from '#features/workspace/file-batches/_shared.file-batch-refusal'
import type { WorkspaceFileBatchUploadPayload } from '#features/workspace/file-batches/file-batches.validator'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import I18nService from '#services/i18n/i18n.service'
import { StorageContract } from '#services/storage/storage.contract'

type Payload = WorkspaceFileBatchUploadPayload

type Response = Either<HTTPException, RowFileBatchRecord>

@Service()
export default class WorkspaceFileBatchUploadUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly archive: ArchiveReaderService,
    private readonly storage: StorageContract,
    private readonly batches: RowFileBatchRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The middleware populates `request.table` with `findBySlug`, which does **not** filter
      // the trash. Rechecking here is what `import-csv` already does.
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const accepted = RowFileBatch.acceptArchive({
        filename: payload.filename,
        size: payload.buffer.length,
      })
      if (accepted.isLeft())
        return left(fileBatchArchiveException(t, accepted.value))

      // Opens and reads only the structure. Decompressing belongs to the worker -- here it would be
      // an HTTP request holding up to 500 decompressions.
      const opened = await this.archive.open(payload.buffer)
      if (opened.isLeft()) return left(archiveOpenException(t, opened.value))
      const { entries } = opened.value

      const storageId = await this.storage.saveBuffer({
        buffer: payload.buffer,
        originalName: payload.filename,
        mimetype: 'application/zip',
        ownerId: payload.actor.id,
        // A `.zip` is not an image: the WebP conversion queue has nothing to
        // do with it, and the worker discards it at the end of the batch.
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
      })

      const batch = RowFileBatch.create({
        id: this.batches.nextId(),
        table: table._id,
        owner: payload.actor.id,
        archiveStorage: storageId,
        entries: entries.map((entry) => ({
          path: entry.path,
          storage: null,
          name: entry.name,
          title: ArchiveEntries.defaultTitle(entry.name),
        })),
      })
      await this.batches.create(batch)

      // The batch as it was stored, defaults included: the response is the
      // stored document, as `status` answers it.
      const document = await this.batches.detail(batch.id)
      if (!document)
        return this.internalError(
          t,
          new Error('RowFileBatch: insert sem leitura'),
        )

      return right(document)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      return this.internalError(t, error)
    }
  }

  private internalError(t: Translate, error: unknown): Response {
    logger.error({ err: error }, '[workspace/file-batches > upload][error]')
    return left(
      HTTPException.InternalServerError(
        t('common.server_error'),
        'WORKSPACE_FILE_BATCH_UPLOAD_ERROR',
      ),
    )
  }
}
