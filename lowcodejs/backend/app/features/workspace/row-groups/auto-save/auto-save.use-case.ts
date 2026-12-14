import { left, right, ROW_STATUS, TableSchemas } from '@lowcodejs/shared'
import type { Either, Row, RowFieldGroupItem, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Row as RowEntity } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowParentWriteException } from '#features/_shared.row-access-refusal'
import { tableLookupException } from '#features/_shared.table-refusal'
import { RowGroupUseCase } from '#features/workspace/_shared.row-group.base'
import type { WorkspaceRowGroupAutoSavePayload } from '#features/workspace/row-groups/row-groups.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import RowWriteService from '#services/row-write/row-write.service'

type Response = Either<HTTPException, RowFieldGroupItem | Row>
type Payload = WorkspaceRowGroupAutoSavePayload

@Service()
export default class WorkspaceRowGroupAutoSaveUseCase extends RowGroupUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    protected readonly tables: TableRepository,
    protected readonly fieldVisibility: FieldVisibilityService,
    private readonly rowWrite: RowWriteService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // No `console.log` of the payload: the password hash only happens later, so
      // the clear-text password ended up in the log.
      const {
        slug,
        rowId,
        groupSlug,
        _id: itemId,
        actor,
        __ownOnly: ownOnly,
        data: body,
      } = payload
      const actorId = actor?.id

      // Resolves through the same path as the siblings: it is `resolveGroup` that checks
      // the visibility of the group field.
      const resolved = await this.resolveGroup(slug, groupSlug, {
        context: 'form',
        actorUserId: actorId,
        isOwner: payload.__isOwner,
        isAdministrator: payload.__isAdministrator,
      })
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

      // Validates only the format/type of the fields that have a real value. The
      // group auto-save NEVER blocks on a missing required one: the item is
      // persisted as a draft (status='draft') with the real partial data.
      const fieldsWithValue = RowEntity.filledFields(groupFields, body)

      const errors = await this.rowService.validatePayload(
        body,
        fieldsWithValue,
        table.groups,
        { locale: payload.locale },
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

      const draftState = {
        status: ROW_STATUS.DRAFT,
        draftAt: this.date.now(),
      }

      // A dedicated table with all fields optional: the draft writes without the
      // store's requiredness. The original table keeps requiring required
      // on the normal operations.
      const draftTable = TableSchemas.draft(table)

      // The parent row must exist and allow writing on both paths (create and
      // update item), with ownership and guard checked.
      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: rowId,
        actorUserId: actorId,
      })

      if (readable.isLeft())
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      const parentRow = readable.value

      if (ownOnly && !this.rowAccessGuard.ownsRow(parentRow, actorId))
        return left(
          HTTPException.Forbidden(t('common.own_row_only'), 'OWN_ROW_ONLY'),
        )

      const denied = await this.rowAccessGuard.assertCanWriteParentRow({
        table,
        row: parentRow,
        actorUserId: actorId,
        operation: 'update',
      })
      if (denied) return left(rowParentWriteException(t, denied))

      // A new USER value must be a member of the workspace, and a
      // new FILE value the actor's upload or one it reads here.
      let currentItem: Row | undefined = undefined
      if (itemId)
        currentItem = RowEntity.restore(parentRow).findGroupItem(
          groupField.slug,
          itemId,
        )
      const foreign =
        (await this.rowWrite.foreignUsers({
          payload: body,
          fields: groupFields,
          current: currentItem,
        })) ??
        (await this.rowWrite.foreignFiles({
          table,
          payload: body,
          fields: groupFields,
          current: currentItem,
          actorUserId: actorId,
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

      // `stripMaskedPasswords` before the hash, as in `update`: when the
      // form returns the field with the mask (the value
      // `maskPasswords` sent), `hashPasswords` skips by equality and the
      // `••••••••` went on to the database as if it were the new password.
      this.secrecy.stripMaskedPasswords(body, groupFields)
      await this.secrecy.hashPasswords(body, groupFields)

      if (!itemId) {
        const row = await this.rowService.addGroupItem({
          table: draftTable,
          rowId,
          groupFieldSlug: groupField.slug,
          data: {
            ...body,
            status: draftState.status,
            draftAt: draftState.draftAt.toISOString(),
            creator: actorId ?? null,
          },
        })

        const created = RowEntity.restore(row).lastGroupItem(groupField.slug)

        if (created) {
          this.secrecy.maskPasswords(created, groupFields)
          return right(created)
        }

        // Without the item found again the response is the parent row, and it carries the
        // password fields of the table and of every group.
        this.secrecy.maskRow(row, table)

        return right(row)
      }

      if (!RowEntity.restore(parentRow).findGroupItem(groupField.slug, itemId))
        return left(
          HTTPException.NotFound(t('row.item_not_found'), 'ITEM_NOT_FOUND'),
        )

      // A published item stays published: the auto-save writes what changed but
      // does not send it back to draft. Before, each keystroke on a published
      // item "unpublished" it (audit 2026-10-26).
      let itemState: {
        status: ValueOf<typeof ROW_STATUS>
        draftAt: string | null
      } = {
        status: draftState.status,
        draftAt: draftState.draftAt.toISOString(),
      }
      if (currentItem?.status === ROW_STATUS.PUBLISHED)
        itemState = { status: ROW_STATUS.PUBLISHED, draftAt: null }

      const row = await this.rowService.updateGroupItem({
        table: draftTable,
        rowId,
        groupFieldSlug: groupField.slug,
        itemId,
        data: { ...body, ...itemState },
      })

      const updated = RowEntity.restore(row).findGroupItem(
        groupField.slug,
        itemId,
      )

      if (updated) {
        this.secrecy.maskPasswords(updated, groupFields)
        return right(updated)
      }

      // Without the item found again the response is the parent row, and it carries the
      // password fields of the table and of every group.
      this.secrecy.maskRow(row, table)

      return right(row)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/row-groups > auto-save][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GROUP_AUTO_SAVE_ERROR',
        ),
      )
    }
  }
}
