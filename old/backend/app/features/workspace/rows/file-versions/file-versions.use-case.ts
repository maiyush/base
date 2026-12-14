import { left, right } from '@lowcodejs/shared'
import type { Either, Storage } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import { FileVersionField } from '#features/workspace/_shared.file-version'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import { fileFieldNotFoundException } from '#features/workspace/rows/_shared.row-refusal'
import type { WorkspaceRowFileVersionsPayload } from '#features/workspace/rows/rows.validator'
import { RowFileVersionRepository } from '#repositories/row-file-version/row-file-version.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'

export type RowFileVersionView = {
  _id: string
  createdAt: Date
  storage: Storage | null
  author: { _id: string; name: string } | null
}

type Response = Either<
  HTTPException,
  { current: Storage[]; versions: RowFileVersionView[] }
>

/**
 * The current file of a FILE field of the row and the versions it replaced,
 * newest first. The row is read by the detail, with the read guard.
 */
@Service()
export default class WorkspaceRowFileVersionsUseCase {
  constructor(
    private readonly rowDetail: RowDetailService,
    private readonly versions: RowFileVersionRepository,
    private readonly storages: StorageRepository,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WorkspaceRowFileVersionsPayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const shown = await this.rowDetail.show(rowSignals(payload))
      if (shown.isLeft()) return left(rowShowException(t, shown.value))
      const { row, table } = shown.value

      const field = FileVersionField.of(table, payload.fieldId)
      if (!field) return left(fileFieldNotFoundException(t))

      const current = await this.storagesOf(
        FileVersionField.storageIds(row[field.slug]),
      )
      const stored = await this.versions.listOf({
        table: table._id,
        row: row._id,
        field: field._id,
      })

      const names = new Map<string, string>()
      const versions: RowFileVersionView[] = []
      for (const version of stored) {
        let author: RowFileVersionView['author'] = null
        if (version.author) {
          const name = await this.authorName(version.author, names)
          if (name) author = { _id: version.author, name }
        }
        versions.push({
          _id: version._id,
          createdAt: version.createdAt,
          storage: await this.storages.findActive(version.storage),
          author,
        })
      }

      return right({ current, versions })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > file-versions][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FILE_VERSIONS_ERROR',
        ),
      )
    }
  }

  private async storagesOf(ids: ReadonlyArray<string>): Promise<Storage[]> {
    const found: Storage[] = []
    for (const id of ids) {
      const storage = await this.storages.findActive(id)
      if (storage) found.push(storage)
    }
    return found
  }

  /** The name of who sent it, one read per author. */
  private async authorName(
    id: string,
    names: Map<string, string>,
  ): Promise<string | null> {
    const known = names.get(id)
    if (known) return known
    const user = await this.users.findActiveById(id)
    if (!user) return null
    names.set(id, user.name)
    return user.name
  }
}
