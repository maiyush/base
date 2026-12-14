import { left, right } from '@lowcodejs/shared'
import type { Either, Table, Workspace, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Origins } from '#core/origin'
import type { WithActor } from '#core/validator'
import { AiAccess } from '#domain/ai-access/ai-access.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { aiAccessIssueException } from '#features/workspace/ai-accesses/_shared.ai-access-refusal'
import type { AiAccessCreatedView } from '#features/workspace/ai-accesses/ai-accesses.presenter'
import { AiAccessPresenter } from '#features/workspace/ai-accesses/ai-accesses.presenter'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import AiAccessService from '#services/ai-access/ai-access.service'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Payload = Readonly<
  Merge<
    WithActor,
    {
      table: Table
      workspace: Workspace | null
      label: string
      expiresInDays: number
    }
  >
>

type Response = Either<HTTPException, AiAccessCreatedView>

@Service()
export default class WorkspaceAiAccessCreateUseCase {
  constructor(
    private readonly accesses: AiAccessRepository,
    private readonly aiAccess: AiAccessService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const { secret, tokenHash, tokenPrefix } = this.aiAccess.mint()

      const issued = AiAccess.issue({
        id: this.accesses.nextId(),
        // Owner and creator are the same person by construction: the route
        // never takes a `user` from the body. Issuing a credential on behalf
        // of someone else would be issuing an identity, not an access.
        user: payload.actor.id,
        table: {
          id: payload.table._id,
          trashed: payload.table.trashed,
          style: payload.table.style,
        },
        label: payload.label,
        tokenHash,
        tokenPrefix,
        // There is no credential without an expiry.
        expiresAt: this.date.addDays(this.date.now(), payload.expiresInDays),
        createdBy: payload.actor.id,
      })
      if (issued.isLeft()) return left(aiAccessIssueException(t, issued.value))

      await this.accesses.create(issued.value)

      return right(
        AiAccessPresenter.created(issued.value, {
          secret,
          mcpUrl: Origins.mcpServerUrl(),
          workspace: payload.workspace?.slug ?? null,
          name: payload.table.slug,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/ai-accesses > create][error]')

      return left(
        HTTPException.InternalServerError(
          t('ai_access.credential_create_error'),
          'WORKSPACE_AI_ACCESS_CREATE_ERROR',
        ),
      )
    }
  }
}
