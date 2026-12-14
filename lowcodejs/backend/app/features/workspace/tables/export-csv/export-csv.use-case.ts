import type { Readable } from 'node:stream'

import {
  left,
  right,
  TABLE_TYPE,
  OrderParams,
  TableOwnership,
} from '@lowcodejs/shared'
import type {
  Either,
  CsvRow,
  Table,
  OrderParam,
  TableQueryPayload,
  Merge,
  WorkspaceTableExportCsvPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { TableListCriteria } from '#repositories/table/table.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { type CsvField } from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Readable>

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  'order-name': 'name',
  'order-link': 'slug',
  'order-created-at': 'createdAt',
  'order-owner': 'owner.name',
} as const satisfies Record<OrderParam<WorkspaceTableExportCsvPayload>, string>

const FIELDS: CsvField[] = [
  { label: 'ID', value: '_id' },
  { label: 'Nome', value: 'name' },
  { label: 'Slug', value: 'slug' },
  { label: 'Tipo', value: 'type' },
  { label: 'Estilo', value: 'style' },
  { label: 'Proprietário', value: 'owner' },
  { label: 'Lixeira', value: 'trashed' },
  { label: 'Criado em', value: 'createdAt' },
  { label: 'Atualizado em', value: 'updatedAt' },
]

@Service()
export default class WorkspaceTableExportCsvUseCase {
  // `owner` arrives only as an id when the lookup does not populate: `ownerId` reads both.
  private ownerName(owner: Table['owner']): string {
    if (!owner) return ''
    return owner.name ?? TableOwnership.ownerId({ owner })
  }

  private toCsvRow(table: Table): CsvRow {
    let trashed = 'false'
    if (table.trashed) trashed = 'true'
    const createdAt = this.date.toIso(table.createdAt)
    const updatedAt = this.date.toIso(table.updatedAt)
    return {
      _id: table._id,
      name: table.name ?? '',
      slug: table.slug ?? '',
      type: table.type ?? '',
      style: table.style ?? '',
      owner: this.ownerName(table.owner),
      trashed,
      createdAt,
      updatedAt,
    }
  }
  constructor(
    private readonly csvExport: CsvExportService,
    private readonly date: DateContract,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  /** The listing filter of the export: no visibility cut (privileged route). */
  private criteriaOf(filter: TableQueryPayload): TableListCriteria {
    return {
      trashed: filter.trashed ?? false,
      type: filter.type,
      ids: filter._ids,
      owners: filter.owner,
      search: filter.search,
    }
  }

  async execute(
    payload: Merge<WorkspaceTableExportCsvPayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const trashed = payload.trashed === true

      const sort = OrderParams.toSort(payload, SORT_PATH)

      const filter: TableQueryPayload = {
        search: payload.search ?? payload.name,
        type: TABLE_TYPE.TABLE,
        trashed,
      }
      if (payload.owner) filter.owner = [payload.owner]
      // `_ids` was validated and discarded: the export brought them all.
      if (payload._ids) filter._ids = payload._ids

      const total = await this.tables.countMatching(this.criteriaOf(filter))

      if (this.csvExport.exceedsLimit(total)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }

      const source = this.csvExport.iterateInBatches({
        payload: filter,
        fetchBatch: async (p, page, perPage) => {
          let order: Record<string, 'asc' | 'desc'> = { createdAt: 'desc' }
          if (Object.keys(sort).length > 0) order = sort

          // `owner.name` sorts through the users (`owner` is a reference).
          const batch = await this.tables.pageMatching({
            criteria: this.criteriaOf(p),
            sort: order,
            skip: (page - 1) * perPage,
            limit: perPage,
          })
          return batch.map((item) => this.toCsvRow(item))
        },
      })

      const stream = this.csvExport.buildStream({ source, fields: FIELDS })

      return right(stream)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      if (this.csvExport.isLimitError(error)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }
      logger.error({ err: error }, '[workspace/tables > export-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_EXPORT_CSV_ERROR',
        ),
      )
    }
  }
}
