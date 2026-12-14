import { left, right } from '@lowcodejs/shared'
import type { Either, User, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'

// Profile plus what the frontend gating needs, resolved in the **current
// plane** -- which is the only place where it can be resolved right:
//
//   `capabilities`: union of the permissions of the group closure, to unlock
//     navigation by capability and not by role.
//   `groupIds`:     the plane's direct groups, to evaluate the `GROUP` binding of
//     table, field and menu.
//
// The frontend recomputed both on its own, crossing
// `user.group`/`user.groups[]` -- refs of the **installation** -- with the
// current plane's `GET /user-group`. Inside an environment the two sets
// do not intersect: the capabilities came out empty and no GROUP binding was
// satisfied, so the environment member lost buttons, fields and menus the API
// would allow. It went unnoticed because MASTER and ADMINISTRATOR escape through the
// client's own slug shortcut.
type ProfileWithAccess = Merge<
  User,
  { capabilities: string[]; groupIds: string[] }
>

type Response = Either<HTTPException, ProfileWithAccess>
type Payload = WithActor

@Service()
export default class AccountProfileShowUseCase {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const user = await this.users.findActiveView(payload.actor.id)

      if (!user)
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      const capabilities = Array.from(
        await this.userGroup.resolveCapabilities(user),
      )

      // The **closure**, and not the direct groups: it is the same set that
      // `PermissionService.bindingAllows` and `MenuService.isVisible` query on the
      // other side. Mirroring here is the point -- client gating that disagrees with the
      // server hides an action the API grants.
      const groupIds = Array.from(
        await this.userGroup.resolveUserGroupIds(user),
      )

      const [shown] = await this.metadata.expose([user])
      if (!shown)
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      return right({ ...shown, capabilities, groupIds })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[account/profile > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_PROFILE_SHOW_ERROR',
        ),
      )
    }
  }
}
