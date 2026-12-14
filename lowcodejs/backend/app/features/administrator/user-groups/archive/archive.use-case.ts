import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import type { UserGroup } from '#domain/user-group/user-group.entity'
import type HTTPException from '#exceptions/http.exception'
import { UserGroupTrashUseCase } from '#features/administrator/_shared.user-group-trash.base'
import {
  userGroupRemoveException,
  userGroupTrashException,
} from '#features/administrator/user-groups/_shared.user-group-refusal'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

@Service()
export default class AdministratorUserGroupArchiveUseCase extends UserGroupTrashUseCase {
  // The constructor is explicit, and not inherited: `fastify-decorators` resolves the
  // dependencies through `design:paramtypes`, which is only emitted on the decorated class.
  constructor(
    userGroups: UserGroupRepository,
    private readonly userGroup: UserGroupService,
    private readonly date: DateContract,
    i18n: I18nService,
  ) {
    super(userGroups, i18n)
  }

  protected async move(
    t: Translate,
    group: UserGroup,
  ): Promise<HTTPException | null> {
    const removable = group.ensureRemovable({
      hasMembers: await this.userGroup.hasMembers(group.id),
    })
    if (removable.isLeft()) return userGroupRemoveException(t, removable.value)

    const trashed = group.sendToTrash(this.date.now())
    if (trashed.isLeft()) return userGroupTrashException(t, trashed.value)
    return null
  }

  protected readonly logTag = '[user-groups > send-to-trash][error]'
  protected readonly errorCode = 'SEND_GROUP_TO_TRASH_ERROR'
}
