import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceRowGroupDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowParentWriteException } from '#features/_shared.row-access-refusal'
import { tableLookupException } from '#features/_shared.table-refusal'
import { RowGroupUseCase } from '#features/workspace/_shared.row-group.base'
import type { RowRequester } from '#features/workspace/_shared.row-signals'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

type Response = Either<HTTPException, null>
// A contributor guest (`__ownOnly`): only removes items of their own parent row.
type Payload = Merge<WorkspaceRowGroupDeletePayload, RowRequester>

@Service()
export default class WorkspaceRowGroupDeleteUseCase extends RowGroupUseCase {
  constructor(
    private readonly rowService: RowService,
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
          context: 'form',
          actorUserId: payload.actor?.id,
          isOwner: payload.__isOwner,
          isAdministrator: payload.__isAdministrator,
        },
      )
      if (resolved.isLeft())
        return left(tableLookupException(t, resolved.value))
      const { table, groupField } = resolved.value

      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: payload.rowId,
        actorUserId: payload.actor?.id,
      })

      if (readable.isLeft())
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      const existingRow = readable.value

      // A contributor guest only removes items of the parent row they created.
      if (
        payload.__ownOnly &&
        !this.rowAccessGuard.ownsRow(existingRow, payload.actor?.id)
      )
        return left(
          HTTPException.Forbidden(t('row.own_row_only_remove'), 'OWN_ROW_ONLY'),
        )

      const denied = await this.rowAccessGuard.assertCanWriteParentRow({
        table,
        row: existingRow,
        actorUserId: payload.actor?.id,
        operation: 'delete',
      })
      if (denied) return left(rowParentWriteException(t, denied))

      const deleted = await this.rowService.deleteGroupItem({
        table,
        rowId: payload.rowId,
        groupFieldSlug: groupField.slug,
        itemId: payload.itemId,
      })

      if (!deleted)
        return left(
          HTTPException.NotFound(t('row.item_not_found'), 'ITEM_NOT_FOUND'),
        )

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_DELETE_ERROR',
        ),
      )
    }
  }
}
