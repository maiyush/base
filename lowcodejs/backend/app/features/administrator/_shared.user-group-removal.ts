import type { UserGroup } from '#domain/user-group/user-group.entity'

/**
 * The ids among `groups` that may leave (to the trash or for good): the bulk
 * actions skip the rest without an error, one by one, by the same rule as the
 * single ones (`UserGroup.ensureRemovable`).
 */
export async function removableGroupIds(
  groups: ReadonlyArray<UserGroup>,
  hasMembers: (groupId: string) => Promise<boolean>,
): Promise<string[]> {
  const removable: string[] = []

  for (const group of groups) {
    const decision = group.ensureRemovable({
      hasMembers: await hasMembers(group.id),
    })
    if (decision.isRight()) removable.push(group.id)
  }

  return removable
}
