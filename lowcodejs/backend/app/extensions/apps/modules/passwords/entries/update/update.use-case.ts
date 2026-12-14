import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordEntryBase } from '#extensions/apps/modules/passwords/entries/_shared.password-entry.base'
import type {
  PasswordEntry,
  UpdateEntryInput,
} from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import type { PasswordEntryPatch } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

@Service()
export default class PasswordsEntryUpdateUseCase extends PasswordEntryBase {
  constructor(
    users: UserRepository,
    crypto: SecretCryptoContract,
    channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, crypto, channels)
  }

  async execute(
    actor: Actor,
    channelId: string,
    entryId: string,
    input: UpdateEntryInput,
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
      // Writing requires being a member/owner, even in a public channel.
      if (!this.isMember(channel, actor.id)) {
        return left(
          HTTPException.Forbidden(
            t('ext_apps.passwords_entry_edit_members_only'),
            'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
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

      const patch: PasswordEntryPatch = {}
      if (input.title !== undefined) patch.title = input.title
      if (input.username !== undefined) patch.username = input.username ?? null
      if (input.url !== undefined) patch.url = input.url ?? null
      if (input.secret !== undefined)
        patch.secret = this.crypto.encrypt(
          input.secret,
          this.context(channelId, 'secret'),
        )
      if (input.notes !== undefined)
        patch.notes = this.crypto.encrypt(
          input.notes ?? null,
          this.context(channelId, 'notes'),
        )

      const updated = await this.entries.update(entryId, patch)
      // Password removed between the read and the write: the same 500 as the `catch`,
      // now without throwing.
      if (!updated) {
        logger.error(
          { err: 'Senha sumiu durante a atualizacao' },
          '[passwords > entry.update][error]',
        )
        return left(
          HTTPException.InternalServerError(
            t('ext_apps.passwords_entry_update_error'),
            'PASSWORDS_ENTRY_UPDATE_ERROR',
          ),
        )
      }

      const users = await this.resolveUsers([updated.author])
      return right(this.serialize(updated, users))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > entry.update][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_entry_update_error'),
          'PASSWORDS_ENTRY_UPDATE_ERROR',
        ),
      )
    }
  }
}
