import { Readable } from 'node:stream'

import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Merge,
  WorkspaceRowGroupExportCsvPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Row as RowEntity } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableLookupException } from '#features/_shared.table-refusal'
import { RowGroupUseCase } from '#features/workspace/_shared.row-group.base'
import type { RowRequester } from '#features/workspace/_shared.row-signals'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import {
  type CsvField,
  type CsvRow,
} from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import FieldService from '#services/field/field.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Readable>

type Payload = Merge<
  Merge<WorkspaceRowGroupExportCsvPayload, RowRequester>,
  // `X-Timezone` header: the date comes out in the exporter's clock.
  { timeZone?: string }
>

@Service()
export default class WorkspaceRowGroupExportCsvUseCase extends RowGroupUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly field: FieldService,
    private readonly csvExport: CsvExportService,
    protected readonly tables: TableRepository,
    protected readonly fieldVisibility: FieldVisibilityService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  private buildFields(groupFields: Field[]): {
    csvFields: CsvField[]
    exportableFields: Field[]
  } {
    const exportableFields = groupFields.filter(
      (f) => !f.native || f.slug === '_id' || f.slug === 'creator',
    )

    const csvFields = this.csvExport.columns(exportableFields)

    return { csvFields, exportableFields }
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Resolves through the same path as the siblings: it is `resolveGroup` that checks
      // the visibility of the group field.
      const resolved = await this.resolveGroup(
        payload.slug,
        payload.groupSlug,
        {
          context: 'list',
          actorUserId: payload.actor?.id,
          isOwner: payload.__isOwner,
          isAdministrator: payload.__isAdministrator,
        },
      )
      if (resolved.isLeft())
        return left(tableLookupException(t, resolved.value))
      const { table, groupField, groupFields } = resolved.value

      const parent = await this.rowAccessGuard.readableParentRow({
        table,
        row: await this.rowService.findOne({
          table,
          query: { _id: payload.rowId },
        }),
        actorUserId: payload.actor?.id,
      })
      if (parent.isLeft())
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )

      // Items in the trash do not go in (list/paginated already filter) and
      // PASSWORD fields came out with the bcrypt hash in the CSV.
      const items = RowEntity.restore(parent.value).groupItems(
        groupField.slug,
        {
          live: true,
        },
      )
      for (const item of items) this.secrecy.maskPasswords(item, groupFields)

      if (this.csvExport.exceedsLimit(items.length)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }

      const { csvFields, exportableFields } = this.buildFields(groupFields)
      const timeZone = this.date.resolveTimeZone(payload.timeZone)

      const csvRows = items.map((item) => {
        const out: CsvRow = {}
        for (const field of exportableFields) {
          const raw = item[field.slug]
          // With the field, what the screen shows comes out (label, date in the mask).
          out[field.slug] = this.field.format(raw, {
            fieldType: field.type,
            field,
            timeZone,
          })
        }
        return out
      })

      const source = Readable.from(csvRows, { objectMode: true })
      const stream = this.csvExport.buildStream({ source, fields: csvFields })

      return right(stream)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > export-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_EXPORT_CSV_ERROR',
        ),
      )
    }
  }
}
