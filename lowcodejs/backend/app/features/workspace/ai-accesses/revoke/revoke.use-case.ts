import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  aiAccessNotFoundException,
  aiAccessRevokeException,
} from '#features/workspace/ai-accesses/_shared.ai-access-refusal'
import type { AiAccessRevokedView } from '#features/workspace/ai-accesses/ai-accesses.presenter'
import { AiAccessPresenter } from '#features/workspace/ai-accesses/ai-accesses.presenter'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Payload = Readonly<Merge<WithActor, { _id: string; table: string }>>

type Response = Either<HTTPException, AiAccessRevokedView>

@Service()
export default class WorkspaceAiAccessRevokeUseCase {
  constructor(
    private readonly accesses: AiAccessRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Board and owner in the lookup are not redundant: without them, knowing
      // the id would be enough to revoke the credential of another board or
      // of another person. Every miss answers the same 404.
      const access = await this.accesses.findOwned({
        id: payload._id,
        table: payload.table,
        user: payload.actor.id,
      })
      if (!access) return left(aiAccessNotFoundException(t))

      const revoked = access.revoke(this.date.now())
      if (revoked.isLeft())
        return left(aiAccessRevokeException(t, revoked.value))

      // Another request revoked it between the read and this write.
      if (!(await this.accesses.saveRevocation(access)))
        return left(aiAccessNotFoundException(t))

      return right(AiAccessPresenter.revoked(revoked.value))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/ai-accesses > revoke][error]')

      return left(
        HTTPException.InternalServerError(
          t('ai_access.credential_revoke_error'),
          'WORKSPACE_AI_ACCESS_REVOKE_ERROR',
        ),
      )
    }
  }
}
