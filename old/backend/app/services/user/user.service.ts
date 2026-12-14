import { Service } from 'fastify-decorators'

import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'

/**
 * What the account asks of other aggregates. No contract (`solid.md` §2): no
 * I/O of its own. Persistence is the `UserRepository`, the rules of the
 * account are the `User` entity's, and the hash is the `PasswordService`'s.
 */
@Service()
export default class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly tables: TableRepository,
    private readonly members: WorkspaceMemberRepository,
  ) {}

  /**
   * Deletes the workspace memberships of the accounts of these ids that no
   * longer exist: deleting the account does not reach `workspace-members`, and
   * the membership was left with an orphan `user`.
   */
  async dropOrphanMemberships(ids: ReadonlyArray<string>): Promise<void> {
    if (ids.length === 0) return

    const alive = await this.users.existingIdsAmong(ids)
    const gone = ids.filter((id) => !alive.has(id))

    if (gone.length > 0) await this.members.deleteOfUsers(gone)
  }

  /**
   * Does the account own a live table, **in any workspace**? Deleting the
   * account is an action of the instance.
   */
  async ownsActiveTables(userId: string): Promise<boolean> {
    return this.tables.ownsActiveTables(userId)
  }
}
