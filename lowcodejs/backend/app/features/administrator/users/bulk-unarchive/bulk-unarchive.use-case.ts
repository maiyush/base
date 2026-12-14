import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { eligibleUserIds } from '#features/administrator/_shared.user-batch'
import type { AdministratorUserBulkUnarchivePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorUserBulkUnarchiveUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserBulkUnarchivePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Inside an environment the bulk operation only reaches its members.
      const targetIds = await this.workspace.filterToCurrentPlane(payload.ids)

      // The discard yardstick holds for the way back: a privileged account
      // only leaves the batch at the hands of a MASTER, as in `bulk-trash`.
      const actor = await this.users.findActiveView(payload.actor.id)

      // `create` refuses an already registered e-mail; restoring from the trash got in
      // under that rule and left two accounts with the same e-mail, which is
      // the key of sign-in and recovery.
      const eligible = await eligibleUserIds(
        await this.users.listTrashedViews(targetIds),
        async (user) => {
          if (!(await this.userPolicy.trash(actor, user))) return false
          return !(await this.users.activeEmailTaken(user.email))
        },
      )

      const modified = await this.users.restore(eligible)

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/users > bulk-unarchive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_BULK_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
