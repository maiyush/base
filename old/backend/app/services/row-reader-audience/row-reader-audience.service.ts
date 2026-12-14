import { TABLE_PERMISSION, UserRoles } from '@lowcodejs/shared'
import type { Row, Table, User } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/**
 * Who reads a record: the VIEW_ROW capability on the table (group, guest
 * profile, public) and the row guard (folder, private channel, "own only").
 * The same rule serves the mention notification and the Kanban `@` picker, so
 * the picker does not offer whom the notification would drop.
 */
@Service()
export default class RowReaderAudienceService {
  constructor(
    private readonly permission: PermissionService,
    private readonly rowAccessGuard: RowAccessGuardService,
  ) {}

  async canRead(user: User, table: Table, row: Row): Promise<boolean> {
    const userId = String(user._id)
    const access = await this.permission.authorize({
      table,
      userId,
      userRole: UserRoles.resolve(user),
      user,
      requiredPermission: TABLE_PERMISSION.VIEW_ROW,
      httpMethod: 'GET',
    })
    if (!access.allowed) return false
    const hidden = await this.rowAccessGuard.assertCanReadParentRow({
      table,
      row,
      actorUserId: userId,
    })
    return hidden === null
  }
}
