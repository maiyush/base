import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  RowRequesterSignals,
  WorkspaceRowBulkDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { relationshipDeleteException } from '#features/workspace/_shared.relationship-delete'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import I18nService from '#services/i18n/i18n.service'
import RelationshipDeletionService from '#services/relationship-deletion/relationship-deletion.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'

type Response = Either<HTTPException, { deleted: number }>

type Payload = Merge<
  WorkspaceRowBulkDeletePayload,
  Merge<OptionalActor, Pick<RowRequesterSignals, '__ownOnly'>>
>

@Service()
export default class WorkspaceRowBulkDeleteUseCase {
  constructor(
    private readonly rows: RowRepository,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly relationshipDeletion: RelationshipDeletionService,
    private readonly tables: TableRepository,
    private readonly storageReferences: StorageReferenceService,
    private readonly transaction: UnitOfWork,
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

      let creatorId: string | undefined = undefined
      if (payload.__ownOnly) creatorId = payload.actor?.id

      // Permanent deletion: the guard needs to filter first, otherwise a user
      // bulk-deletes rows they do not even see in the listing.
      const allowedIds = await this.rowAccessGuard.filterWritableIds({
        table,
        ids: payload.ids,
        actorUserId: payload.actor?.id,
        operation: 'delete',
      })

      if (allowedIds.length === 0) return right({ deleted: 0 })

      // onDelete (§9) also in the batch: RESTRICT blocks, SET_NULL/CASCADE
      // remove links and children before the permanent deletion.
      // The `Left` undoes what `onDelete` already stored in the same transaction.
      //
      // Only on the rows the delete will remove (in the trash and, for an
      // own-only member, created by the actor): the cascade used to run on
      // every id sent, so a contributor cleared links and children of other
      // users' live rows while the response said `deleted: 0`.
      const deleted = await this.transaction.run<HTTPException, number>(
        async () => {
          const target = {
            table,
            ids: allowedIds,
            ...(creatorId && { creatorId }),
          }
          const deletableIds = await this.rows.deletableIds(target)
          if (deletableIds.length === 0) return right(0)

          const onDelete = await this.relationshipDeletion.applyOnDeleteMany(
            table,
            deletableIds,
            payload.actor?.id,
          )
          if (onDelete.isLeft())
            return left(relationshipDeleteException(t, onDelete.value))
          await this.storageReferences.orphan(table, {
            _id: { $in: deletableIds },
          })
          return right(
            await this.rows.bulkDelete({ ...target, ids: deletableIds }),
          )
        },
      )
      if (deleted.isLeft()) return left(deleted.value)

      return right({ deleted: deleted.value })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > bulk-delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_BULK_DELETE_ERROR',
        ),
      )
    }
  }
}
