import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Row as RowRecord,
  Merge,
  WorkspaceRowArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Row } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowWriteRestrictedException } from '#features/_shared.row-access-refusal'
import type { RowRequester } from '#features/workspace/_shared.row-signals'
import { rowTrashException } from '#features/workspace/rows/_shared.row-refusal'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, RowRecord>

type Payload = Merge<WorkspaceRowArchivePayload, RowRequester>

@Service()
export default class WorkspaceRowArchiveUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly nestedProjection: RowNestedProjectionService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      // It needs to see the trash to answer ALREADY_TRASHED instead of 404.
      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: payload._id,
        actorUserId: payload.actor?.id,
        includeTrashed: true,
        populate: false,
      })

      if (readable.isLeft()) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }
      const row = readable.value

      // A contributor guest only sends to the trash what they created.
      if (
        payload.__ownOnly &&
        !this.rowAccessGuard.ownsRow(row, payload.actor?.id)
      ) {
        return left(
          HTTPException.Forbidden(t('row.own_row_only_remove'), 'OWN_ROW_ONLY'),
        )
      }

      const access = await this.rowAccessGuard.assertCanWrite({
        table,
        row,
        actorUserId: payload.actor?.id,
        operation: 'delete',
      })
      if (access.isLeft()) {
        return left(rowWriteRestrictedException(t, access.value))
      }

      const trashed = Row.restore(row).sendToTrash(this.date.now())
      if (trashed.isLeft()) return left(rowTrashException(t, trashed.value))

      const updated = await this.rowService.update({
        table,
        _id: payload._id,
        data: { trashedAt: trashed.value.trashedAt },
      })

      if (!updated) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      // Without this the response carries the bcrypt hash of the PASSWORD field: the read
      // and write routes mask, these did not.
      this.secrecy.maskRow(updated, table)

      // The response follows the detail visibility, like `show` and
      // `update`: it returned a NOBODY field to whoever only has the trash.
      return right(
        await this.nestedProjection.projectDetail(updated, {
          table,
          userId: payload.actor?.id,
          isOwner: payload.__isOwner,
          isAdministrator: payload.__isAdministrator,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
