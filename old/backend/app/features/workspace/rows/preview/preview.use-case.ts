import { RowValues } from '@lowcodejs/shared'
import { left, right, TitleFields } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceRowPreviewPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'

type Response = Either<HTTPException, { title: string | null; table: string }>

/**
 * Only the record title, for the shared link preview, **without** the
 * table visibility guard.
 *
 * The WhatsApp/Slack crawler is anonymous; with a per-group `VIEW_ROW` the `show`
 * answers 401 and the preview comes out generic. Product decision: whoever has the link
 * (which already carries the record `_id` or slug) can see the title. Only the
 * title and the table name -- no other field comes out of here, and the field is what
 * the table configures as the title (`TitleFields.pick`), never chosen by
 * the caller.
 */
@Service()
export default class WorkspaceRowPreviewUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<WorkspaceRowPreviewPayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      if (!payload._id && !payload.rowSlug) {
        return left(
          HTTPException.BadRequest(
            t('row.preview_target_required'),
            'ROW_PREVIEW_TARGET_REQUIRED',
          ),
        )
      }

      const table = await this.tables.activeDetailBySlug(payload.slug)

      // Same answer as an unknown row: a distinct TABLE_NOT_FOUND let an
      // anonymous caller enumerate which table slugs exist.
      if (!table) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      let query: Record<string, string> = {
        sharedRowSlug: payload.rowSlug ?? '',
      }
      if (payload._id) query = { _id: payload._id }

      const row = await this.rowService.findOne({ table, query })

      if (!row) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      const titleField = TitleFields.pick({
        layoutFieldsTitle: table.layoutFields?.title,
        rowSlugFieldId: table.rowSlugFieldId,
        fields: table.fields ?? [],
      })

      let title: string | null = null
      if (titleField) {
        const value = RowValues.text(row[titleField.slug]).trim()
        if (value) title = value
      }

      return right({ title, table: table.name })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > preview][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_PREVIEW_ERROR',
        ),
      )
    }
  }
}
