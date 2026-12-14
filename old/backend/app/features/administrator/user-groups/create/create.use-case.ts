import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorUserGroupCreatePayload,
  Either,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { UserGroup } from '#domain/user-group/user-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userGroupCreateException,
  userGroupUnheldGrantException,
} from '#features/administrator/user-groups/_shared.user-group-refusal'
import {
  UserGroupPresenter,
  type UserGroupView,
} from '#features/administrator/user-groups/user-groups.presenter'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, UserGroupView>
type Payload = Readonly<Merge<AdministratorUserGroupCreatePayload, WithActor>>

@Service()
export default class AdministratorUserGroupCreateUseCase {
  constructor(
    private readonly slugService: SlugService,
    private readonly userGroup: UserGroupService,
    private readonly authority: UserGroupAuthorityService,
    private readonly permissions: PermissionRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The same ceiling as `update`: the actor does not grant what they do not have. Without this the
   * patch guard could be bypassed in one step -- the group is born already with
   * `MANAGE_SETTINGS`, and no permission was "added" afterwards.
   */
  private async grantsBeyondActor(payload: Payload): Promise<boolean> {
    const actor = await this.users.findActiveView(payload.actor.id)

    // MASTER bypasses area capability in all the rest of the system.
    if (await this.authority.isMaster(actor)) return false

    const capabilities = await this.authority.resolveCapabilities(actor)
    const requested = await this.permissions.slugsOfActive(payload.permissions)

    // What the new group inherits when encompassing others is also granted: without
    // counting that, a group with only VIEW_TABLE that encompasses a custom group with
    // MANAGE_USERS passed the guard and delivered MANAGE_USERS.
    const inherited = await this.authority.capabilitiesOfGroups(
      payload.encompasses ?? [],
    )

    return (
      requested.some((slug) => !capabilities.has(slug)) ||
      [...inherited].some((slug) => !capabilities.has(slug))
    )
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const slug = this.slugService.normalize(payload.name)
      const encompasses = payload.encompasses ?? []

      const created = UserGroup.create(
        {
          id: this.userGroups.nextId(),
          name: payload.name,
          slug,
          description: payload.description,
          permissions: payload.permissions,
          encompasses,
        },
        {
          slugTaken: await this.userGroups.slugInUse(slug),
          unknownReference: await this.userGroup.unknownReference(payload),
          encompassedSlugs: await this.userGroups.slugsOfActive(encompasses),
        },
      )
      if (created.isLeft())
        return left(userGroupCreateException(t, created.value))

      if (await this.grantsBeyondActor(payload))
        return left(userGroupUnheldGrantException(t))

      const group = created.value
      await this.userGroups.create(group)

      // Written and not read back: the same 500 as any other failure here.
      const detail = await this.userGroups.detail(group.id)
      if (!detail)
        return left(
          HTTPException.InternalServerError(
            t('common.server_error'),
            'ADMINISTRATOR_USER_GROUP_CREATE_ERROR',
          ),
        )

      return right(UserGroupPresenter.show(detail))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      // Two simultaneous creates of one slug: the unique index refused the second.
      if (WriteRefusalError.isDuplicateKey(error))
        return left(
          userGroupCreateException(t, { code: 'USER_GROUP_SLUG_TAKEN' }),
        )
      logger.error(
        { err: error },
        '[administrator/user-groups > create][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_CREATE_ERROR',
        ),
      )
    }
  }
}
