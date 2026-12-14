import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserGroupDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  userGroupNotFoundException,
  userGroupNotTrashedException,
  userGroupRemoveException,
} from '#features/administrator/user-groups/_shared.user-group-refusal'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserGroupDeleteUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly userGroup: UserGroupService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<AdministratorUserGroupDeletePayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The live one too: a group out of the trash is a 409 of state, not
      // the 404 of one that does not exist (`backend.md` §7).
      const group =
        (await this.userGroups.findTrashedById(payload._id)) ??
        (await this.userGroups.findActiveById(payload._id))
      if (!group) return left(userGroupNotFoundException(t))

      const purgeable = group.ensurePurgeable()
      if (purgeable.isLeft())
        return left(userGroupNotTrashedException(t, purgeable.value))

      const removable = group.ensureRemovable({
        hasMembers: await this.userGroup.hasMembers(group.id),
      })
      if (removable.isLeft())
        return left(userGroupRemoveException(t, removable.value))

      await this.userGroups.delete([group.id])

      // The delete does not clean references: the id stayed in the `encompasses` of whoever
      // encompassed this group.
      await this.userGroups.dropDanglingEncompasses([group.id])

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-groups > delete][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_DELETE_ERROR',
        ),
      )
    }
  }
}
