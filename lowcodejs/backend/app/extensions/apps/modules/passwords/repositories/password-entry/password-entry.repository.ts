/**
 * A password entry as stored: ids as text, `secret` and `notes` sealed (the
 * use-case seals and opens them; this side never sees plain text).
 */
export type PasswordEntryRecord = {
  _id: string
  channel: string
  title: string
  username: string | null
  url: string | null
  secret: string
  notes: string | null
  author: string
  createdAt: Date
  updatedAt: Date
}

/** What an update may change; `secret` and `notes` come sealed. */
export type PasswordEntryPatch = {
  title?: string
  username?: string | null
  url?: string | null
  secret?: string
  notes?: string | null
}

/** The password entries of the current workspace (`domain.md` §5). */
export abstract class PasswordEntryRepository {
  abstract countByChannel(channelId: string): Promise<number>

  /** The channel's entries, last updated first. */
  abstract listByChannel(channelId: string): Promise<PasswordEntryRecord[]>

  /** The entry, only inside that channel. */
  abstract findInChannel(
    id: string,
    channelId: string,
  ): Promise<PasswordEntryRecord | null>

  abstract create(data: {
    channel: string
    title: string
    username: string | null
    url: string | null
    secret: string
    notes: string | null
    author: string
  }): Promise<PasswordEntryRecord>

  /** The entry after the write, or `null` when it is gone. */
  abstract update(
    id: string,
    patch: PasswordEntryPatch,
  ): Promise<PasswordEntryRecord | null>

  /** Deletes the entry inside that channel; did it exist? */
  abstract deleteInChannel(id: string, channelId: string): Promise<boolean>

  /** Deletes every entry of the channel. */
  abstract deleteByChannel(channelId: string): Promise<void>
}
