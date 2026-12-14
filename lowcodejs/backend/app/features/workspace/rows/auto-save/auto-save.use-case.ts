import {
  left,
  right,
  ROW_STATUS,
  TABLE_PERMISSION,
  TableSchemas,
} from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { Row as RowEntity } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { accessDenialException } from '#features/_shared.access-refusal'
import { rowWriteRestrictedException } from '#features/_shared.row-access-refusal'
import type { WorkspaceRowAutoSavePayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import RowWriteService from '#services/row-write/row-write.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowAutoSavePayload

@Service()
export default class WorkspaceRowAutoSaveUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly nestedProjection: RowNestedProjectionService,
    private readonly rowWrite: RowWriteService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  private invalid(t: Translate, errors: Record<string, string>): HTTPException {
    return HTTPException.UnprocessableEntity(
      t('common.invalid_request'),
      'VALIDATION_ERROR',
      errors,
    )
  }

  async execute({
    locale,
    slug,
    _id: rowId,
    actor,
    __ownOnly: ownOnly,
    __isOwner: isOwner,
    __isAdministrator: isAdministrator,
    data: payload,
  }: Payload): Promise<Response> {
    const t = this.i18n.translator(locale)
    const actorId = actor?.id
    const signals = { userId: actorId, isOwner, isAdministrator }
    try {
      const table = await this.tables.activeDetailBySlug(slug)

      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      // A field hidden on the form for the requester is not stored, as in
      // create and update.
      const formHidden = await this.fieldVisibility.hiddenSlugs({
        fields: table.fields,
        context: 'form',
        ...signals,
      })
      this.fieldVisibility.project(payload, formHidden)

      // Validates only the format/type of the fields that have a real value. The
      // auto-save NEVER blocks on a missing required one: the record is
      // persisted as a draft (status='draft') with the real partial
      // data and only becomes 'published' when the user clicks Save.
      const fields = RowEntity.filledFields(table.fields, payload)

      const errors = await this.rowService.validatePayload(
        payload,
        fields,
        table.groups,
        { locale },
      )

      if (errors) return left(this.invalid(t, errors))

      const draftState = {
        status: ROW_STATUS.DRAFT,
        draftAt: this.date.now(),
      }

      // A dedicated table with all fields optional: the auto-save persists
      // partial drafts without the payload validator's requiredness. The
      // core is not touched; the original table keeps requiring
      // required on the normal create/update.
      const draftTable = TableSchemas.draft(table)
      const ctx = await this.rowAccessGuard.resolveContext(actorId)
      const tableId = table._id.toString()
      const payloadRecord = payload

      // Without this the draft stored the password in clear text **and** returned it
      // in the response. Hashing here covers both branches (create and update) in a
      // single point, before any write.
      // `stripMaskedPasswords` before the hash, as in `update`: when the
      // form returns the field with the mask (the value
      // `maskPasswords` sent), `hashPasswords` skips by equality and the
      // `••••••••` went on to the database as if it were the new password.
      this.secrecy.stripMaskedPasswords(payloadRecord, table.fields)
      await this.secrecy.hashRow(payloadRecord, table)

      if (!rowId) {
        const foreign =
          (await this.rowWrite.foreignUsers({
            payload: payloadRecord,
            fields: table.fields,
            groups: table.groups,
          })) ??
          (await this.rowWrite.foreignFiles({
            table,
            payload: payloadRecord,
            fields: table.fields,
            groups: table.groups,
            actorUserId: actorId,
          }))
        if (foreign) return left(this.invalid(t, foreign))

        const access = await this.rowAccessGuard.assertCanWrite({
          table,
          row: null,
          operation: 'create',
          payload: payloadRecord,
          ctx,
        })
        if (access.isLeft()) {
          return left(rowWriteRestrictedException(t, access.value))
        }

        const created = await this.rowService.create({
          data: {
            ...(await this.rowAccessGuard.composeSanitize(
              tableId,
              payloadRecord,
              ctx,
              table,
              'create',
              null,
            )),
            ...draftState,
            // The authenticated record is born here, as a draft, and is published
            // by `update` -- which does not touch `creator` on purpose. Without
            // storing it now, the Creator column stayed empty forever.
            // `updater` mirrors create.
            creator: actorId ?? null,
            updater: actorId ?? null,
          },
          table: draftTable,
        })

        this.secrecy.maskRow(created, table)

        // The response follows the detail visibility, like create and
        // update: the whole draft delivered a field `show` hides.
        return right(
          await this.nestedProjection.projectDetail(created, {
            table,
            ...signals,
          }),
        )
      }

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
      const row = readable.value

      // The route requires CREATE_ROW, which is what the create branch needs. With
      // `?_id=` it edits an existing row, and that is UPDATE_ROW: without this
      // decision, whoever could only create overwrote (and unpublished, through
      // `draftState`) any record of the table.
      let updateOwnOnly = ownOnly === true
      const scope = await this.permission.ownOnlyFor(
        table,
        actorId,
        TABLE_PERMISSION.UPDATE_ROW,
      )
      if (scope.isLeft()) return left(accessDenialException(t, scope.value))
      if (scope.value) updateOwnOnly = true

      // Without this any user with CREATE_ROW overwrote another's
      // draft, and `draftState` even unpublished someone else's record.
      if (updateOwnOnly && !this.rowAccessGuard.ownsRow(row, actorId))
        return left(
          HTTPException.Forbidden(t('row.own_row_only_edit'), 'OWN_ROW_ONLY'),
        )

      const foreign =
        (await this.rowWrite.foreignUsers({
          payload: payloadRecord,
          fields: table.fields,
          groups: table.groups,
          current: row,
        })) ??
        (await this.rowWrite.foreignFiles({
          table,
          payload: payloadRecord,
          fields: table.fields,
          groups: table.groups,
          current: row,
          actorUserId: actorId,
        }))
      if (foreign) return left(this.invalid(t, foreign))

      const access = await this.rowAccessGuard.assertCanWrite({
        table,
        row,
        operation: 'update',
        payload: payloadRecord,
        ctx,
      })
      if (access.isLeft()) {
        return left(rowWriteRestrictedException(t, access.value))
      }

      // A draft is the state of whoever has not published yet. A published record only
      // changes through "Salvar" (PUT, with the required ones): the auto-save stored the
      // edit in progress and, through `draftState`, unpublished the record -- the
      // screen's "Cancelar" undid nothing.
      // `status` only exists when the table has the native STATUS field; every
      // record has `draftAt` (`ROW_NATIVE_SPECS`). Without `status`, what
      // says whether it is a draft is `draftAt` -- otherwise the very draft just
      // created here became "published" on the second auto-save.
      const isDraft =
        row.status === ROW_STATUS.DRAFT ||
        (!row.status && row.draftAt !== null && row.draftAt !== undefined)
      if (!isDraft) {
        return left(HTTPException.Conflict(t('row.not_draft'), 'ROW_NOT_DRAFT'))
      }

      const updated = await this.rowService.update({
        _id: rowId.toString(),
        data: {
          ...(await this.rowAccessGuard.composeSanitize(
            tableId,
            payloadRecord,
            ctx,
            table,
            'update',
            row,
          )),
          ...draftState,
        },
        table: draftTable,
      })

      if (!updated)
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )

      this.secrecy.maskRow(updated, table)

      return right(
        await this.nestedProjection.projectDetail(updated, {
          table,
          ...signals,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > auto-save][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_AUTO_SAVE_ERROR',
        ),
      )
    }
  }
}
