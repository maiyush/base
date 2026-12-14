import { left, right, ROW_STATUS } from '@lowcodejs/shared'
import type { Either, Row, RowFieldGroupItem } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Row as RowEntity } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowParentWriteException } from '#features/_shared.row-access-refusal'
import { tableLookupException } from '#features/_shared.table-refusal'
import { RowGroupUseCase } from '#features/workspace/_shared.row-group.base'
import type { WorkspaceRowGroupUpdatePayload } from '#features/workspace/row-groups/row-groups.validator'
import { TableRepository } from '#repositories/table/table.repository'
import FieldValidationService from '#services/field-validation/field-validation.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import RowWriteService from '#services/row-write/row-write.service'

type Response = Either<HTTPException, RowFieldGroupItem | Row>
type Payload = WorkspaceRowGroupUpdatePayload

@Service()
export default class WorkspaceRowGroupUpdateUseCase extends RowGroupUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly fieldValidation: FieldValidationService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    protected readonly tables: TableRepository,
    protected readonly fieldVisibility: FieldVisibilityService,
    private readonly rowWrite: RowWriteService,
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
      const { table, groupField, group, groupFields } = resolved.value

      if (!group) {
        return left(
          HTTPException.NotFound(
            t('common.group_not_found'),
            'GROUP_NOT_FOUND',
          ),
        )
      }

      const errors = await this.rowService.validatePayload(
        payload.data,
        groupFields,
        table.groups,
        {
          skipMissing: true,
          locale: payload.locale,
        },
      )

      if (errors) {
        return left(
          HTTPException.UnprocessableEntity(
            t('common.invalid_request'),
            'VALIDATION_ERROR',
            errors,
          ),
        )
      }

      // The rules configured on the subfield (NOT_EMPTY, IS_EMAIL...) run on the
      // item as they run on the row: before, only the shape was checked.
      const ruleErrors = await this.fieldValidation.validate(
        payload.data,
        { ...table, fields: groupFields },
        { skipMissing: true, locale: payload.locale },
      )
      if (ruleErrors) {
        return left(
          HTTPException.UnprocessableEntity(
            t('common.invalid_request'),
            'VALIDATION_ERROR',
            ruleErrors,
          ),
        )
      }

      this.secrecy.stripMaskedPasswords(payload.data, groupFields)
      await this.secrecy.hashPasswords(payload.data, groupFields)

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

      // A contributor guest only changes items of the parent row they created.
      if (
        payload.__ownOnly &&
        !this.rowAccessGuard.ownsRow(existingRow, payload.actor?.id)
      )
        return left(
          HTTPException.Forbidden(t('common.own_row_only'), 'OWN_ROW_ONLY'),
        )

      const denied = await this.rowAccessGuard.assertCanWriteParentRow({
        table,
        row: existingRow,
        actorUserId: payload.actor?.id,
        operation: 'update',
      })
      if (denied) return left(rowParentWriteException(t, denied))

      // Checks whether the item exists in the row. The item read from the database may carry the
      // raw ObjectId; `findGroupItem` compares through the `String()` of both.
      const currentItem = RowEntity.restore(existingRow).findGroupItem(
        groupField.slug,
        payload.itemId,
      )

      if (!currentItem)
        return left(
          HTTPException.NotFound(t('row.item_not_found'), 'ITEM_NOT_FOUND'),
        )

      // A new USER value must be a member of the workspace, and a
      // new FILE value the actor's upload or one it reads here.
      const foreign =
        (await this.rowWrite.foreignUsers({
          payload: payload.data,
          fields: groupFields,
          current: currentItem,
        })) ??
        (await this.rowWrite.foreignFiles({
          table,
          payload: payload.data,
          fields: groupFields,
          current: currentItem,
          actorUserId: payload.actor?.id,
          groupFieldSlug: groupField.slug,
        }))
      if (foreign)
        return left(
          HTTPException.UnprocessableEntity(
            t('common.invalid_request'),
            'VALIDATION_ERROR',
            foreign,
          ),
        )

      // The item already arrives separated in `payload.data`: there is no control key
      // to destructure outside of it.
      const itemData: RowFieldGroupItem = { ...payload.data }

      // The act of saving via update publishes the group item (draft -> published).
      itemData.status = ROW_STATUS.PUBLISHED
      itemData.draftAt = null

      const row = await this.rowService.updateGroupItem({
        table,
        rowId: payload.rowId,
        groupFieldSlug: groupField.slug,
        itemId: payload.itemId,
        data: itemData,
      })

      const updatedItem = RowEntity.restore(row).findGroupItem(
        groupField.slug,
        payload.itemId,
      )

      if (updatedItem) {
        this.secrecy.maskPasswords(updatedItem, groupFields)
        return right(updatedItem)
      }

      // Without the item found again the response is the parent row, and it carries the
      // password fields of the table and of every group.
      this.secrecy.maskRow(row, table)

      return right(row)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_UPDATE_ERROR',
        ),
      )
    }
  }
}
