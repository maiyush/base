import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { eligibleUserIds } from '#features/administrator/_shared.user-batch'
import { userDeleteSelfException } from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserBulkDeletePayload } from '#features/administrator/users/users.validator'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserService from '#services/user/user.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, { deleted: number }>

@Service()
export default class AdministratorUserBulkDeleteUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly workspace: WorkspaceService,
    private readonly user: UserService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Readonly<AdministratorUserBulkDeletePayload>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const self = User.refuseSelfDelete(payload.ids, payload.actor.id)
      if (self.isLeft()) return left(userDeleteSelfException(t, self.value))

      // Inside an environment the bulk operation only reaches its members.
      const targetIds = await this.workspace.filterToCurrentPlane(payload.ids)

      // The same guard as the singular `send-to-trash`: only a MASTER deletes another
      // MASTER. The predicate already existed here, but only through the table link.
      const actor = await this.users.findActiveView(payload.actor.id)

      // Only what is already in the trash is deletable.
      const eligible = await eligibleUserIds(
        await this.users.listTrashedViews(targetIds),
        async (user) => {
          if (!(await this.userPolicy.delete(actor, user))) return false
          if (!(await this.userPolicy.removeAccount(actor, user))) return false

          return !(await this.user.ownsActiveTables(user._id))
        },
      )

      const deleted = await this.users.delete(eligible)

      if (deleted > 0) await this.user.dropOrphanMemberships(targetIds)

      return right({ deleted })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > bulk-delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_BULK_DELETE_ERROR',
        ),
      )
    }
  }
}
