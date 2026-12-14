import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userNotFoundException,
  userRestoreException,
} from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserUnarchivePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserUnarchiveUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserUnarchivePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Inside an environment only its member is restorable.
      if (!(await this.workspace.isInCurrentPlane(payload._id))) {
        return left(userNotFoundException(t))
      }

      // The live one too: restoring it is a 409 of state, said by the
      // entity, not the 404 of a missing account.
      const user =
        (await this.users.findTrashedById(payload._id)) ??
        (await this.users.findActiveById(payload._id))

      if (!user) {
        return left(userNotFoundException(t))
      }

      // Restoring is the inverse of discarding, and the same yardstick holds: a
      // privileged account a MASTER discarded only comes back at the hands of a MASTER.
      const allowed = await this.userPolicy.trash(
        await this.users.findActiveView(payload.actor.id),
        await this.users.detail(user.id),
      )
      if (!allowed) {
        return left(
          HTTPException.Forbidden(
            t('user.cannot_restore_privileged'),
            'CANNOT_RESTORE_PRIVILEGED',
          ),
        )
      }

      const restored = user.restoreFromTrash()
      if (restored.isLeft())
        return left(userRestoreException(t, restored.value))

      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!(await this.users.save(user))) return left(userNotFoundException(t))

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > unarchive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
