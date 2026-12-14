import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceFieldSuggestSlugPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, { slug: string }>

@Service()
export default class WorkspaceFieldSuggestSlugUseCase {
  constructor(
    private readonly slugService: SlugService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<WorkspaceFieldSuggestSlugPayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.tableSlug)
      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      const existingSlugs = (table.fields ?? [])
        .filter((field) => !field.trashed)
        .map((field) => field.slug)

      return right({
        slug: this.slugService.unique(payload.name, existingSlugs),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > suggest-slug][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_SUGGEST_SLUG_ERROR',
        ),
      )
    }
  }
}
