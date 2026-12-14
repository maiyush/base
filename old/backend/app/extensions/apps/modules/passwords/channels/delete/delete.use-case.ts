import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordChannelBase } from '#extensions/apps/modules/passwords/channels/_shared.password-channel.base'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

@Service()
export default class PasswordsChannelDeleteUseCase extends PasswordChannelBase {
  constructor(
    users: UserRepository,
    workspace: WorkspaceService,
    private readonly channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {
    super(users, workspace)
  }

  /** Permanent deletion of the channel and of ALL its entries (hard delete). */
  async execute(
    actor: Actor,
    channelId: string,
  ): Promise<Either<HTTPException, { _id: string }>> {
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
            t('ext_apps.passwords_channel_delete_owner_only'),
            'PASSWORDS_CHANNEL_OWNER_REQUIRED',
          ),
        )
      }

      // Compensation without a transaction (Mongo, DECISIONS #69): the channel, the
      // root, goes last. If it fails, the entries may be gone but the channel is still
      // there, and running the delete again finishes the job
      // (`backend-fastify.md` §4, destructive and re-runnable).
      return await this.transaction.run<HTTPException, { _id: string }>(
        async () => {
          await this.entries.deleteByChannel(channelId)
          await this.channels.delete(channelId)

          return right({ _id: channelId })
        },
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > channel.remove][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_channel_remove_error'),
          'PASSWORDS_CHANNEL_REMOVE_ERROR',
        ),
      )
    }
  }
}
