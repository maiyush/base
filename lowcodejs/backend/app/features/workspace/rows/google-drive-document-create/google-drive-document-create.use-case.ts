import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowCreateException } from '#features/_shared.row-edit'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowGoogleDriveDocumentCreatePayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { GoogleDriveContract } from '#services/google-drive/google-drive.contract'
import GoogleDriveRowService from '#services/google-drive-row/google-drive-row.service'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowGoogleDriveDocumentCreatePayload

@Service()
export default class WorkspaceRowGoogleDriveDocumentCreateUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly drive: GoogleDriveContract,
    private readonly driveRow: GoogleDriveRowService,
    private readonly rowEdit: RowEditService,
    private readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    // The Google token stays out of the signals: they travel to the row services.
    const { accessToken, title, kind, ...requester } = payload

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
      if (!this.driveRow.isMapped(table.googleDriveFields)) {
        return left(
          HTTPException.UnprocessableEntity(
            t('row.google_drive_mapping_required'),
            'GOOGLE_DRIVE_MAPPING_REQUIRED',
          ),
        )
      }

      const access = await this.drive.verifyToken(accessToken)
      if (access.kind === 'not-configured') {
        return left(
          HTTPException.Conflict(
            t('row.google_drive_not_configured'),
            'GOOGLE_DRIVE_NOT_CONFIGURED',
          ),
        )
      }
      if (access.kind === 'invalid') {
        return left(
          HTTPException.Forbidden(
            t('row.google_drive_token_invalid'),
            'GOOGLE_DRIVE_TOKEN_INVALID',
          ),
        )
      }

      const document = await this.drive.createDocument(accessToken, title, kind)
      if (document.kind === 'failed') {
        return left(
          HTTPException.BadGateway(
            t('row.google_drive_unavailable'),
            'GOOGLE_DRIVE_UNAVAILABLE',
          ),
        )
      }

      const signals = rowSignals(requester)
      const result = await this.rowEdit.create({
        ...signals,
        data: this.driveRow.payloadOf(document.file, table, null),
        locale: payload.locale,
      })
      if (result.isLeft()) return left(rowCreateException(t, result.value))

      const { row, table: written } = result.value
      return right(
        await this.projection.detail(row, {
          table: written,
          actorUserId: signals.actorUserId,
          isOwner: signals.__isOwner,
          isAdministrator: signals.__isAdministrator,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > google-drive-document-create][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GOOGLE_DRIVE_DOCUMENT_CREATE_ERROR',
        ),
      )
    }
  }
}
