import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceRelationshipReorderPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { relationshipNotFoundException } from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import I18nService from '#services/i18n/i18n.service'
import RelationshipService from '#services/relationship/relationship.service'

type Response = Either<HTTPException, null>

@Service()
export default class WorkspaceRelationshipReorderUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly relationshipLinks: RelationshipLinkRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<WorkspaceRelationshipReorderPayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const existing = await this.definitions.findActiveById(payload.id)
      if (!existing || !existing.belongsToTable(payload.slug))
        return left(relationshipNotFoundException(t))

      // Only the pivot (N:N) has a persistable order: 1:1/1:N keep the link in the
      // child's FK, without an order column. Returning 204 here made the client
      // believe the order had been stored.
      const isPivot = await this.relationship.isPivot(
        RelationshipDefinitionPresenter.document(existing),
      )
      if (!isPivot) {
        return left(
          HTTPException.UnprocessableEntity(
            t('relationship.order_unsupported'),
            'RELATIONSHIP_ORDER_UNSUPPORTED',
          ),
        )
      }

      // The `relationshipId` enters the filter, and not only the `_id`. The `linkId`s come
      // from the body and were not checked against the route's relationship: with
      // access to **one** relationship one could reorder the link of
      // any other of the environment. A foreign link simply does not match, and the
      // `updateOne` finds nothing.
      for (const item of payload.items) {
        await this.relationshipLinks.setOrder(
          payload.id,
          item.linkId,
          item.order,
        )
      }
      return right(null)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/relationships > reorder][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_REORDER_ERROR',
        ),
      )
    }
  }
}
