import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  User,
  Merge,
  AdministratorUserGroupUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import type {
  UserGroup,
  UserGroupHierarchy,
} from '#domain/user-group/user-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userGroupChangeException,
  userGroupEditException,
  userGroupOwnException,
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
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, UserGroupView>
type Payload = Readonly<Merge<AdministratorUserGroupUpdatePayload, WithActor>>

@Service()
export default class AdministratorUserGroupUpdateUseCase {
  constructor(
    private readonly userGroup: UserGroupService,
    private readonly authority: UserGroupAuthorityService,
    private readonly permissions: PermissionRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The actor does not grant what they do not have. `$set: payload` stored arbitrary
   * `permissions[]`, so `MANAGE_USER_GROUPS` was enough to write
   * `MANAGE_USERS` + `MANAGE_SETTINGS` into a group and chain up to MASTER.
   *
   * Only what the edit **adds** counts: keeping the permission the group already
   * had is not granting, and refusing that would break editing the name of a group
   * stronger than the actor.
   */
  private async grantsBeyondActor(
    payload: Payload,
    current: UserGroup,
    actor: User | null,
  ): Promise<boolean> {
    const capabilities = await this.authority.resolveCapabilities(actor)

    if (payload.permissions) {
      const added = current.addedPermissions(payload.permissions)
      if (added.length > 0) {
        const addedSlugs = await this.permissions.slugsOfActive(added)
        if (addedSlugs.some((slug) => !capabilities.has(slug))) return true
      }
    }

    // Encompassing a group grants its closure. Only what the edit
    // adds counts: what the group already had (direct or inherited) is not a grant.
    if (payload.encompasses) {
      const addedGroups = current.addedEncompasses(payload.encompasses)
      if (addedGroups.length > 0) {
        const inherited = await this.authority.capabilitiesOfGroups(addedGroups)
        const own = await this.authority.capabilitiesOfGroups([current.id])
        const granted = [...inherited].filter((slug) => !own.has(slug))
        if (granted.some((slug) => !capabilities.has(slug))) return true
      }
    }

    return false
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.userGroups.findActiveById(payload._id)

      if (!group) return left(this.userGroupNotFound(t))

      const editable = group.ensureEditable()
      if (editable.isLeft())
        return left(userGroupEditException(t, editable.value))

      // Authorization before payload validation: an actor who may not edit
      // this group must not learn what in the payload would be refused.
      const actor = await this.users.findActiveView(payload.actor.id)

      // MASTER bypasses area capability in all the rest of the system; here
      // the two guards below hold with the same rule.
      const actorIsMaster = await this.authority.isMaster(actor)

      // Editing a group of one's own closure is editing one's own authority: with
      // `MANAGE_USER_GROUPS` the actor added a permission to the group they
      // themselves satisfy and promoted themselves in the same request.
      let own: ReadonlySet<string> | null = null
      if (!actorIsMaster) own = await this.authority.resolveUserGroupIds(actor)

      const notOwn = group.ensureNotHeldBy(own)
      if (notOwn.isLeft()) return left(userGroupOwnException(t, notOwn.value))

      if (
        !actorIsMaster &&
        (await this.grantsBeyondActor(payload, group, actor))
      )
        return left(userGroupUnheldGrantException(t))

      // The cycle check walks the live hierarchy only when new edges come.
      let hierarchy: UserGroupHierarchy = new Map()
      if (payload.encompasses && payload.encompasses.length > 0)
        hierarchy = await this.userGroups.hierarchyOfActive()

      const changed = group.change(
        {
          name: payload.name,
          description: payload.description,
          permissions: payload.permissions,
          encompasses: payload.encompasses,
        },
        {
          unknownReference: await this.userGroup.unknownReference(payload),
          encompassedSlugs: await this.userGroups.slugsOfActive(
            payload.encompasses ?? [],
          ),
          hierarchy,
        },
      )
      if (changed.isLeft())
        return left(userGroupChangeException(t, changed.value))

      await this.userGroups.save(group)

      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      const updated = await this.userGroups.detail(group.id)
      if (!updated) return left(this.userGroupNotFound(t))

      return right(UserGroupPresenter.show(updated))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-groups > update][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_UPDATE_ERROR',
        ),
      )
    }
  }

  private userGroupNotFound(t: Translate): HTTPException {
    return HTTPException.NotFound(
      t('user_group.not_found'),
      'USER_GROUP_NOT_FOUND',
    )
  }
}
