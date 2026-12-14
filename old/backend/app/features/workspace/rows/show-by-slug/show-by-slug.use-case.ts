import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { left, right, TitleFields } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowShowBySlugPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowShowBySlugPayload

@Service()
export default class WorkspaceRowShowBySlugUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly projection: RowProjectionService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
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

      // It asks through `TitleFields.rowSlugField`, and not through the raw `rowSlugFieldId`: since
      // the title field also feeds the slug, a table may have
      // records with `sharedRowSlug` and a null `rowSlugFieldId` -- and the old
      // guard would refuse with 400 a link the API itself issued.
      const slugField = TitleFields.rowSlugField({
        layoutFieldsTitle: table.layoutFields?.title,
        rowSlugFieldId: table.rowSlugFieldId,
        fields: table.fields ?? [],
      })

      if (!slugField) {
        return left(
          HTTPException.BadRequest(
            t('row.table_slug_field_not_configured'),
            'TABLE_SLUG_FIELD_NOT_CONFIGURED',
          ),
        )
      }

      let row = await this.rowService.findOne({
        table,
        query: { sharedRowSlug: payload.rowSlug },
      })

      // A table configured before the backfill (or whose backfill failed on the
      // update): the old rows still have a null `sharedRowSlug`. Fills
      // and tries again; the link by `_id` stays valid as the last
      // resort, for the record without a value in the slug field.
      if (!row && (await this.rowService.backfillSlugs(table)) > 0) {
        row = await this.rowService.findOne({
          table,
          query: { sharedRowSlug: payload.rowSlug },
        })
      }
      if (!row && OBJECT_ID_REGEX.test(payload.rowSlug)) {
        row = await this.rowService.findOne({
          table,
          query: { _id: payload.rowSlug },
        })
      }

      if (!row) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      // The read guard and the private forum channel, both as 404 (and not
      // 403) so as not to leak the record's existence.
      const denied = await this.rowAccessGuard.assertCanReadParentRow({
        table,
        row,
        actorUserId: payload.actor?.id,
      })
      if (denied)
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )

      return right(
        await this.projection.detail(row, {
          table,
          actorUserId: payload.actor?.id,
          isOwner: payload.isOwner,
          isAdministrator: payload.isAdministrator,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > show-by-slug][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_SHOW_BY_SLUG_ERROR',
        ),
      )
    }
  }
}
