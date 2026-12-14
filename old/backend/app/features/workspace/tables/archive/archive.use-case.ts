import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Table as Entity,
  Merge,
  WorkspaceTableArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  tableNotFoundException,
  tableTrashException,
} from '#features/workspace/tables/_shared.table-refusal'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceTableArchivePayload, WithLocale>

@Service()
export default class WorkspaceTableArchiveUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.findBySlug(payload.slug)

      if (!table) return left(tableNotFoundException(t))

      const trashed = table.sendToTrash(this.date.now())
      if (trashed.isLeft()) return left(tableTrashException(t, trashed.value))

      const updated = await this.tables.save(table)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updated) return left(tableNotFoundException(t))

      return right(updated)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
