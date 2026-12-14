import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Row,
  Merge,
  WorkspaceRowGroupShowPayload,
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

type Response = Either<HTTPException, Row>
type Payload = Merge<WorkspaceRowGroupShowPayload, RowRequester>

@Service()
export default class WorkspaceRowGroupShowUseCase extends RowGroupUseCase {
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
          context: 'detail',
          actorUserId: payload.actor?.id,
          isOwner: payload.__isOwner,
          isAdministrator: payload.__isAdministrator,
        },
      )
      if (resolved.isLeft())
        return left(tableLookupException(t, resolved.value))
      const { table, groupField, groupFields } = resolved.value

      // The parent row with the literal 404 here, before the item 404: it is the order in
      // which the OpenAPI generator describes the two.
      const row = await this.rowService.findOne({
        table,
        query: { _id: payload.rowId },
      })

      if (!row)
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )

      const denied = await this.rowAccessGuard.assertCanReadParentRow({
        table,
        row,
        actorUserId: payload.actor?.id,
      })
      if (denied)
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )

      const item = RowEntity.restore(row).findGroupItem(
        groupField.slug,
        payload.itemId,
      )

      if (!item)
        return left(
          HTTPException.NotFound(t('row.item_not_found'), 'ITEM_NOT_FOUND'),
        )

      this.secrecy.maskPasswords(item, groupFields)

      return right(item)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_SHOW_ERROR',
        ),
      )
    }
  }
}
