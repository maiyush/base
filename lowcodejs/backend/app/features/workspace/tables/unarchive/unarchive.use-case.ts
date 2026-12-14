import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Table as Entity,
  Merge,
  WorkspaceTableUnarchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  tableNotFoundException,
  tableRestoreException,
} from '#features/workspace/tables/_shared.table-refusal'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceTableUnarchivePayload, WithLocale>

@Service()
export default class WorkspaceTableUnarchiveUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Explicitly looks for the table in the trash: another active one may coexist
      // with the same slug (a leftover of old imports), and findBySlug without a
      // filter would return either of the two. Without it in the trash, the active one
      // answers that it is not there.
      const table =
        (await this.tables.findTrashedBySlug(payload.slug)) ??
        (await this.tables.findActiveBySlug(payload.slug))

      if (!table) return left(tableNotFoundException(t))

      // Prevents restoring when an active table with the same slug already exists;
      // restoring would duplicate the dynamic collection (keyed by the slug).
      const restored = table.restoreFromTrash({
        slugActive: await this.tables.activeSlugTaken(payload.slug),
      })
      if (restored.isLeft())
        return left(tableRestoreException(t, restored.value))

      const updated = await this.tables.save(table)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updated) return left(tableNotFoundException(t))

      return right(updated)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > unarchive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
