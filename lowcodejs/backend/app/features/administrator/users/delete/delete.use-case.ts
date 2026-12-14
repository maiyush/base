import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userDeleteSelfException,
  userNotFoundException,
  userRemovalInstallationOnlyException,
  userRestoreException,
} from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserDeletePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import UserService from '#services/user/user.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserDeleteUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly user: UserService,
    private readonly users: UserRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Deletes an account from the trash for good, with its memberships.
   *
   * Compensation (decision #69, Mongo without a transaction): a re-runnable
   * destructive operation, so the root goes last -- the memberships first,
   * then the account. A failure midway leaves the account in the trash, and a
   * second call finds it there and finishes.
   */
  async execute(
    payload: Readonly<AdministratorUserDeletePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const self = User.refuseSelfDelete([payload._id], payload.actor.id)
      if (self.isLeft()) return left(userDeleteSelfException(t, self.value))

      // Inside an environment only its member is a legitimate target.
      if (!(await this.workspace.isInCurrentPlane(payload._id))) {
        return left(userNotFoundException(t))
      }

      // Only what is in the trash leaves for good: the active account is a state 409,
      // said by the entity, and not the 404 of the non-existent one (`backend.md` §7).
      const user =
        (await this.users.findTrashedById(payload._id)) ??
        (await this.users.findActiveById(payload._id))

      if (!user) {
        return left(userNotFoundException(t))
      }

      const purgeable = user.ensurePurgeable()
      if (purgeable.isLeft())
        return left(userRestoreException(t, purgeable.value))

      // The same guard as `bulk-delete`: only MASTER deletes a MASTER account. The
      // singular did not have it, and the super admin account, once in the trash,
      // left for good at the hands of whoever only has MANAGE_USERS.
      const actor = await this.users.findActiveView(payload.actor.id)
      const target = await this.users.detail(user.id)
      if (!(await this.userPolicy.delete(actor, target))) {
        return left(
          HTTPException.Forbidden(
            t('user.cannot_delete_master'),
            'CANNOT_DELETE_MASTER',
          ),
        )
      }

      // Deleting the account deletes its memberships in every environment.
      if (!(await this.userPolicy.removeAccount(actor, target))) {
        return left(userRemovalInstallationOnlyException(t))
      }

      // Deleting the account is an instance action: the table it owns may
      // be in any environment.
      if (await this.user.ownsActiveTables(user.id)) {
        return left(
          HTTPException.Conflict(t('user.owner_of_tables'), 'OWNER_OF_TABLES'),
        )
      }

      // Root last: the other order left memberships with an orphan `user`
      // and an account the retry no longer found.
      return await this.transaction.run<HTTPException, null>(async () => {
        // The delete does not reach `workspace-members`: without this the membership
        // stays with an orphan `user` in every environment the account was a member of.
        await this.members.deleteOfUsers([user.id])

        await this.users.deleteById(user.id)

        return right(null)
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_DELETE_ERROR',
        ),
      )
    }
  }
}
