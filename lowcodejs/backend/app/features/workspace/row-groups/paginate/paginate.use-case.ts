import { RowValues } from '@lowcodejs/shared'
import { left, right, FIELD_FORMAT } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Row,
  Merge,
  WorkspaceRowGroupPaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import { Row as RowEntity } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableLookupException } from '#features/_shared.table-refusal'
import { RowGroupUseCase } from '#features/workspace/_shared.row-group.base'
import type { RowRequester } from '#features/workspace/_shared.row-signals'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Paginated<Row>>
type Payload = Merge<WorkspaceRowGroupPaginatePayload, RowRequester>

@Service()
export default class WorkspaceRowGroupPaginateUseCase extends RowGroupUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    protected readonly tables: TableRepository,
    protected readonly fieldVisibility: FieldVisibilityService,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  /** Lowercase and without accents, for the search to match "Joao" with "joão". */
  private fold(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  }

  /** Does the item match the search in some text subfield (or list of texts)? */
  private matches(item: Row, fields: Field[], needle: string): boolean {
    return fields.some((field) => {
      if (field.native || field.trashed) return false
      // A password keeps the hash: searching in it would leak the prefix.
      if (field.format === FIELD_FORMAT.PASSWORD) return false
      return RowValues.texts(item[field.slug]).some((entry) =>
        this.fold(entry).includes(needle),
      )
    })
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const page = Math.max(1, Number(payload.page) || 1)
      const perPage = Math.max(1, Number(payload.perPage) || 50)
      const skip = (page - 1) * perPage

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

      // Shows drafts (status='draft') along with the published ones; the frontend
      // shows a badge. Hides only items in the trash (trashedAt).
      const allItems = RowEntity.restore(parent.value).groupItems(
        groupField.slug,
        { live: true },
      )

      // `search` was validated and ignored: the paginated one brought everything.
      // The items are already in memory (they live inside the row), so the filter
      // is too.
      let items = allItems
      const term = payload.search?.trim()
      if (term) {
        const needle = this.fold(term)
        items = allItems.filter((item) =>
          this.matches(item, groupFields, needle),
        )
      }

      const total = items.length
      const meta = ResponseEnvelope.buildMeta(total, { page, perPage })

      const paginated = items.slice(skip, skip + perPage)
      for (const item of paginated) {
        this.secrecy.maskPasswords(item, groupFields)
      }

      return right({ data: paginated, meta })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_PAGINATE_ERROR',
        ),
      )
    }
  }
}
