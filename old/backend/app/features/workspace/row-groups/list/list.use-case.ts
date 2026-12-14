import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Row,
  Merge,
  WorkspaceRowGroupListPayload,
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
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Row[]>
type Payload = Merge<WorkspaceRowGroupListPayload, RowRequester>

@Service()
export default class WorkspaceRowGroupListUseCase extends RowGroupUseCase {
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

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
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
      const items = RowEntity.restore(parent.value).groupItems(
        groupField.slug,
        {
          live: true,
        },
      )

      for (const item of items) {
        this.secrecy.maskPasswords(item, groupFields)
      }

      return right(items)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_LIST_ERROR',
        ),
      )
    }
  }
}
