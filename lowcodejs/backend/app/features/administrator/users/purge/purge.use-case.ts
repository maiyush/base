import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { eligibleUserIds } from '#features/administrator/_shared.user-batch'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserService from '#services/user/user.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, { deleted: number }>

@Service()
export default class AdministratorUserPurgeUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly user: UserService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithActor): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The same guard as `bulk-delete`: only MASTER deletes a MASTER account.
      const actor = await this.users.findActiveView(payload.actor.id)

      // Inside an environment emptying the trash only reaches its members.
      // `null` = installation plane, where the whole trash is the right target.
      const memberIds = await this.workspace.currentPlaneMemberIds()
      let members: Set<string> | null = null
      if (memberIds) members = new Set(memberIds)

      const candidates = await this.users.trashedIds()

      const eligible = await eligibleUserIds(
        await this.users.listTrashedViews(null),
        async (user) => {
          if (members && !members.has(user._id)) return false
          if (!(await this.userPolicy.delete(actor, user))) return false
          if (!(await this.userPolicy.removeAccount(actor, user))) return false

          return !(await this.user.ownsActiveTables(user._id))
        },
      )

      const deleted = await this.users.delete(eligible)

      if (deleted > 0) await this.user.dropOrphanMemberships(candidates)

      return right({ deleted })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > purge][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_PURGE_ERROR',
        ),
      )
    }
  }
}
