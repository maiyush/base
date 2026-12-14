import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import type { UserGroup } from '#domain/user-group/user-group.entity'
import type HTTPException from '#exceptions/http.exception'
import { UserGroupTrashUseCase } from '#features/administrator/_shared.user-group-trash.base'
import {
  userGroupEditException,
  userGroupNotTrashedException,
} from '#features/administrator/user-groups/_shared.user-group-refusal'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'

@Service()
export default class AdministratorUserGroupUnarchiveUseCase extends UserGroupTrashUseCase {
  // The constructor is explicit, and not inherited: `fastify-decorators` resolves the
  // dependencies through `design:paramtypes`, which is only emitted on the decorated class.
  constructor(userGroups: UserGroupRepository, i18n: I18nService) {
    super(userGroups, i18n)
  }

  protected move(
    t: Translate,
    group: UserGroup,
  ): Promise<HTTPException | null> {
    const editable = group.ensureEditable()
    if (editable.isLeft())
      return Promise.resolve(userGroupEditException(t, editable.value))

    const restored = group.restoreFromTrash()
    if (restored.isLeft())
      return Promise.resolve(userGroupNotTrashedException(t, restored.value))
    return Promise.resolve(null)
  }

  protected readonly logTag = '[user-groups > remove-from-trash][error]'
  protected readonly errorCode = 'REMOVE_GROUP_FROM_TRASH_ERROR'
}
