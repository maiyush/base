import {
  left,
  right,
  RELATIONSHIP_SIDE,
  TABLE_PERMISSION,
  RELATIONSHIP_REFUSAL,
} from '@lowcodejs/shared'
import type {
  Either,
  RelationshipLink,
  Merge,
  WorkspaceRelationshipLinkRequestPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import {
  relationshipNotFoundException,
  relationshipSideMismatchException,
} from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import {
  RELATIONSHIP_FK_FAILURE,
  type RelationshipFkLinkFailure,
} from '#services/relationship-fk/relationship-fk.service'

/**
 * `actor` does not come from the validator: it is whoever asked, taken from the session by the
 * controller. The FK link writes on a row that may belong to the table on the other
 * side, and that table never went through `TableAccessMiddleware`.
 */
type Payload = Readonly<
  Merge<WorkspaceRelationshipLinkRequestPayload, WithActor>
>

type Response = Either<HTTPException, RelationshipLink>

@Service()
export default class WorkspaceRelationshipLinkUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly links: RelationshipLinkRepository,
    private readonly relationshipFk: RelationshipFkService,
    private readonly fields: FieldRepository,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  /** The reason of the `linkFk` refusal as an HTTP response. */
  private fkError(
    t: Translate,
    failure: RelationshipFkLinkFailure,
  ): HTTPException {
    const errors = {
      [RELATIONSHIP_FK_FAILURE.SELF_LINK]: (): HTTPException =>
        ErrorTranslation.relationshipLinkException(
          t,
          RELATIONSHIP_REFUSAL.SELF_LINK,
        ),
      [RELATIONSHIP_FK_FAILURE.RECORD_NOT_FOUND]: (): HTTPException =>
        HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
      [RELATIONSHIP_FK_FAILURE.OTHER_MISSING]: (): HTTPException =>
        HTTPException.Conflict(
          t('common.relationship_restrict'),
          'RELATIONSHIP_RESTRICT',
        ),
      [RELATIONSHIP_FK_FAILURE.TARGET_LIMIT]: (): HTTPException =>
        ErrorTranslation.relationshipLinkException(
          t,
          RELATIONSHIP_REFUSAL.TARGET_LIMIT,
        ),
      [RELATIONSHIP_FK_FAILURE.OWN_ROW_ONLY]: (): HTTPException =>
        HTTPException.Forbidden(t('common.own_row_only'), 'OWN_ROW_ONLY'),
    } satisfies Record<RelationshipFkLinkFailure, () => HTTPException>
    return errors[failure]()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const existing = await this.definitions.findActiveById(payload.id)
      if (!existing || !existing.belongsToTable(payload.slug))
        return left(relationshipNotFoundException(t))

      // `belongsToTable` is an OR between the two ends: it was enough for the definition
      // to touch the route table for any `side` to pass. Whoever had
      // `CREATE_ROW` on table A and asked for `side: 'target'` on a definition whose
      // target end is table B made the `recordId` be read as a record of
      // B -- a table `TableAccessMiddleware` never authorized. The requested
      // side has to be the side whose table is the route one.
      if (!existing.sideMatches(payload.side, payload.slug))
        return left(relationshipSideMismatchException(t))
      const definition = RelationshipDefinitionPresenter.document(existing)

      // Both fields before deciding the path: `isPivot` only reads an active
      // field, and with one side in the trash the N:N fell into the FK branch and the 404 below
      // became unreachable.
      const sourceField = await this.fields.findActiveById(
        definition.source.field._id,
      )
      const targetField = await this.fields.findActiveById(
        definition.target.field._id,
      )
      if (!sourceField || !targetField) {
        return left(
          HTTPException.NotFound(
            t('relationship.field_not_found'),
            'RELATIONSHIP_FIELD_NOT_FOUND',
          ),
        )
      }

      // 1:1/1:N: links by writing the FK on the owner row; returns a synthetic link.
      const isPivot = await this.relationship.isPivot(definition)
      if (!isPivot) {
        const link = await this.relationshipFk.linkFk(
          definition,
          payload.side,
          payload.recordId,
          payload.otherId,
          payload.actor.id,
        )
        if (link.isLeft()) {
          const failure = link.value
          if (failure.code === RELATIONSHIP_FK_FAILURE.DENIED) {
            return left(tableIdDenialException(t, failure.denied))
          }
          return left(this.fkError(t, failure.code))
        }
        return right(link.value)
      }

      // N:N (pivot): link through both sides (§5.4); from source it fixes sourceId; from
      // target it fixes targetId.
      let sourceId = payload.otherId
      let targetId = payload.recordId
      if (payload.side === RELATIONSHIP_SIDE.SOURCE) {
        sourceId = payload.recordId
        targetId = payload.otherId
      }

      // The route required `CREATE_ROW` from the `:slug` table, which is the `side` one. On the
      // pivot the link also goes in through the opposite end, and that table comes by
      // `_id` in the definition, never through `:slug` — `TableAccessMiddleware` does not
      // cover it. The FK path already asked the same of the owner table (`linkFk`); here
      // it asked nothing, and `CREATE_ROW` on one table became a link on a record
      // of another.
      const access = await this.permission.accessToTableId({
        tableId: existing.tableIdOppositeTo(payload.side),
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: payload.actor.id,
        httpMethod: 'POST',
      })
      if (access.isLeft()) return left(tableIdDenialException(t, access.value))

      const result = await this.links.link({
        relationshipId: definition._id,
        source: {
          multiple: sourceField.multiple,
          relationship: sourceField.relationship,
        },
        target: {
          multiple: targetField.multiple,
          relationship: targetField.relationship,
        },
        sourceId,
        targetId,
        metadata: payload.metadata ?? null,
      })

      if (result.isLeft())
        return left(ErrorTranslation.relationshipLinkException(t, result.value))
      return right(result.value)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/relationships > link][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_LINK_ERROR',
        ),
      )
    }
  }
}
