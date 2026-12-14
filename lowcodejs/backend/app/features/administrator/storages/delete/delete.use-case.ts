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
import { StorageContract } from '#services/storage/storage.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Payload = Readonly<Merge<WithActor, { _id: string }>>
type Response = Either<HTTPException, null>

@Service()
export default class AdministratorStorageDeleteUseCase {
  constructor(
    private readonly service: StorageContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly references: StorageReferenceService,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute({ _id, actor }: Payload): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      // Any authenticated user deleted any file of the environment,
      // permanently -- and the record leaves the database along with the binary. The owner
      // keeps deleting their own; a privileged one (MASTER/ADMINISTRATOR in the group
      // closure) keeps cleaning everyone's. For the rest the file does not
      // exist: 404 instead of 403 does not tell that it exists.
      let owner: string | null = null
      const user = await this.users.findActiveView(actor.id)
      if (!(await this.userGroup.isPrivileged(user))) {
        owner = actor.id
      }

      const storage = await this.storages.findVisible({ id: _id, owner })

      if (!storage) {
        return left(
          HTTPException.NotFound(
            t('common.file_not_found'),
            'STORAGE_NOT_FOUND',
          ),
        )
      }

      // The removal is permanent and takes the binary along: without this question, the
      // attachment of a live row vanished and the row stayed with an id that no longer
      // resolves -- with no warning on the screen and nothing to restore from. Whoever wants
      // to delete takes the attachment off the row first.
      if (await this.references.isReferencedByRow(_id)) {
        return left(
          HTTPException.Conflict(t('storage.in_use'), 'STORAGE_IN_USE'),
        )
      }

      // Binary first: if the driver fails, the record stays and the delete
      // can be retried. The other order lost the only pointer to the binary.
      await this.service.delete(storage.filename)
      await this.storages.delete(_id)
      this.metaCache.invalidate(storage.filename)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/storages > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_STORAGE_DELETE_ERROR',
        ),
      )
    }
  }
}
