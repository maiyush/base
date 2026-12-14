import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserPresenter,
  type UserResponse,
} from '#features/_shared.user-response'
import { userNotFoundException } from '#features/administrator/users/_shared.user-refusal'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, UserResponse>
type Payload = Merge<Readonly<AdministratorUserShowPayload>, WithLocale>

@Service()
export default class AdministratorUserShowUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Inside an environment only its member is visible.
      if (!(await this.workspace.isInCurrentPlane(payload._id))) {
        return left(userNotFoundException(t))
      }

      // No trash filter: the detail screen needs to open the discarded
      // user to offer restore/delete. Writing stays forbidden;
      // `update` only reads the live account.
      const user = await this.users.detail(payload._id)

      if (!user) return left(userNotFoundException(t))

      const [shown] = await this.metadata.expose([user])
      if (!shown) return left(userNotFoundException(t))

      const response = UserPresenter.response(shown)

      // Inside an environment the additional groups live in the membership (the
      // `create` stores them there, and `user.groups` stays empty: it only keeps
      // installation refs). Without this the detail never showed the environment groups.
      const workspaceId = TenantScope.currentWorkspaceId()
      if (!workspaceId) return right(response)

      const membership = await this.members.activeDetailOf(
        workspaceId,
        payload._id,
      )
      if (!membership) return right(response)

      return right({ ...response, groups: membership.groups })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_SHOW_ERROR',
        ),
      )
    }
  }
}
