import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { AiAccessListItem } from '#repositories/ai-access/ai-access.repository'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = Readonly<Merge<WithActor, { table: string }>>

/**
 * The listing **never** carries the `tokenHash` (`AiAccessListItem`): the
 * screen needs only the prefix to tell credentials apart.
 */
type Response = Either<HTTPException, { data: AiAccessListItem[] }>

@Service()
export default class WorkspaceAiAccessListUseCase {
  constructor(
    private readonly accesses: AiAccessRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Only the caller's credentials: managing the board is not managing
      // other people's agents.
      const data = await this.accesses.listOwnedByTable(
        payload.table,
        payload.actor.id,
      )

      return right({ data })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/ai-accesses > list][error]')

      return left(
        HTTPException.InternalServerError(
          t('ai_access.credential_list_error'),
          'WORKSPACE_AI_ACCESS_LIST_ERROR',
        ),
      )
    }
  }
}
