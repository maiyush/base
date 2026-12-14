/**
 * Workspace membership in the migrations (36, 38, 40, 45): the link upsert
 * and the group id lists without repeats. Runs as a standalone script.
 */

import type { Collection, Document } from 'mongodb'

export class WorkspaceMember {
  /** Dedup by string: two equal `ObjectId`s are distinct objects. The order stays. */
  static uniqueIds<T>(ids: readonly T[]): T[] {
    const seen = new Set<string>()
    const result: T[] = []

    for (const id of ids) {
      const key = String(id)
      if (seen.has(key)) continue
      seen.add(key)
      result.push(id)
    }

    return result
  }

  /** `true` when both lists have the same ids, in the same order. */
  static sameIds(left: readonly unknown[], right: readonly unknown[]): boolean {
    if (left.length !== right.length) return false

    return left.every((id, index) => String(id) === String(right[index]))
  }

  /**
   * The account groups: the union `{group} ∪ groups`, without repeats, which is how the
   * capability closure already read access. `dropFalsy` drops a falsy id inside
   * `groups` (40 drops it; 36 does not).
   */
  static userGroupIds<T>(
    user: { group?: T | null; groups?: T[] | null },
    options: { dropFalsy?: boolean } = {},
  ): T[] {
    const all: T[] = []
    if (user.group) all.push(user.group)
    for (const id of user.groups ?? []) {
      if (options.dropFalsy && !id) continue
      all.push(id)
    }
    return WorkspaceMember.uniqueIds(all)
  }

  /**
   * Links the account to the workspace if it is not a member yet (`$setOnInsert`). Returns
   * `true` when the link was just created.
   */
  static async upsertMembership(
    members: Collection<Document>,
    input: { workspace: unknown; user: unknown; groups: unknown[]; now: Date },
  ): Promise<boolean> {
    const result = await members.updateOne(
      { workspace: input.workspace, user: input.user },
      {
        $setOnInsert: {
          workspace: input.workspace,
          user: input.user,
          groups: input.groups,
          invitedBy: null,
          trashed: false,
          trashedAt: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      },
      { upsert: true },
    )

    return result.upsertedCount > 0
  }
}
