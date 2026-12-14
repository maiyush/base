/** A channel (vault) as stored: ids as text. */
export type PasswordChannelRecord = {
  _id: string
  name: string
  description: string | null
  private: boolean
  owner: string
  members: string[]
  createdAt: Date
  updatedAt: Date
}

/** What an update may change; members already include the owner. */
export type PasswordChannelPatch = {
  name?: string
  description?: string | null
  private?: boolean
  members?: string[]
}

/** The password channels of the current workspace (`domain.md` §5). */
export abstract class PasswordChannelRepository {
  /**
   * The channels the user sees in the listing: owner, member, or not
   * private. Last updated first.
   */
  abstract listVisibleTo(userId: string): Promise<PasswordChannelRecord[]>

  abstract findById(id: string): Promise<PasswordChannelRecord | null>

  abstract create(data: {
    name: string
    description: string | null
    private: boolean
    owner: string
    members: string[]
  }): Promise<PasswordChannelRecord>

  /** The channel after the write, or `null` when it is gone. */
  abstract update(
    id: string,
    patch: PasswordChannelPatch,
  ): Promise<PasswordChannelRecord | null>

  abstract delete(id: string): Promise<void>
}
