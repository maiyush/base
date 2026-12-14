import {
  GoogleDriveMappingDefaults,
  STORAGE_OPTIMIZATION,
  left,
  right,
} from '@lowcodejs/shared'
import type {
  Either,
  GoogleDriveInsertFailure,
  GoogleDriveInsertResult,
  Row,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowCreateException } from '#features/_shared.row-edit'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowGoogleDriveInsertPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { GoogleDriveContract } from '#services/google-drive/google-drive.contract'
import type { GoogleDriveFile } from '#services/google-drive/google-drive.contract'
import GoogleDriveRowService from '#services/google-drive-row/google-drive-row.service'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'
import { StorageContract } from '#services/storage/storage.contract'

type Response = Either<HTTPException, GoogleDriveInsertResult>

type Payload = WorkspaceRowGoogleDriveInsertPayload

/** `image/png` -> `png`: the extension the copied thumbnail is named with. */
const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

@Service()
export default class WorkspaceRowGoogleDriveInsertUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly drive: GoogleDriveContract,
    private readonly driveRow: GoogleDriveRowService,
    private readonly storage: StorageContract,
    private readonly rowEdit: RowEditService,
    private readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    // The Google token stays out of the signals: they travel to the row services.
    const { accessToken, fileIds, ...requester } = payload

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

      // A repeated id would fetch the file twice and create two rows.
      const found = await this.drive.getFiles(accessToken, [
        ...new Set(fileIds),
      ])
      if (found.kind === 'failed') {
        return left(
          HTTPException.BadGateway(
            t('row.google_drive_unavailable'),
            'GOOGLE_DRIVE_UNAVAILABLE',
          ),
        )
      }

      const signals = rowSignals(requester)
      const created: Row[] = []
      const failed: GoogleDriveInsertFailure[] = found.missing.map(
        (fileId) => ({ fileId, name: null }),
      )

      // In sequence: each `create` runs `beforeSave` and the member notification, and the order
      // the user picked is the order of the rows.
      for (const file of found.files) {
        let thumbnailId: string | null = null
        if (GoogleDriveMappingDefaults.of(table.googleDriveFields).thumbnail)
          thumbnailId = await this.copyThumbnail(
            accessToken,
            file,
            signals.actorUserId,
          )

        const result = await this.rowEdit.create({
          ...signals,
          data: this.driveRow.payloadOf(file, table, thumbnailId),
          locale: payload.locale,
        })

        if (result.isLeft()) {
          // One file the table refuses must not lose the others: the answer lists it.
          const refusal = rowCreateException(t, result.value)
          logger.warn(
            { code: refusal.code, fileId: file.id },
            '[workspace/rows > google-drive-insert][refused]',
          )
          // The thumbnail was copied before the write: a refused row must not leave it behind.
          if (thumbnailId) await this.storage.destroyBuffer(thumbnailId)
          failed.push({ fileId: file.id, name: file.name })
          continue
        }

        const { row, table: written } = result.value
        created.push(
          await this.projection.detail(row, {
            table: written,
            actorUserId: signals.actorUserId,
            isOwner: signals.__isOwner,
            isAdministrator: signals.__isAdministrator,
          }),
        )
      }

      return right({ created, failed })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > google-drive-insert][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_GOOGLE_DRIVE_INSERT_ERROR',
        ),
      )
    }
  }

  /**
   * The thumbnail link is short-lived, so the image is copied into the Storage and the row keeps
   * the Storage id. No thumbnail (or no writer) is not a failure: the row is created without it.
   */
  private async copyThumbnail(
    accessToken: string,
    file: GoogleDriveFile,
    ownerId: string | undefined,
  ): Promise<string | null> {
    if (!file.thumbnailLink || !ownerId) return null

    const thumbnail = await this.drive.downloadThumbnail(
      accessToken,
      file.thumbnailLink,
    )
    if (thumbnail.kind !== 'image') return null

    const extension = EXTENSION_BY_MIME[thumbnail.mimeType] ?? 'png'
    try {
      return await this.storage.saveBuffer({
        buffer: thumbnail.bytes,
        originalName: `${file.id}-capa.${extension}`,
        mimetype: thumbnail.mimeType,
        ownerId,
        // Already small (Google serves ~220px): there is nothing to optimize, and the caller
        // would have to enqueue the conversion job.
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
      })
    } catch (error) {
      // A Storage that refuses the write (a volume without permission, a bucket down) costs the
      // cover, not the row: before, it took the whole insert down with a 500 (seen on dev).
      logger.warn(
        { err: error, fileId: file.id },
        '[workspace/rows > google-drive-insert][thumbnail-not-saved]',
      )
      return null
    }
  }
}
