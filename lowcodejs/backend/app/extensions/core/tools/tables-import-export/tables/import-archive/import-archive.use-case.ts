import type { Merge, ImportTableArchiveOptions } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import ImportFilesService from '#extensions/core/tools/tables-import-export/import-files.service'
import type { ImportTableResult } from '#extensions/core/tools/tables-import-export/import-table.types'
import I18nService from '#services/i18n/i18n.service'

import TablesImportExportTableImportUseCase from '../import/import.use-case'

type Payload = Merge<
  Merge<ImportTableArchiveOptions, WithActor>,
  { archive: Buffer }
>

export type ImportTableArchiveResult = Merge<
  ImportTableResult,
  {
    /** Zip attachments that went back to the imported rows. */
    restoredFiles: number
    /** Manifest attachments that did not come back (no binary, no row, content that does not match). */
    skippedFiles: number
  }
>

type Response = Either<HTTPException, ImportTableArchiveResult>

/**
 * The import of the "Export with files" zip: the attachments become storages
 * of the actor and go back to the package rows, and the package follows the
 * JSON route import, with the same guards. If the import refuses or fails, the
 * written storages go with it.
 */
@Service()
export default class TablesImportExportTableImportArchiveUseCase {
  constructor(
    private readonly files: ImportFilesService,
    private readonly importTable: TablesImportExportTableImportUseCase,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const { archive, ...options } = payload
    const t = this.i18n.translator(payload.actor.locale)
    // The storages written by the open, discarded on any failure after it.
    let written: string[] = []
    try {
      const opened = await this.files.open({
        archive,
        actorUserId: payload.actor.id,
        t,
      })
      if (opened.isLeft()) return left(opened.value)

      const { fileContent, storageIds, restored, skipped } = opened.value
      written = storageIds
      const imported = await this.importTable.execute({
        ...options,
        fileContent,
      })
      if (imported.isLeft()) {
        await this.files.discard(storageIds)
        return left(imported.value)
      }

      return right({
        ...imported.value,
        restoredFiles: restored,
        skippedFiles: skipped,
      })
    } catch (error) {
      logger.error({ err: error }, '[tools > import-table-archive][error]')
      await this.discardQuietly(written)
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_TABLE_ARCHIVE_ERROR',
        ),
      )
    }
  }

  /** The discard of the `catch`: its own failure only goes to the log. */
  private async discardQuietly(storageIds: string[]): Promise<void> {
    if (storageIds.length === 0) return
    try {
      await this.files.discard(storageIds)
    } catch (error) {
      logger.error(
        { err: error, storageIds },
        '[tools > import-table-archive][discard] anexos nao descartados',
      )
    }
  }
}
