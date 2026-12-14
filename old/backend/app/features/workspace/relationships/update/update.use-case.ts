import { left, right, TABLE_PERMISSION } from '@lowcodejs/shared'
import type {
  Either,
  RelationshipDefinition,
  RelationshipEndpoint,
  Merge,
  WorkspaceRelationshipUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import { relationshipBindException } from '#features/_shared.relationship-materialization'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import {
  relationshipEndpointException,
  relationshipEndpointNotFoundException,
  relationshipNotFoundException,
} from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

/** `actor` comes from the session through the controller, as in create. */
type Payload = Readonly<Merge<WorkspaceRelationshipUpdatePayload, WithActor>>

type Response = Either<HTTPException, RelationshipDefinition>

@Service()
export default class WorkspaceRelationshipUpdateUseCase extends RelationshipMaterializationUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly permission: PermissionService,
    private readonly i18n: I18nService,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    protected readonly slugService: SlugService,
    protected readonly fields: FieldRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
    protected readonly transaction: UnitOfWork,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const existing = await this.definitions.findActiveById(payload.id)
      if (!existing || !existing.belongsToTable(payload.slug))
        return left(relationshipNotFoundException(t))
      const previous = RelationshipDefinitionPresenter.document(existing)

      // The two ends were only resolved on creation. Here the body was stored
      // as it came, and the validator's `{_id, slug}` pair never crosses the two: one could
      // keep a valid `_id` and swap the `slug` for that of any collection
      // of the environment. The definition `slug` becomes a collection name in
      // `relationship-fk` and in `relationship-builder`.
      let source: RelationshipEndpoint | undefined
      if (payload.source) {
        const resolved = await this.relationship.resolveEndpoint(payload.source)
        if (!resolved) return left(relationshipEndpointNotFoundException(t))
        source = resolved
      }

      let target: RelationshipEndpoint | undefined
      if (payload.target) {
        const resolved = await this.relationship.resolveEndpoint(payload.target)
        if (!resolved) return left(relationshipEndpointNotFoundException(t))
        target = resolved
      }

      // One end on the route table, checked over the state that is going to be
      // stored; and what changes for the fields that carry the link.
      const reconnected = existing.reconnect(
        {
          name: payload.name,
          source,
          target,
          onDelete: payload.onDelete,
        },
        payload.slug,
      )
      if (reconnected.isLeft())
        return left(relationshipEndpointException(t, reconnected.value))
      const { endpointsChanged, onDeleteChanged } = reconnected.value

      // Authorization comes **before** any write: `unbindDefinition`
      // asks nothing, so letting the denied request die only in
      // `bindDefinition` would bring down the link of the old ends without putting the
      // new one in place. The same rule the bind applies: the table that is not the
      // route's requires what the route would require of it.
      const otherTable = existing.otherTableThan(payload.slug)
      if (endpointsChanged && otherTable) {
        const access = await this.permission.accessToTableId({
          tableId: otherTable._id,
          requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
          userId: payload.actor.id,
          httpMethod: 'PUT',
        })
        if (access.isLeft())
          return left(tableIdDenialException(t, access.value))
      }

      const updated = await this.definitions.save(existing)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updated) return left(relationshipNotFoundException(t))

      if (endpointsChanged) {
        // The old ends release the definition and the new ones start pointing
        // to it; a field that survives the swap is released and rebound, which
        // amounts to the same. The `_schema` of both tables comes out redone from both.
        await this.unbindDefinition(previous)
        const bound = await this.bindDefinition({
          definition: updated,
          routeTableSlug: payload.slug,
          actorUserId: payload.actor.id,
        })
        if (bound.isLeft())
          return left(relationshipBindException(t, bound.value))
        return right(updated)
      }

      // The delete policy also lives in the fields (and in the Postgres FK). The
      // rebind above already stores `onDelete` in the fields, so only the path without
      // an end swap needs this sync.
      if (onDeleteChanged) await this.syncOnDelete(updated)

      return right(updated)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/relationships > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_UPDATE_ERROR',
        ),
      )
    }
  }
}
