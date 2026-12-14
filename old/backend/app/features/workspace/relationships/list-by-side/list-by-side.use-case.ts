import { left, right, RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import type {
  Either,
  RelationshipLink,
  Merge,
  WorkspaceRelationshipListBySidePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { PaginationMeta } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  relationshipNotFoundException,
  relationshipSideMismatchException,
} from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import I18nService from '#services/i18n/i18n.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'

type ListResult = { data: RelationshipLink[]; meta: PaginationMeta }
type Response = Either<HTTPException, ListResult>

@Service()
export default class WorkspaceRelationshipListBySideUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly relationshipFk: RelationshipFkService,
    private readonly relationshipLinks: RelationshipLinkRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<WorkspaceRelationshipListBySidePayload>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const existing = await this.definitions.findActiveById(payload.id)
      if (!existing || !existing.belongsToTable(payload.slug))
        return left(relationshipNotFoundException(t))

      // The same guard as `link`: the requested side has to be the route table's.
      // Without it, whoever reads A listed the links of a record of B.
      if (!existing.sideMatches(payload.side, payload.slug))
        return left(relationshipSideMismatchException(t))
      const definition = RelationshipDefinitionPresenter.document(existing)

      // N:N lists through the pivot; 1:1/1:N translates the FK into synthetic links (the detail
      // screen consumes both the same way).
      let data: RelationshipLink[] = []
      let total = 0
      const isPivot = await this.relationship.isPivot(definition)
      if (isPivot) {
        const [links, count] = await Promise.all([
          this.relationshipLinks.findBySide(
            payload.id,
            payload.side,
            [payload.recordId],
            {
              skip: (payload.page - 1) * payload.perPage,
              limit: payload.perPage,
            },
          ),
          this.relationshipLinks.count({
            relationshipId: payload.id,
            ...(payload.side === RELATIONSHIP_SIDE.SOURCE && {
              sourceId: payload.recordId,
            }),
            ...(payload.side === RELATIONSHIP_SIDE.TARGET && {
              targetId: payload.recordId,
            }),
          }),
        ])

        data = links
        total = count
      }
      if (!isPivot) {
        const page = await this.relationshipFk.listFkLinks(
          definition,
          payload.side,
          payload.recordId,
          payload.page,
          payload.perPage,
        )
        data = page.data
        total = page.total
      }

      return right({
        data,
        meta: ResponseEnvelope.buildMeta(total, payload),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/relationships > list-by-side][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_LIST_BY_SIDE_ERROR',
        ),
      )
    }
  }
}
