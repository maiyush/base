import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import { RowEditUseCase } from '#features/_shared.row-edit.base'
import { FileVersionField } from '#features/workspace/_shared.file-version'
import {
  fileFieldNotFoundException,
  fileVersionStorageUnknownException,
} from '#features/workspace/rows/_shared.row-refusal'
import type { WorkspaceRowFileVersionCreatePayload } from '#features/workspace/rows/rows.validator'
import { RowFileVersionRepository } from '#repositories/row-file-version/row-file-version.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

/**
 * "Enviar nova versão": the new file (already sent through the `/files`
 * multipart) becomes the field's, and the ones it replaces go into the
 * version list. The write goes through the common edit (write guard,
 * validation, `beforeSave`), like editing the row on the screen. Nothing is
 * deleted from the storage.
 */
@Service()
export default class WorkspaceRowFileVersionCreateUseCase extends RowEditUseCase {
  // Explicit constructor: see `WorkspaceRowUpdateUseCase`.
  constructor(
    protected readonly rowEdit: RowEditService,
    protected readonly projection: RowProjectionService,
    private readonly rowDetail: RowDetailService,
    private readonly versions: RowFileVersionRepository,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(
    payload: WorkspaceRowFileVersionCreatePayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The read with the reader signals: who does not see the row gets 404.
      const shown = await this.rowDetail.show({
        slug: payload.slug,
        _id: payload._id,
        actorUserId: payload.actor.id,
        isOwner: payload.__isOwner,
        isAdministrator: payload.__isAdministrator,
      })
      if (shown.isLeft()) return left(rowShowException(t, shown.value))
      const { row, table } = shown.value

      const field = FileVersionField.of(table, payload.fieldId)
      if (!field) return left(fileFieldNotFoundException(t))

      // Only a file the account itself sent: the id of someone else's
      // attachment would put another person's file on the row.
      const owned = await this.storages.uploadedOwnedIds(
        [payload.storage],
        payload.actor.id,
      )
      if (!owned.has(payload.storage))
        return left(fileVersionStorageUnknownException(t))

      const previous = FileVersionField.storageIds(row[field.slug])
      const edited = await this.editRow(t, {
        slug: payload.slug,
        _id: payload._id,
        data: { [field.slug]: [payload.storage] },
        actorUserId: payload.actor.id,
        ...(payload.__ownOnly && { __ownOnly: true }),
        __isOwner: payload.__isOwner,
        __isAdministrator: payload.__isAdministrator,
        locale: payload.locale,
      })
      if (edited.isLeft()) return left(edited.value)

      for (const storage of previous) {
        if (storage === payload.storage) continue
        await this.versions.add({
          table: table._id,
          row: payload._id,
          field: field._id,
          storage,
          author: payload.actor.id,
        })
      }

      return right(edited.value)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > file-version-create][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FILE_VERSION_CREATE_ERROR',
        ),
      )
    }
  }
}
