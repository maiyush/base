import type { Readable } from 'node:stream'

import { left, right } from '@lowcodejs/shared'
import type { Either, Field, GroupConfiguration, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowExportCsvPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import {
  type CsvField,
  type CsvRow,
} from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import FieldService from '#services/field/field.service'
import type { FilterOverflow } from '#services/field-filter/field-filter.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Readable>

// Natives the export carries: who created and when, besides the id.
const EXPORTED_NATIVE_SLUGS: ReadonlySet<string> = new Set([
  '_id',
  'creator',
  'createdAt',
  'updatedAt',
])

@Service()
export default class WorkspaceRowExportCsvUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly field: FieldService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly nestedProjection: RowNestedProjectionService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly csvExport: CsvExportService,
    private readonly tables: TableRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  private buildFields(
    tableFields: Field[],
    hiddenSlugs: Set<string>,
  ): {
    csvFields: CsvField[]
    exportableFields: Field[]
  } {
    const exportableFields = tableFields.filter(
      (f) =>
        (!f.native || EXPORTED_NATIVE_SLUGS.has(f.slug)) &&
        !f.trashed &&
        !hiddenSlugs.has(f.slug),
    )

    const csvFields = this.csvExport.columns(exportableFields)

    return { csvFields, exportableFields }
  }

  private toCsvRow(
    row: Row,
    fields: Field[],
    groups: GroupConfiguration[],
    timeZone: string | undefined,
  ): CsvRow {
    const out: CsvRow = {}
    for (const field of fields) {
      out[field.slug] = this.field.formatForExport(row[field.slug], field, {
        groups,
        timeZone,
      })
    }
    return out
  }

  async execute(payload: WorkspaceRowExportCsvPayload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    // An unknown time zone does not bring the export down: it falls back to the instance one.
    const timeZone = this.date.resolveTimeZone(payload.query.timeZone)
    try {
      const table = await this.tables.activeDetailBySlug(payload.query.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      // The same cut as the listing (guard and private forum channel): without it the
      // export returned the rows `paginated` hides.
      const guardQueryArg = await this.rowAccessGuard.composeVisibleListQuery({
        table,
        actorUserId: payload.actor.id,
      })

      // Before the `count`: `hidden` also cuts the predicate, so the total
      // cannot be counted with the hidden field still filterable.
      const hiddenFields = await this.fieldVisibility.hiddenSlugs({
        fields: table.fields,
        context: 'list',
        userId: payload.actor.id,
        isOwner: payload.isOwner,
        isAdministrator: payload.isAdministrator,
      })
      // The group subfields the reader does not see leave the predicates too.
      const hiddenSubfields = await this.nestedProjection.hiddenGroupPaths({
        table,
        context: 'list',
        userId: payload.actor.id,
        isOwner: payload.isOwner,
        isAdministrator: payload.isAdministrator,
      })
      const hidden = new Set([...hiddenFields, ...hiddenSubfields])

      const overflow = await this.rowService.filterOverflow(
        table,
        payload.query,
        hidden,
      )
      if (overflow) return left(this.filterOverflowError(t, overflow))

      const total = await this.rowService.count(
        table,
        payload.query,
        guardQueryArg,
        undefined,
        hidden,
      )

      if (this.csvExport.exceedsLimit(total)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }

      const { csvFields, exportableFields } = this.buildFields(
        table.fields,
        hidden,
      )

      const source = this.csvExport.iterateInBatches({
        payload: payload.query,
        fetchBatch: async (p, page, perPage) => {
          const skip = (page - 1) * perPage
          const rows = await this.rowService.findMany({
            table,
            rawFilters: p,
            skip,
            limit: perPage,
            guardQuery: guardQueryArg,
            hiddenSlugs: hidden,
          })
          // The label of a related row and the subfield of a group come out
          // from the level below, which has its own binding: without this projection the
          // CSV carried what the listing hides.
          const projected = await this.nestedProjection.projectMany(rows, {
            table,
            context: 'list',
            userId: payload.actor.id,
            isOwner: payload.isOwner,
            isAdministrator: payload.isAdministrator,
          })
          return projected.map((row) => {
            this.secrecy.maskRow(row, table)
            return this.toCsvRow(
              row,
              exportableFields,
              table.groups ?? [],
              timeZone,
            )
          })
        },
      })

      const stream = this.csvExport.buildStream({ source, fields: csvFields })

      return right(stream)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      if (this.csvExport.isLimitError(error)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }
      logger.error({ err: error }, '[workspace/rows > export-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_EXPORT_CSV_ERROR',
        ),
      )
    }
  }

  /** An `$in` filter above the ceiling: the relationship cites the field, the rest does not. */
  private filterOverflowError(
    t: Translate,
    overflow: FilterOverflow,
  ): HTTPException {
    if (overflow.slug) {
      return HTTPException.BadRequest(
        t({
          key: 'row.filter_too_many_values',
          params: { slug: overflow.slug, max: String(overflow.max) },
        }),
        'FILTER_TOO_MANY_VALUES',
        {
          [overflow.slug]: t({
            key: 'row.field_error_filter_too_many_values',
            params: { max: overflow.max },
          }),
        },
      )
    }
    return HTTPException.BadRequest(
      t({
        key: 'row.filter_too_many_values_any',
        params: { max: String(overflow.max) },
      }),
      'FILTER_TOO_MANY_VALUES',
    )
  }
}
