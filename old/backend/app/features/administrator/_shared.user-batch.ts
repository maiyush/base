import type { User } from '@lowcodejs/shared'

/**
 * The ids of the accounts a batch reaches, asked one by one in the order
 * read: the guard of each batch (privilege, shared account, owned tables) is
 * the action's; the loop that applies it is here, once for every batch.
 */
export async function eligibleUserIds(
  users: ReadonlyArray<User>,
  isEligible: (user: User) => Promise<boolean>,
): Promise<string[]> {
  const eligible: string[] = []
  for (const user of users) {
    if (await isEligible(user)) eligible.push(user._id)
  }
  return eligible
}
