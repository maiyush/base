import { left, right, TABLE_PERMISSION } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceRelationshipDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { relationshipNotFoundException } from '#features/workspace/relationships/_shared.relationship-refusal'
import { RelationshipDefinitionPresenter } from '#features/workspace/relationships/relationships.presenter'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

/** `actor` comes from the session through the controller, as in create and update. */
type Payload = Readonly<Merge<WorkspaceRelationshipDeletePayload, WithActor>>

type Response = Either<HTTPException, null>

@Service()
export default class WorkspaceRelationshipDeleteUseCase extends RelationshipMaterializationUseCase {
  constructor(
    private readonly relationshipLinks: RelationshipLinkRepository,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly permission: PermissionService,
    protected readonly date: DateContract,
    private readonly i18n: I18nService,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    protected readonly slugService: SlugService,
    protected readonly fields: FieldRepository,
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

      // Removing the definition turns off the mirror field of the other table, and that
      // table did not go through `TableAccessMiddleware`: it requires from it the same
      // REMOVE_FIELD the route required from its own.
      const otherTable = existing.otherTableThan(payload.slug)
      if (otherTable) {
        const access = await this.permission.accessToTableId({
          tableId: otherTable._id,
          requiredPermission: TABLE_PERMISSION.REMOVE_FIELD,
          userId: payload.actor.id,
          httpMethod: 'DELETE',
        })
        if (access.isLeft())
          return left(tableIdDenialException(t, access.value))
      }

      const definition = RelationshipDefinitionPresenter.document(existing)
      // Removes the definition's links and soft-deletes the definition.
      await this.relationshipLinks.deleteByRelationship(payload.id)
      await this.tableLifecycle.dropPivot(definition)
      await this.definitions.trash(existing.id, this.date.now())
      // The fields stop pointing to a definition that no longer exists.
      await this.unbindDefinition(definition)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/relationships > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_DELETE_ERROR',
        ),
      )
    }
  }
}
