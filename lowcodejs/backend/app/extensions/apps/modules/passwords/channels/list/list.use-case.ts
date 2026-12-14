import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordChannelBase } from '#extensions/apps/modules/passwords/channels/_shared.password-channel.base'
import type { PasswordChannel } from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

@Service()
export default class PasswordsChannelListUseCase extends PasswordChannelBase {
  constructor(
    users: UserRepository,
    workspace: WorkspaceService,
    private readonly channels: PasswordChannelRepository,
    private readonly entries: PasswordEntryRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, workspace)
  }

  /** The channels the user sees (owner, member or public). */
  async execute(
    actor: Actor,
  ): Promise<Either<HTTPException, Array<PasswordChannel>>> {
    const t = this.i18n.translator(actor.locale)
    try {
      const channels = await this.channels.listVisibleTo(actor.id)

      const users = await this.resolveUsers(
        channels.flatMap((channel) => [channel.owner, ...channel.members]),
      )

      const counts = await Promise.all(
        channels.map((channel) => this.entries.countByChannel(channel._id)),
      )

      return right(
        channels.map((channel, i) =>
          this.serialize(channel, users, counts[i] ?? 0, actor.id),
        ),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > channel.list][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_channel_list_error'),
          'PASSWORDS_CHANNEL_LIST_ERROR',
        ),
      )
    }
  }
}
