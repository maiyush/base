import type { PasswordUserRef } from '#extensions/apps/modules/passwords/passwords.types'
import type { UserRepository } from '#repositories/user/user.repository'

/** The members of a channel, as stored. */
type ChannelMembers = { owner: string; members: ReadonlyArray<string> }

/**
 * What every action of the vault shares (`backend.md` §3, template method
 * base): who is a member and the accounts behind the ids.
 *
 * Access rules (passbolt-like):
 * - owner: who created the channel. The only one who manages it (rename,
 *   delete, members).
 * - member: the owner OR someone in `members`. Reads and edits entries.
 * - a channel with `private: false` **shows up in the listing** of the
 *   workspace, and only that. Reading its passwords still takes membership.
 */
export abstract class PasswordVaultBase {
  constructor(protected readonly users: UserRepository) {}

  protected isMember(channel: ChannelMembers, userId: string): boolean {
    if (channel.owner === userId) return true
    return channel.members.includes(userId)
  }

  /**
   * Who may read the **passwords** of the channel.
   *
   * It answered `true` for every channel with `private: false`, for any
   * signed-in account. As `GET .../entries` answers `secret` and `notes`
   * **opened**, a fresh account listed the channels, took an id and read the
   * vault.
   *
   * `private: false` could not mean that. A vault has no public reading mode:
   * what it holds is the secret, and "public" there could only mean what the
   * listing already does -- the channel exists and someone may ask to join.
   * Reading is being a member, as writing always was.
   */
  protected canView(channel: ChannelMembers, userId: string): boolean {
    return this.isMember(channel, userId)
  }

  /**
   * The channel as the actor may know it, or `null`. A private channel the
   * actor is not in is hidden by the listing, so every action answers it like
   * a missing one (`backend.md` §4.6): the 403 of each action is only for a
   * channel the actor sees.
   */
  protected visibleChannel<
    TChannel extends ChannelMembers & { readonly private: boolean },
  >(channel: TChannel | null, userId: string): TChannel | null {
    if (!channel) return null
    if (channel.private && !this.isMember(channel, userId)) return null
    return channel
  }

  /** The live accounts of the ids, by id. */
  protected async resolveUsers(
    ids: ReadonlyArray<string>,
  ): Promise<Map<string, PasswordUserRef>> {
    const unique = Array.from(new Set(ids.filter(Boolean)))
    if (!unique.length) return new Map()
    const users = await this.users.listActiveViews(unique)
    return new Map(
      users.map((user) => [
        String(user._id),
        { _id: String(user._id), name: user.name, email: user.email },
      ]),
    )
  }
}
