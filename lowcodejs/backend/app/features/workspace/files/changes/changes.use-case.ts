import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Storage,
  Merge,
  WorkspaceFileChangesValidator,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  DOWNLOAD_URL_TTL_SECONDS,
  StorageContract,
  type StoragePresignedDownloadInput,
} from '#services/storage/storage.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type FileChange = Merge<
  Storage,
  {
    /** Missing when the file was deleted or the upload never completed. */
    downloadUrl: string | null
    deleted: boolean
  }
>

type FileChangesResponse = {
  data: FileChange[]
  /**
   * Mark to pass in the next `since`. It comes from the last item of the page, and not from the
   * server clock: using "now" would lose everything written between the
   * query and the response.
   */
  since: string | null
  hasMore: boolean
}

type Payload = Readonly<
  Merge<z.infer<typeof WorkspaceFileChangesValidator>, WithActor>
>
type Response = Either<HTTPException, FileChangesResponse>

/**
 * Feeds the sync agent: everything that was created, changed or
 * deleted after the given mark, already with a download URL when applicable.
 *
 * Deletion and change enter by date, and not only the creation — without that the agent
 * would never know that a file vanished from the remote.
 */
@Service()
export default class WorkspaceFileChangesUseCase {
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
      // No trash filter on purpose: a deleted file **is** a change, and
      // that is how the agent knows it needs to remove the local copy.
      // Known limit: no route trashes a Storage. `DELETE /storage/:_id`
      // deletes the document, which does not come back here, and the agent does not learn about it.
      // The route returned, to any authenticated user, 500 files per page **with a
      // one-hour pre-signed URL each** -- the files of the whole environment,
      // pageable to the end. Without privilege, only one's own.
      let owner: string | null = null
      const actor = await this.users.findActiveView(payload.actor.id)
      if (!(await this.userGroup.isPrivileged(actor))) {
        owner = payload.actor.id
      }

      // One item more than the page: it is what tells whether there is a next one.
      const documents = await this.storages.listChanges({
        owner,
        since: payload.since,
        limit: payload.perPage + 1,
      })

      const hasMore = documents.length > payload.perPage
      const page = documents.slice(0, payload.perPage)

      const downloadable = page.filter((document) => !document.trashed)
      const inputs: StoragePresignedDownloadInput[] = downloadable.map(
        (document) => ({
          filename: document.filename,
          mimetype: document.mimetype,
          originalName: document.originalName,
          expiresIn: DOWNLOAD_URL_TTL_SECONDS,
          location: document.location,
        }),
      )

      const urls = await this.storage.generatePresignedDownloadUrls(inputs)
      const urlByFilename = new Map<string, string>()
      downloadable.forEach((document, index) => {
        const url = urls[index]
        if (url) urlByFilename.set(document.filename, url)
      })

      const data = page.map((document) => ({
        ...document,
        downloadUrl: urlByFilename.get(document.filename) ?? null,
        deleted: document.trashed,
      }))

      let since: string | null = null
      const last = page.at(-1)
      if (last?.updatedAt) since = last.updatedAt.toISOString()

      return right({ data, since, hasMore })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > changes][error]')
      return left(
        HTTPException.InternalServerError(
          t('storage.file_changes_error'),
          'WORKSPACE_FILE_CHANGES_ERROR',
        ),
      )
    }
  }
}
