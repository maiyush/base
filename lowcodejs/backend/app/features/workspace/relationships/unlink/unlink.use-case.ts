import {
  left,
  right,
  RELATIONSHIP_SIDE,
  TABLE_PERMISSION,
  type RelationshipSide,
} from '@lowcodejs/shared'
import type {
  Either,
  RelationshipDefinition,
  Merge,
  Row,
  WorkspaceRelationshipUnlinkPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import {
  relationshipLinkNotFoundException,
  relationshipNotFoundException,
  relationshipRequiredException,
} from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService, {
  RELATIONSHIP_FK_FAILURE,
} from '#services/relationship-fk/relationship-fk.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/**
 * `actor`: see `relationship/link`. The unlink clears the FK on the same owner row
 * (1:1/1:N) or deletes the pivot link (N:N), and in both cases the table of the
 * other end requires `UPDATE_ROW` from the actor.
 * `__ownOnly`: UPDATE_ROW as OWN (CONTRIBUTOR) on the route table.
 */
type Payload = Readonly<
  Merge<
    WorkspaceRelationshipUnlinkPayload,
    Merge<WithActor, { __ownOnly?: boolean }>
  >
>

type Response = Either<HTTPException, null>

@Service()
export default class WorkspaceRelationshipUnlinkUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly relationshipFk: RelationshipFkService,
    private readonly permission: PermissionService,
    private readonly relationshipLinks: RelationshipLinkRepository,
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const existing = await this.definitions.findActiveById(payload.id)
      if (!existing || !existing.belongsToTable(payload.slug))
        return left(relationshipNotFoundException(t))
      const definition = RelationshipDefinitionPresenter.document(existing)

      // 1:1/1:N: unlinks by clearing the FK of the owner row (`linkId` == row id).
      const isPivot = await this.relationship.isPivot(definition)

      // UPDATE_ROW as OWN only edits one's own record, and unlinking edits the
      // record on the route side: without this check the CONTRIBUTOR removed
      // links (or cleared the FK) of other people's rows. A link that does not
      // resolve, or whose route row the actor cannot read, is a missing link
      // (§4.6); the 403 is only for a row the actor sees.
      if (payload.__ownOnly) {
        const routeRow = await this.readableRouteSideRow(
          definition,
          existing.sideOf(payload.slug),
          payload,
          isPivot,
        )
        if (!routeRow) return left(relationshipLinkNotFoundException(t))
        if (!this.rowAccessGuard.ownsRow(routeRow, payload.actor.id)) {
          return left(
            HTTPException.Forbidden(t('common.own_row_only'), 'OWN_ROW_ONLY'),
          )
        }
      }
      if (!isPivot) {
        // Blocks leaving a required side without a link (RELATIONSHIP_REQUIRED).
        const guard = await this.relationshipFk.ensureUnlinkKeepsRequired(
          definition,
          payload.linkId,
        )
        if (guard.isLeft()) return left(relationshipRequiredException(t))
        const unlinked = await this.relationshipFk.unlinkFk(
          definition,
          payload.linkId,
          payload.actor.id,
        )
        // `unlinkFk` refuses for two reasons: the owner table denied the actor, or the
        // owner row does not have the FK.
        if (unlinked.isLeft()) {
          const failure = unlinked.value
          if (failure.code === RELATIONSHIP_FK_FAILURE.DENIED) {
            return left(tableIdDenialException(t, failure.denied))
          }
          return left(relationshipLinkNotFoundException(t))
        }
        return right(null)
      }

      // N:N (pivot): the link also belongs to the opposite end, whose table comes by
      // `_id` in the definition and never goes through the `:slug`
      // `TableAccessMiddleware`. The link asks for its `CREATE_ROW` and `unlinkFk` asks for
      // `UPDATE_ROW` of the FK owner; here it asked for nothing, and `UPDATE_ROW` on one
      // table undid the link of a record of another. A self-relationship has no
      // opposite end.
      const opposite = existing.otherTableThan(payload.slug)
      if (opposite) {
        const access = await this.permission.accessToTableId({
          tableId: opposite._id,
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
          userId: payload.actor.id,
          httpMethod: 'DELETE',
        })
        if (access.isLeft())
          return left(tableIdDenialException(t, access.value))
      }

      const guard = await this.relationship.ensureUnlinkKeepsRequired(
        definition,
        payload.linkId,
      )
      if (guard.isLeft()) return left(relationshipRequiredException(t))

      const result = await this.relationship.unlink(
        definition._id,
        payload.linkId,
      )
      if (result.isLeft()) return left(relationshipLinkNotFoundException(t))
      return right(null)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/relationships > unlink][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_UNLINK_ERROR',
        ),
      )
    }
  }
  /**
   * The record on the route side that the link touches, released for reading,
   * or `null` when the link does not resolve or the actor cannot read it.
   */
  private async readableRouteSideRow(
    definition: RelationshipDefinition,
    routeSide: RelationshipSide,
    payload: Payload,
    isPivot: boolean,
  ): Promise<Row | null> {
    const routeTable = await this.tables.activeDetailBySlug(payload.slug)
    if (!routeTable) return null

    const rowId = await this.routeSideRowId(
      definition,
      routeSide,
      payload,
      isPivot,
    )
    if (!rowId) return null

    const row = await this.rowService.findOne({
      table: routeTable,
      query: { _id: rowId },
      populate: false,
    })
    const readable = await this.rowAccessGuard.readableParentRow({
      table: routeTable,
      row,
      actorUserId: payload.actor.id,
    })
    if (readable.isLeft()) return null
    return readable.value
  }

  /**
   * The id of the record on the route side. Pivot: the link's `sourceId` or `targetId`,
   * depending on the route's end. FK: the owner row (`linkId`) when it belongs
   * to the route table; otherwise, the row its FK points to.
   */
  private async routeSideRowId(
    definition: RelationshipDefinition,
    routeSide: RelationshipSide,
    payload: Payload,
    isPivot: boolean,
  ): Promise<string | null> {
    if (isPivot) {
      const link = await this.relationshipLinks.findById(
        definition._id,
        payload.linkId,
      )
      if (!link) return null
      if (routeSide === RELATIONSHIP_SIDE.SOURCE) return link.sourceId
      return link.targetId
    }

    const { sourceField, targetField } =
      await this.relationship.endpointFieldsOf(definition)
    if (!sourceField || !targetField) return null
    const owner = this.relationship.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return null
    if (owner.tableSlug === payload.slug) return payload.linkId

    const ownerTable = await this.tables.activeDetailBySlug(owner.tableSlug)
    if (!ownerTable) return null
    const ownerRow = await this.rowService.findOne({
      table: ownerTable,
      query: { _id: payload.linkId },
      populate: false,
    })
    return ObjectIds.refId(ownerRow?.[owner.fieldSlug])
  }
}
