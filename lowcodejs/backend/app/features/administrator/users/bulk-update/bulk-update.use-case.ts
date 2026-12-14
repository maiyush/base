import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { eligibleUserIds } from '#features/administrator/_shared.user-batch'
import type { AdministratorUserBulkUpdatePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorUserBulkUpdateUseCase {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserBulkUpdatePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Never changes the status of the user themselves (avoids self-lockout when
      // deactivating oneself, including on "select all").
      // Inside an environment only its member is changeable.
      let targetIds = await this.workspace.filterToCurrentPlane([
        ...User.othersThan(payload.ids, payload.actor.id),
      ])

      // The same guard as the singular `update`: whoever is not MASTER does not touch a
      // privileged account. The batch only skipped MASTER, and a user manager
      // deactivated the administrators in bulk.
      const actor = await this.users.findActiveView(payload.actor.id)

      if (!(await this.userGroup.isMaster(actor))) {
        // The status belongs to the account, global: inside an environment, whoever only
        // manages users in it does not deactivate an account that exists outside it.
        targetIds = await eligibleUserIds(
          await this.users.listActiveViews(targetIds),
          async (target) =>
            (await this.userPolicy.update(actor, target)) &&
            (await this.userPolicy.updateCredentials(actor, target)),
        )
      }

      if (targetIds.length === 0) {
        return right({ modified: 0 })
      }

      // Deactivating ends the open sessions, as in the singular update: without the
      // new generation the old cookie became valid again on reactivation.
      const modified = await this.users.changeStatus(
        targetIds,
        payload.status,
        User.statusEndsSessions(payload.status),
      )

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > bulk-update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_BULK_UPDATE_ERROR',
        ),
      )
    }
  }
}
