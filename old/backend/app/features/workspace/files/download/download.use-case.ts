import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  DOWNLOAD_URL_TTL_SECONDS,
  StorageContract,
} from '#services/storage/storage.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type FileDownloadResponse = {
  url: string
  filename: string
  originalName: string
  mimetype: string
  size: number
  expiresIn: number
}

type Payload = Readonly<Merge<WithActor, { _id: string; download: boolean }>>
type Response = Either<HTTPException, FileDownloadResponse>

@Service()
export default class WorkspaceFileDownloadUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Any authenticated user traded an `_id` for a one-hour pre-signed URL
      // of anyone else's file. Without privilege, only one's own; the 404 of the
      // path below does not tell that the file exists.
      let owner: string | null = null
      const actor = await this.users.findActiveView(payload.actor.id)
      if (!(await this.userGroup.isPrivileged(actor))) {
        owner = payload.actor.id
      }

      const document = await this.storages.findUploaded({
        id: payload._id,
        owner,
      })

      if (!document) {
        return left(
          HTTPException.NotFound(t('common.file_not_found'), 'FILE_NOT_FOUND'),
        )
      }

      // The raw and permanent URL of the object never leaves here: what the client
      // receives expires, and the `ScopedCollection` scope already ensured that the file belongs
      // to the request's environment.
      const url = await this.storage.generatePresignedDownloadUrl({
        filename: document.filename,
        mimetype: document.mimetype,
        originalName: document.originalName,
        download: payload.download,
        expiresIn: DOWNLOAD_URL_TTL_SECONDS,
        location: document.location,
      })

      return right({
        url,
        filename: document.filename,
        originalName: document.originalName,
        mimetype: document.mimetype,
        size: document.size,
        expiresIn: DOWNLOAD_URL_TTL_SECONDS,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > download][error]')
      return left(
        HTTPException.InternalServerError(
          t('storage.file_download_error'),
          'WORKSPACE_FILE_DOWNLOAD_ERROR',
        ),
      )
    }
  }
}
