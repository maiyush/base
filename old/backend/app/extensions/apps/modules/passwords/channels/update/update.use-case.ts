import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordChannelBase } from '#extensions/apps/modules/passwords/channels/_shared.password-channel.base'
import type {
  PasswordChannel,
  UpdateChannelInput,
} from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import type { PasswordChannelPatch } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

@Service()
export default class PasswordsChannelUpdateUseCase extends PasswordChannelBase {
  constructor(
    users: UserRepository,
    workspace: WorkspaceService,
    private readonly channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, workspace)
  }

  async execute(
    actor: Actor,
    channelId: string,
    input: UpdateChannelInput,
  ): Promise<Either<HTTPException, PasswordChannel>> {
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
      if (channel.owner !== actor.id) {
        return left(
          HTTPException.Forbidden(
            t('ext_apps.passwords_channel_edit_owner_only'),
            'PASSWORDS_CHANNEL_OWNER_REQUIRED',
          ),
        )
      }

      const patch: PasswordChannelPatch = {}
      if (input.name !== undefined) patch.name = input.name
      if (input.description !== undefined)
        patch.description = input.description ?? null
      if (input.private !== undefined) patch.private = input.private
      if (input.members !== undefined) {
        // Ensures the owner is always present (cannot remove themselves from the channel).
        patch.members = Array.from(
          new Set([channel.owner, ...(await this.knownMembers(input.members))]),
        )
      }

      const updated = await this.channels.update(channelId, patch)
      // Channel removed between the read and the write: the same 500 as the `catch`,
      // now without throwing.
      if (!updated) {
        logger.error(
          { err: 'Canal sumiu durante a atualizacao' },
          '[passwords > channel.update][error]',
        )
        return left(
          HTTPException.InternalServerError(
            t('ext_apps.passwords_channel_update_error'),
            'PASSWORDS_CHANNEL_UPDATE_ERROR',
          ),
        )
      }

      const count = await this.entries.countByChannel(channelId)
      const users = await this.resolveUsers([updated.owner, ...updated.members])
      return right(this.serialize(updated, users, count))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > channel.update][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_channel_update_error'),
          'PASSWORDS_CHANNEL_UPDATE_ERROR',
        ),
      )
    }
  }
}
