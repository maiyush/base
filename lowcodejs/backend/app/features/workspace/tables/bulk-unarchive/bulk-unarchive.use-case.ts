import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceTableBulkUnarchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { modified: number; skipped?: string[] }>
type Payload = Merge<WorkspaceTableBulkUnarchivePayload, WithActor>

@Service()
export default class WorkspaceTableBulkUnarchiveUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Only restores tables in the trash whose slug does NOT collide with an
      // active table. The slug is the dynamic collection key; restoring an already active slug
      // would duplicate the records and leave two equal tables in the list.
      const skipped: string[] = []
      const eligible: string[] = []

      // The route has no `:slug` and the guard loads no table: without the owner in the
      // predicate, the body ids restored someone else's whole trash.
      for (const table of await this.tables.findTrashedByIds(payload.ids)) {
        if (!table.isOwnedBy(payload.actor.id)) continue

        const restored = table.restoreFromTrash({
          slugActive: await this.tables.activeSlugTaken(table.slug),
        })
        if (restored.isRight()) {
          eligible.push(table.id)
          continue
        }

        skipped.push(table.slug)
      }

      const modified = await this.tables.restore(eligible)

      return right({ modified, ...(skipped.length > 0 && { skipped }) })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > bulk-unarchive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_BULK_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
