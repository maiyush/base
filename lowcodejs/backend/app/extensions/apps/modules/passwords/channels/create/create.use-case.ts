import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PasswordChannelBase } from '#extensions/apps/modules/passwords/channels/_shared.password-channel.base'
import type {
  CreateChannelInput,
  PasswordChannel,
} from '#extensions/apps/modules/passwords/passwords.types'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

@Service()
export default class PasswordsChannelCreateUseCase extends PasswordChannelBase {
  constructor(
    users: UserRepository,
    workspace: WorkspaceService,
    private readonly channels: PasswordChannelRepository,
    private readonly i18n: I18nService,
  ) {
    super(users, workspace)
  }

  async execute(
    actor: Actor,
    input: CreateChannelInput,
  ): Promise<Either<HTTPException, PasswordChannel>> {
    const t = this.i18n.translator(actor.locale)
    try {
      // The owner is always a member: we include them in the (deduplicated) list so that
      // they show in the UI and the member count stays consistent.
      const members = Array.from(
        new Set([actor.id, ...(await this.knownMembers(input.members))]),
      )

      const created = await this.channels.create({
        name: input.name,
        description: input.description ?? null,
        private: input.private,
        owner: actor.id,
        members,
      })

      const users = await this.resolveUsers(members)
      return right(this.serialize(created, users, 0))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[passwords > channel.create][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.passwords_channel_create_error'),
          'PASSWORDS_CHANNEL_CREATE_ERROR',
        ),
      )
    }
  }
}
