import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userNotFoundException,
  userRemovalInstallationOnlyException,
  userTrashException,
  userTrashSelfException,
} from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserArchivePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserArchiveUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserArchivePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const self = User.refuseSelfTrash([payload._id], payload.actor.id)
      if (self.isLeft()) return left(userTrashSelfException(t, self.value))

      // Inside an environment only its member is a legitimate target.
      if (!(await this.workspace.isInCurrentPlane(payload._id))) {
        return left(userNotFoundException(t))
      }

      const user = await this.users.findActiveById(payload._id)

      if (!user) {
        // Tells "already in the trash" (409) from "does not exist" (404): sending
        // to the trash again is the transition the entity refuses.
        const trashed = await this.users.findTrashedById(payload._id)
        if (trashed) {
          const again = trashed.trash(this.date.now())
          if (again.isLeft()) return left(userTrashException(t, again.value))
        }

        return left(userNotFoundException(t))
      }

      // Privilege through the group closure (not through the JWT role): only a MASTER
      // discards a privileged account (MASTER or ADMINISTRATOR), the same yardstick
      // as editing — whoever cannot edit the target cannot bring it down.
      const actor = await this.users.findActiveView(payload.actor.id)
      const target = await this.users.findActiveView(user.id)
      const allowed = await this.userPolicy.trash(actor, target)
      if (!allowed) {
        return left(
          HTTPException.Forbidden(
            t('user.cannot_trash_privileged'),
            'CANNOT_TRASH_MASTER',
          ),
        )
      }

      // The account in the trash leaves every environment, not only this one.
      if (!(await this.userPolicy.removeAccount(actor, target))) {
        return left(userRemovalInstallationOnlyException(t))
      }

      // The new generation brings down what was already issued (the entity bumps it).
      const trashed = user.trash(this.date.now())
      if (trashed.isLeft()) return left(userTrashException(t, trashed.value))

      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!(await this.users.save(user))) return left(userNotFoundException(t))

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
