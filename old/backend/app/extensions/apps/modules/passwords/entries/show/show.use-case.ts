import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordEntryBase } from '#extensions/apps/modules/passwords/entries/_shared.password-entry.base'
import type { PasswordEntry } from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

@Service()
export default class PasswordsEntryShowUseCase extends PasswordEntryBase {
  constructor(
    users: UserRepository,
    crypto: SecretCryptoContract,
    channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, crypto, channels)
  }

  /** One DECRYPTED entry, to reveal, copy or edit the password. */
  async execute(
    actor: Actor,
    channelId: string,
    entryId: string,
  ): Promise<Either<HTTPException, PasswordEntry>> {
    const t = this.i18n.translator(actor.locale)
    try {
      const channel = this.visibleChannel(
        await this.channels.findById(channelId),
        actor.id,
      )
      if (!channel) {
        return left(
          HTTPException.NotFound(
            t('ext_apps.passwords_channel_not_found'),
            'PASSWORDS_CHANNEL_NOT_FOUND',
          ),
        )
      }
      if (!this.canView(channel, actor.id)) {
        return left(
          HTTPException.Forbidden(
            t('ext_apps.passwords_channel_access_denied'),
            'PASSWORDS_CHANNEL_ACCESS_DENIED',
          ),
        )
      }

      const entry = await this.entries.findInChannel(entryId, channelId)
      if (!entry) {
        return left(
          HTTPException.NotFound(
            t('ext_apps.passwords_entry_not_found'),
            'PASSWORDS_ENTRY_NOT_FOUND',
          ),
        )
      }

      const users = await this.resolveUsers([entry.author])
      return right(this.serialize(entry, users))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > entry.show][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_entry_show_error'),
          'PASSWORDS_ENTRY_SHOW_ERROR',
        ),
      )
    }
  }
}
