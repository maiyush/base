import type { Readable } from 'node:stream'

import { left, right, OrderParams } from '@lowcodejs/shared'
import type { Either, CsvRow, Group, OrderParam } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { AdministratorUserGroupExportCsvPayload } from '#features/administrator/user-groups/user-groups.validator'
import type { UserGroupListCriteria } from '#repositories/user-group/user-group.repository'
import {
  USER_GROUP_SORT_PATH,
  UserGroupRepository,
} from '#repositories/user-group/user-group.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { type CsvField } from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, Readable>

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  ...USER_GROUP_SORT_PATH,
} as const satisfies Record<
  OrderParam<AdministratorUserGroupExportCsvPayload>,
  string
>

const FIELDS: CsvField[] = [
  { label: 'ID', value: '_id' },
  { label: 'Nome', value: 'name' },
  { label: 'Slug', value: 'slug' },
  { label: 'Descrição', value: 'description' },
  { label: 'Quantidade de Permissões', value: 'permissionsCount' },
  { label: 'Criado em', value: 'createdAt' },
  { label: 'Atualizado em', value: 'updatedAt' },
]

@Service()
export default class AdministratorUserGroupExportCsvUseCase {
  constructor(
    private readonly userGroup: UserGroupService,
    private readonly csvExport: CsvExportService,
    private readonly date: DateContract,
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  private toCsvRow(group: Group): CsvRow {
    const permissionsCount = group.permissions?.length ?? 0
    const createdAt = this.date.toIso(group.createdAt)
    const updatedAt = this.date.toIso(group.updatedAt)

    return {
      _id: group._id,
      name: group.name ?? '',
      slug: group.slug ?? '',
      description: group.description ?? '',
      permissionsCount: String(permissionsCount),
      createdAt,
      updatedAt,
    }
  }

  async execute(
    payload: Readonly<AdministratorUserGroupExportCsvPayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)

      // The same filter across the whole export: the actor and the hidden MASTER
      // are resolved only once.
      const criteria: UserGroupListCriteria = {
        search: payload.search,
        trashed: payload.trashed ?? false,
        hideMaster: await this.userGroup.hidesMasterFrom(payload.actor.id),
      }

      const total = await this.userGroups.countMatching(criteria)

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
          let order: Record<string, 'asc' | 'desc'> = { name: 'asc' }
          if (p.sort && Object.keys(p.sort).length > 0) order = p.sort

          const groups = await this.userGroups.pageMatching({
            ...criteria,
            sort: order,
            skip: (page - 1) * perPage,
            limit: perPage,
          })

          return groups.map((group) => this.toCsvRow(group))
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
      logger.error(
        { err: error },
        '[administrator/user-groups > export-csv][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_EXPORT_CSV_ERROR',
        ),
      )
    }
  }
}
