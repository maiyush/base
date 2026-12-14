import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'

import type { Locale, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { UserGroup } from '#domain/user-group/user-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import type I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>

/**
 * Sending the group to the trash and taking it out of it are the same procedure: find
 * the group, ask the entity for the transition and store. The group is looked up in both
 * states: the one on the other side is a state 409, said by the entity, and not
 * the 404 of the non-existent one (`backend.md` §7). The two
 * use-cases repeated the global `try`, the lookup and the write, differing in the
 * origin, in the transition and in the error code.
 *
 * The subclasses declare the constructor and call `super`:
 * `fastify-decorators` resolves through `design:paramtypes`, which is only emitted on the
 * decorated class.
 */
export abstract class UserGroupTrashUseCase {
  constructor(
    protected readonly userGroups: UserGroupRepository,
    protected readonly i18n: I18nService,
  ) {}

  /** Applies the transition, or the refusal as HTTP. */
  protected abstract move(
    t: Translate,
    group: UserGroup,
  ): Promise<HTTPException | null>
  protected abstract readonly logTag: string
  protected abstract readonly errorCode: string

  async execute(payload: {
    readonly _id: string
    readonly locale: Locale
  }): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const group =
        (await this.userGroups.findActiveById(payload._id)) ??
        (await this.userGroups.findTrashedById(payload._id))
      if (!group) {
        return left(
          HTTPException.NotFound(
            t('common.group_not_found'),
            'USER_GROUP_NOT_FOUND',
          ),
        )
      }

      const refused = await this.move(t, group)
      if (refused) return left(refused)

      await this.userGroups.save(group)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, this.logTag)
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          this.errorCode,
        ),
      )
    }
  }
}
