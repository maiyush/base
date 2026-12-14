import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { relationshipDeleteException } from '#features/workspace/_shared.relationship-delete'
import type { WorkspaceRowPurgePayload } from '#features/workspace/rows/rows.validator'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import I18nService from '#services/i18n/i18n.service'
import RelationshipDeletionService from '#services/relationship-deletion/relationship-deletion.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'

type Payload = WorkspaceRowPurgePayload
type Response = Either<HTTPException, { deleted: number }>

@Service()
export default class WorkspaceRowPurgeUseCase {
  constructor(
    private readonly rowService: RowService,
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

      const ctx = await this.rowAccessGuard.resolveContext(payload.actor?.id)
      const guardQuery = await this.rowAccessGuard.composeListQuery(
        table._id.toString(),
        {},
        ctx,
        table,
      )

      // Without an active guard (or privileged) it keeps the direct deleteMany, which is much
      // cheaper than enumerating the whole trash — but only when there is no
      // relationship at all on the table: with a live definition onDelete needs
      // the ids, and skipping that left an orphan link and bypassed RESTRICT.
      const hasRelationships = await this.relationshipDeletion.hasDefinitions(
        table._id.toString(),
      )

      if (Object.keys(guardQuery).length === 0 && !hasRelationships) {
        await this.storageReferences.orphan(table, {
          trashedAt: { $ne: null },
          ...(creatorId && { creator: creatorId }),
        })
        const deleted = await this.rows.emptyTrash(table, creatorId)
        return right({ deleted })
      }

      // Own-only (CONTRIBUTOR): the cascade and the delete act on the same
      // set. Without the creator cut, `applyOnDeleteMany` ran the onDelete of
      // every user's trashed rows while only the actor's were deleted.
      const trashed = await this.rowService.findMany({
        table,
        rawFilters: { trashed: 'true' },
        guardQuery: { ...guardQuery, ...(creatorId && { creator: creatorId }) },
        skip: 0,
        // 0 = no limit (the driver, and the Postgres collection, understand it that way).
        limit: 0,
      })

      const ids = trashed.map((row) => row._id.toString())
      if (ids.length === 0) return right({ deleted: 0 })

      await this.storageReferences.orphan(table, { _id: { $in: ids } })

      // The `Left` undoes what `onDelete` already stored in the same transaction.
      const deleted = await this.transaction.run<HTTPException, number>(
        async () => {
          const onDelete = await this.relationshipDeletion.applyOnDeleteMany(
            table,
            ids,
            payload.actor?.id,
          )
          if (onDelete.isLeft())
            return left(relationshipDeleteException(t, onDelete.value))
          return right(
            await this.rows.bulkDelete({
              table,
              ids,
              ...(creatorId && { creatorId }),
            }),
          )
        },
      )
      if (deleted.isLeft()) return left(deleted.value)

      return right({ deleted: deleted.value })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > purge][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_PURGE_ERROR',
        ),
      )
    }
  }
}
