import type { Readable } from 'node:stream'

import { left, right, MENU_ITEM_TYPE, OrderParams } from '@lowcodejs/shared'
import type {
  Either,
  CsvRow,
  Menu,
  OrderParam,
  ValueOf,
  Merge,
  AdministratorMenuExportCsvPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  MENU_SORT_PATH,
  MenuRepository,
} from '#repositories/menu/menu.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { type CsvField } from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Readable>

/**
 * Total over the validator's `order-*`: a new parameter there breaks here.
 *
 * There is no `order-owner`: the export validator does not declare it -- it only
 * exists in the listing one (`MenuPaginatedQueryValidator`).
 */
const SORT_PATH = {
  ...MENU_SORT_PATH,
} as const satisfies Record<
  OrderParam<AdministratorMenuExportCsvPayload>,
  string
>

const MENU_TYPE_LABEL = {
  [MENU_ITEM_TYPE.TABLE]: 'Tabela',
  [MENU_ITEM_TYPE.PAGE]: 'Página',
  [MENU_ITEM_TYPE.FORM]: 'Formulário',
  [MENU_ITEM_TYPE.EXTERNAL]: 'Link externo',
  [MENU_ITEM_TYPE.SEPARATOR]: 'Separador',
  [MENU_ITEM_TYPE.EXTENSION_MODULE]: 'Módulo de extensão',
} as const satisfies Record<ValueOf<typeof MENU_ITEM_TYPE>, string>

type NameLookup = Map<string, string>

const FIELDS: CsvField[] = [
  { label: 'ID', value: '_id' },
  { label: 'Nome', value: 'name' },
  { label: 'Slug', value: 'slug' },
  { label: 'Tipo', value: 'type' },
  { label: 'Tabela', value: 'table' },
  { label: 'Menu pai', value: 'parent' },
  { label: 'URL', value: 'url' },
  { label: 'Ordem', value: 'order' },
  { label: 'Inicial', value: 'isInitial' },
  { label: 'Criado em', value: 'createdAt' },
  { label: 'Atualizado em', value: 'updatedAt' },
]

@Service()
export default class AdministratorMenuExportCsvUseCase {
  constructor(
    private readonly csvExport: CsvExportService,
    private readonly date: DateContract,
    private readonly menus: MenuRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  private buildSort(
    sort: Record<string, 'asc' | 'desc'>,
  ): Record<string, 'asc' | 'desc'> {
    if (Object.keys(sort).length > 0) return sort
    return { order: 'asc' }
  }

  private toCsvRow(
    menu: Menu,
    tableNames: NameLookup,
    parentNames: NameLookup,
    timeZone?: string,
  ): CsvRow {
    let table = ''
    if (menu.table !== null) table = tableNames.get(menu.table) ?? menu.table
    let parent = ''
    if (menu.parent !== null)
      parent = parentNames.get(menu.parent) ?? menu.parent
    let isInitial = 'Não'
    if (menu.isInitial) isInitial = 'Sim'
    let type = ''
    if (menu.type) type = MENU_TYPE_LABEL[menu.type]
    const createdAt = this.date.formatLocal(menu.createdAt, undefined, timeZone)
    const updatedAt = this.date.formatLocal(menu.updatedAt, undefined, timeZone)
    return {
      _id: menu._id,
      name: menu.name ?? '',
      slug: menu.slug ?? '',
      type,
      table,
      parent,
      url: menu.url ?? '',
      order: String(menu.order ?? 0),
      isInitial,
      createdAt,
      updatedAt,
    }
  }

  /** Date in the exporter's clock; without a valid time zone, in the instance's. */

  /** Table name by id, in one query per batch. */
  private async tableNamesOf(ids: Array<string | null>): Promise<NameLookup> {
    const unique = [...new Set(ids.filter((id) => id !== null))]
    return this.tables.namesByIds(unique)
  }

  async execute(
    payload: Merge<Readonly<AdministratorMenuExportCsvPayload>, WithLocale>,
    options: { timeZone?: unknown } = {},
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)
      const timeZone = this.date.resolveTimeZone(options.timeZone)

      const total = await this.menus.countMatching({
        search: payload.search,
        trashed: payload.trashed ?? false,
      })

      if (this.csvExport.exceedsLimit(total)) {
        return left(
          HTTPException.UnprocessableEntity(
            t(this.csvExport.limitMessage()),
            'EXPORT_LIMIT_EXCEEDED',
          ),
        )
      }

      const source = this.csvExport.iterateInBatches({
        payload: { ...payload, sort },
        fetchBatch: async (p, page, perPage) => {
          const batch = await this.menus.pageMatching({
            search: p.search,
            trashed: p.trashed ?? false,
            sort: this.buildSort(p.sort),
            skip: (page - 1) * perPage,
            limit: perPage,
          })
          const tableNames = await this.tableNamesOf(
            batch.map((item) => item.table),
          )
          const parentNames = await this.menus.namesByIds(
            batch.map((item) => item.parent).filter((id) => id !== null),
          )
          return batch.map((item) =>
            this.toCsvRow(item, tableNames, parentNames, timeZone),
          )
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
      logger.error({ err: error }, '[administrator/menus > export-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_EXPORT_CSV_ERROR',
        ),
      )
    }
  }
}
