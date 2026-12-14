import { AREA_CAPABILITY } from '@lowcodejs/shared'
import type { Extension } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { UserRepository } from '#repositories/user/user.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

/**
 * Who reads the `tableSettings` of an extension: the per-table configuration (in
 * row-access, the matrix of who sees what) belongs to whoever edits it, MASTER or
 * `MANAGE_PLUGINS`. The routes that return extensions (`active`, `list`,
 * `toggle`) require other capabilities, and each one decided on its own:
 * only `active` cut it, and the list and the toggle handed the matrix to whoever only
 * had `MANAGE_TOOLS`.
 */
@Service()
export default class ExtensionSettingsVisibilityService {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
  ) {}

  /** The extensions with empty `tableSettings` when the actor does not administer it. */
  async project<T extends Pick<Extension, 'tableSettings'>>(
    extensions: T[],
    actorUserId: string,
  ): Promise<T[]> {
    const user = await this.users.findActiveView(actorUserId)
    // The installation MASTER enters an environment where it is not a member, and there the
    // plan closure comes back empty. Same bypass as `PermissionMiddleware`.
    if (await this.userGroup.isMaster(user)) return extensions
    const capabilities = await this.userGroup.resolveCapabilities(user)
    if (capabilities.has(AREA_CAPABILITY.MANAGE_PLUGINS)) return extensions
    return extensions.map((extension) => ({ ...extension, tableSettings: {} }))
  }
}
