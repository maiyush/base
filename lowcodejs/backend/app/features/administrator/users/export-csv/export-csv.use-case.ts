import type { Readable } from 'node:stream'

import {
  left,
  right,
  USER_STATUS,
  OrderParams,
  ROLE_LABEL,
  UserRoles,
} from '@lowcodejs/shared'
import type {
  Either,
  CsvRow,
  User,
  UserMetadataField,
  UserMetadataGroup,
  OrderParam,
  ValueOf,
  Merge,
  AdministratorUserExportCsvPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  USER_SORT_PATH,
  UserRepository,
} from '#repositories/user/user.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { type CsvField } from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, Readable>

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  ...USER_SORT_PATH,
} as const satisfies Record<
  OrderParam<AdministratorUserExportCsvPayload>,
  string
>

const USER_STATUS_LABEL = {
  [USER_STATUS.ACTIVE]: 'Ativo',
  [USER_STATUS.INACTIVE]: 'Inativo',
} as const satisfies Record<ValueOf<typeof USER_STATUS>, string>

const FIELDS: CsvField[] = [
  { label: 'ID', value: '_id' },
  { label: 'Nome', value: 'name' },
  { label: 'E-mail', value: 'email' },
  { label: 'Grupo', value: 'group' },
  { label: 'Status', value: 'status' },
  { label: 'Criado em', value: 'createdAt' },
  { label: 'Atualizado em', value: 'updatedAt' },
]

/** One CSV column per field of a live metadata group. */
type MetadataColumn = {
  readonly key: string
  readonly group: UserMetadataGroup
  readonly field: UserMetadataField
}

@Service()
export default class AdministratorUserExportCsvUseCase {
  constructor(
    private readonly csvExport: CsvExportService,
    private readonly date: DateContract,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly metadataGroups: UserMetadataGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  /** The fields of the live groups, in the order the groups and fields have. */
  private metadataColumns(
    groups: ReadonlyArray<UserMetadataGroup>,
  ): MetadataColumn[] {
    return groups
      .filter((group) => group.active)
      .flatMap((group) =>
        group.fields.map((field) => ({
          key: `${group.slug}.${field.slug}`,
          group,
          field,
        })),
      )
  }

  /**
   * The value as the sheet shows it: a list joins with `; `, and a dropdown
   * shows the label of each option instead of its id.
   */
  private metadataText(user: User, column: MetadataColumn): string {
    const stored = user.metadata[column.group.slug]?.[column.field.slug]
    const labels = new Map(
      column.field.dropdown.map((option) => [option.id, option.label]),
    )
    return this.csvExport.joinedText(stored, labels)
  }

  /** Group and status in Portuguese, date in the exporter's clock. */
  private toCsvRow(
    user: User,
    columns: ReadonlyArray<MetadataColumn>,
    timeZone?: string,
  ): CsvRow {
    let groupName = ''
    if (user.group?.name) {
      groupName = user.group.name
      // A system group is stored in English ("Manager"); the slug is the role.
      const role = UserRoles.ofSlug(user.group.slug)
      if (role) groupName = ROLE_LABEL[role]
    }
    const createdAt = this.date.formatLocal(user.createdAt, undefined, timeZone)
    const updatedAt = this.date.formatLocal(user.updatedAt, undefined, timeZone)

    let status = ''
    if (user.status) status = USER_STATUS_LABEL[user.status]

    const metadata: CsvRow = {}
    for (const column of columns)
      metadata[column.key] = this.metadataText(user, column)

    return {
      _id: user._id,
      name: user.name ?? '',
      email: user.email ?? '',
      group: groupName,
      status,
      createdAt,
      updatedAt,
      ...metadata,
    }
  }

  /** Without a valid time zone from the exporter, falls back to the instance one. */

  async execute(
    payload: Merge<Readonly<AdministratorUserExportCsvPayload>, WithLocale>,
    options: { timeZone?: unknown } = {},
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)
      const timeZone = this.date.resolveTimeZone(options.timeZone)

      // Inside an environment the export is of its members. `null` = the installation
      // plane, where the whole installation is the right answer.
      const criteria = {
        trashed: payload.trashed === true,
        status: payload.status,
        search: payload.search,
        memberIds: await this.workspace.currentPlaneMemberIds(),
      }

      const columns = this.metadataColumns(
        await this.metadataGroups.listActiveView(),
      )
      const total = await this.users.countMatching(criteria)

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
        fetchBatch: async (_p, page, perPage) => {
          const batch = await this.users.pageMatching({
            ...criteria,
            sort,
            skip: (page - 1) * perPage,
            limit: perPage,
          })
          return batch.map((item) => this.toCsvRow(item, columns, timeZone))
        },
      })

      const stream = this.csvExport.buildStream({
        source,
        fields: [
          ...FIELDS,
          ...columns.map((column) => ({
            label: `${column.group.name} - ${column.field.name}`,
            value: column.key,
          })),
        ],
      })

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
      logger.error({ err: error }, '[administrator/users > export-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_EXPORT_CSV_ERROR',
        ),
      )
    }
  }
}
