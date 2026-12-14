import type { Readable } from 'node:stream'

import type { Merge, ExportTableArchivePayload } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import ExportFilesService from '#extensions/core/tools/tables-import-export/export-files.service'
import type { ExportFileRef } from '#extensions/core/tools/tables-import-export/export-table.types'
import I18nService from '#services/i18n/i18n.service'

import TablesImportExportTableExportUseCase from '../export/export.use-case'

type Payload = Merge<ExportTableArchivePayload, WithActor>

export type ExportTableArchive = {
  stream: Readable
  filename: string
  filesIncluded: number
  filesSkipped: number
}

type Response = Either<HTTPException, ExportTableArchive>

/**
 * The tables export with the attached files, in a zip. The JSON package is the
 * regular export's (same table, row and hidden-field guards); this
 * use case only adds the binaries the rows cite.
 */
@Service()
export default class TablesImportExportTableExportArchiveUseCase {
  constructor(
    private readonly exportTable: TablesImportExportTableExportUseCase,
    private readonly files: ExportFilesService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const refs: ExportFileRef[] = []
      const exported = await this.exportTable.execute(payload, refs)
      if (exported.isLeft()) return left(exported.value)

      const plan = await this.files.plan(t, refs)
      if (plan.isLeft()) return left(plan.value)

      const stream = this.files.archive({
        packageJson: JSON.stringify(exported.value, null, 2),
        plan: plan.value,
      })

      return right({
        stream,
        filename: this.filename(payload),
        filesIncluded: plan.value.entries.length,
        filesSkipped: plan.value.skipped.length,
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[tools > export-table-archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.export_table_error'),
          'EXPORT_TABLE_ARCHIVE_ERROR',
        ),
      )
    }
  }

  private filename(payload: Payload): string {
    const slugs = payload.slugs ?? []
    let base = `lowcodejs-${slugs.length}-tabelas`
    const [only] = slugs
    if (slugs.length === 1 && only) base = only
    else if (payload.slug) base = payload.slug
    const day = new Date().toISOString().slice(0, 10)
    return `${base}-${payload.exportType}-${day}.zip`
  }
}
