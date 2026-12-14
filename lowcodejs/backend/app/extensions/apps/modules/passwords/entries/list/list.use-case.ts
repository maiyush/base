import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordEntryBase } from '#extensions/apps/modules/passwords/entries/_shared.password-entry.base'
import type { PasswordEntrySummary } from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

@Service()
export default class PasswordsEntryListUseCase extends PasswordEntryBase {
  constructor(
    users: UserRepository,
    crypto: SecretCryptoContract,
    channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, crypto, channels)
  }

  /** The entries of a channel the user may see, without the `secret`. */
  async execute(
    actor: Actor,
    channelId: string,
  ): Promise<Either<HTTPException, Array<PasswordEntrySummary>>> {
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

      const entries = await this.entries.listByChannel(channelId)

      const users = await this.resolveUsers(
        entries.map((entry) => entry.author),
      )
      return right(entries.map((entry) => this.summarize(entry, users)))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > entry.list][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_entry_list_error'),
          'PASSWORDS_ENTRY_LIST_ERROR',
        ),
      )
    }
  }
}
