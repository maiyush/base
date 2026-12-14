import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  RelationshipDefinition as RelationshipDefinitionRecord,
  Merge,
  WorkspaceRelationshipCreatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { relationshipBindException } from '#features/_shared.relationship-materialization'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import {
  relationshipEndpointException,
  relationshipEndpointNotFoundException,
} from '#features/workspace/relationships/_shared.relationship-refusal'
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

type Response = Either<HTTPException, RelationshipDefinitionRecord>

type Payload = Readonly<Merge<WorkspaceRelationshipCreatePayload, WithActor>>

@Service()
export default class WorkspaceRelationshipCreateUseCase extends RelationshipMaterializationUseCase {
  constructor(
    private readonly relationship: RelationshipService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
    protected readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    protected readonly slugService: SlugService,
    protected readonly fields: FieldRepository,
    protected readonly permission: PermissionService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    // The definition this call stored, for the undo of the catch.
    let created: RelationshipDefinitionRecord | null = null
    try {
      // Self-relationship (source/target same table) is allowed (§4.5);
      // only the trivial link (same record) is blocked when linking.
      const source = await this.relationship.resolveEndpoint(payload.source)
      const target = await this.relationship.resolveEndpoint(payload.target)

      if (!source || !target)
        return left(relationshipEndpointNotFoundException(t))

      const definition = RelationshipDefinition.create({
        id: this.definitions.nextId(),
        name: payload.name,
        source,
        target,
        onDelete: payload.onDelete,
        createdAt: this.date.now(),
      })
      // One of the ends has to be the route table (the one
      // `TableAccessMiddleware` authorized).
      const touched = definition.ensureTouches(payload.slug)
      if (touched.isLeft())
        return left(relationshipEndpointException(t, touched.value))

      // Mongo runs without a transaction (DECISIONS #69), so the binding that
      // refuses or fails is undone by hand (`backend-fastify.md` §4): the fields
      // that already point to the definition let go of it, and the freshly
      // created definition is removed.
      return await this.transaction.run<
        HTTPException,
        RelationshipDefinitionRecord
      >(async () => {
        created = await this.definitions.create(definition)
        // Both fields start pointing to the definition (relationshipId,
        // side, onDelete, mirror) and the _schema of both tables is redone —
        // that is where the storage role comes from, and the Postgres FK with
        // it.
        const bound = await this.bindDefinition({
          definition: created,
          routeTableSlug: payload.slug,
          actorUserId: payload.actor.id,
        })
        if (bound.isLeft()) {
          await this.undoCreate(created)
          return left(relationshipBindException(t, bound.value))
        }
        // N:N in Postgres is a pivot table per definition; in Mongo, nothing.
        await this.tableLifecycle.ensurePivot(created)

        return right(created)
      })
    } catch (error) {
      if (created) await this.undoCreate(created)
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      // The unique index per source field refuses the second definition for the
      // same fields: it is a conflict, not a 500.
      if (WriteRefusalError.isDuplicateKey(error))
        return left(
          HTTPException.Conflict(
            t('relationship.already_exists'),
            'RELATIONSHIP_ALREADY_EXISTS',
          ),
        )
      logger.error({ err: error }, '[workspace/relationships > create][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_RELATIONSHIP_CREATE_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes a creation that failed after the insert. Best effort: a failure here is
   * logged, and the answer stays the one of the original failure.
   */
  private async undoCreate(
    created: RelationshipDefinitionRecord,
  ): Promise<void> {
    try {
      await this.unbindDefinition(created)
      await this.definitions.delete(String(created._id))
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/relationships > create][undo] incompleto',
      )
    }
  }
}
