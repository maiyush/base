import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  RowRequesterSignals,
  WorkspaceRowDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { Row } from '#domain/row/row.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowWriteRestrictedException } from '#features/_shared.row-access-refusal'
import { relationshipDeleteException } from '#features/workspace/_shared.relationship-delete'
import { rowDeleteException } from '#features/workspace/rows/_shared.row-refusal'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import RelationshipDeletionService from '#services/relationship-deletion/relationship-deletion.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, null>
/** A contributor guest (`__ownOnly`) only removes their own records. */
type Payload = Merge<
  WorkspaceRowDeletePayload,
  Merge<OptionalActor, Pick<RowRequesterSignals, '__ownOnly'>>
>

@Service()
export default class WorkspaceRowDeleteUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly relationshipDeletion: RelationshipDeletionService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    private readonly users: UserRepository,
    private readonly authority: UserGroupAuthorityService,
    private readonly storageReferences: StorageReferenceService,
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

      // Loads the row only once: it serves the owner check and the guard.
      // Permanent deletion also acts on what is already in the trash.
      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: payload._id,
        actorUserId: payload.actor?.id,
        includeTrashed: true,
      })

      if (readable.isLeft()) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }
      const row = readable.value

      // A contributor guest only removes what they created.
      if (
        payload.__ownOnly &&
        !this.rowAccessGuard.ownsRow(row, payload.actor?.id)
      )
        return left(
          HTTPException.Forbidden(t('row.own_row_only_remove'), 'OWN_ROW_ONLY'),
        )

      // Only the MASTER deletes from the trash for good (USER-FLOWS, roles);
      // discarding a draft stays with REMOVE_ROW (develop audit 2026-10-26).
      if (row.trashedAt && !(await this.actorIsMaster(payload.actor?.id)))
        return left(
          HTTPException.Forbidden(
            t('row.permanent_delete_master_only'),
            'PERMANENT_DELETE_MASTER_ONLY',
          ),
        )

      const deletable = Row.restore(row).ensureDeletable()
      if (deletable.isLeft())
        return left(rowDeleteException(t, deletable.value))

      const access = await this.rowAccessGuard.assertCanWrite({
        table,
        row,
        actorUserId: payload.actor?.id,
        operation: 'delete',
      })
      if (access.isLeft()) {
        return left(rowWriteRestrictedException(t, access.value))
      }

      // onDelete (§9): RESTRICT blocks; SET_NULL/CASCADE remove links and
      // child records before removing the record itself — in the same
      // unit of work as the removal, so the child does not vanish without the parent.
      const deleted = await this.transaction.run<HTTPException, boolean>(
        async () => {
          const onDelete = await this.relationshipDeletion.applyOnDelete(
            table,
            payload._id,
            payload.actor?.id,
          )
          if (onDelete.isLeft())
            return left(relationshipDeleteException(t, onDelete.value))
          await this.storageReferences.orphan(table, { _id: payload._id })
          return right(await this.rowService.deleteOne(table, payload._id))
        },
      )
      if (deleted.isLeft()) return left(deleted.value)

      if (!deleted.value) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_DELETE_ERROR',
        ),
      )
    }
  }

  private async actorIsMaster(
    actorUserId: string | undefined,
  ): Promise<boolean> {
    if (!actorUserId) return false
    const actor = await this.users.findActiveView(actorUserId)
    return this.authority.isMaster(actor)
  }
}
