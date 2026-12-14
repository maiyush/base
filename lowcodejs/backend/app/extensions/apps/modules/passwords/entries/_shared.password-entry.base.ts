import { PasswordVaultBase } from '#extensions/apps/modules/passwords/_shared.password-vault.base'
import type {
  PasswordEntry,
  PasswordEntrySummary,
  PasswordUserRef,
} from '#extensions/apps/modules/passwords/passwords.types'
import type { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import type { PasswordEntryRecord } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import type { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

/**
 * What the entry actions share: the channel they live in and the sealed
 * fields (`backend.md` §3, template method base).
 */
export abstract class PasswordEntryBase extends PasswordVaultBase {
  constructor(
    users: UserRepository,
    protected readonly crypto: SecretCryptoContract,
    protected readonly channels: PasswordChannelRepository,
  ) {
    super(users)
  }

  /**
   * The AAD of a sealed field: channel + field name.
   *
   * It binds the ciphertext to its place. Without it, the `notes` of an entry
   * copied into the `secret` of another opened normally -- whoever wrote
   * straight to the collection moved secrets between channels without the
   * key. The channel of an entry never changes (`update` does not take it),
   * so binding to it leaves nothing unreadable later.
   */
  protected context(channelId: string, field: 'secret' | 'notes'): string {
    return `senhas:${channelId}:${field}`
  }

  /** Opens the sealed fields and shapes the response. */
  protected serialize(
    entry: PasswordEntryRecord,
    users: Map<string, PasswordUserRef>,
  ): PasswordEntry {
    return {
      _id: entry._id,
      channel: entry.channel,
      title: entry.title,
      username: entry.username,
      url: entry.url,
      // An unreadable entry answers empty instead of taking the whole list down.
      secret:
        this.crypto.decrypt(
          entry.secret,
          this.context(entry.channel, 'secret'),
        ) ?? '',
      notes: this.crypto.decrypt(
        entry.notes,
        this.context(entry.channel, 'notes'),
      ),
      author: users.get(entry.author) ?? entry.author,
      createdAt: entry.createdAt.toISOString(),
      updatedAt: entry.updatedAt.toISOString(),
    }
  }

  /** The entry without the `secret`, for the listing. */
  protected summarize(
    entry: PasswordEntryRecord,
    users: Map<string, PasswordUserRef>,
  ): PasswordEntrySummary {
    const { secret: _secret, ...summary } = this.serialize(entry, users)
    return summary
  }
}
