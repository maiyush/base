import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { eligibleUserIds } from '#features/administrator/_shared.user-batch'
import { userTrashSelfException } from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserBulkArchivePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorUserBulkArchiveUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserBulkArchivePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const self = User.refuseSelfTrash(payload.ids, payload.actor.id)
      if (self.isLeft()) return left(userTrashSelfException(t, self.value))

      // Inside an environment the bulk operation only reaches its members.
      const targetIds = await this.workspace.filterToCurrentPlane(payload.ids)

      // The singular route refuses with `CANNOT_TRASH_MASTER`; in bulk the ids went
      // straight to `updateMany`, and `PATCH /users/bulk-archive
      // {"ids":[masterId]}` brought down the super admin. Here MASTER leaves the
      // batch, instead of a 403 over the whole batch. For whoever is not MASTER every
      // privileged account leaves, as on the singular route.
      const actor = await this.users.findActiveView(payload.actor.id)

      const eligible = await eligibleUserIds(
        await this.users.listActiveViews(targetIds),
        // A shared account leaves the batch, like a privileged one.
        async (user) =>
          (await this.userPolicy.trash(actor, user)) &&
          (await this.userPolicy.removeAccount(actor, user)),
      )

      // The trash brings down the already issued sessions of the discarded accounts, in the
      // same write (the same rule as the singular `send-to-trash`).
      const modified = await this.users.trash(eligible, this.date.now())

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/users > bulk-archive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_BULK_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
