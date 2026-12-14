import {
  left,
  right,
  FIELD_TYPE,
  FIELD_GROUP_NATIVE_LIST,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Either,
  Field as Entity,
  GroupConfiguration,
  Merge,
  Table,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { Field } from '#domain/field/field.entity'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { fieldValidationInapplicableException } from '#features/_shared.field-validation-refusal'
import {
  relationshipMaterializeException,
  relationshipPreflightException,
} from '#features/_shared.relationship-materialization'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { tableNotFoundException } from '#features/_shared.table-refusal'
import {
  fieldNotFoundException,
  fieldRelationshipTargetException,
  fieldSlugException,
} from '#features/workspace/_shared.field-refusal'
import type { WorkspaceFieldCreatePayload } from '#features/workspace/fields/fields.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { DateContract } from '#services/date/date.contract'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

type Response = Either<HTTPException, Entity>
/**
 * `actor` does not come from the validator: it is whoever asked, and the controller takes it from the
 * session. A RELATIONSHIP field writes to the **target** table, which arrives by `_id` in the
 * body -- outside the reach of `TableAccessMiddleware`, which only knows the
 * `:slug`. Without the actor here, the materialization has nobody to ask.
 */
type Payload = Merge<WorkspaceFieldCreatePayload, WithActor>

/**
 * What the write touched, for the undo: the table as read before the attach,
 * the documents opened (the field and a group's natives) and the field, once
 * attached to the table.
 */
type FieldCreateTrail = {
  table: Table | null
  fieldIds: string[]
  attached: {
    readonly id: string
    readonly slug: string
    /** A FIELD_GROUP, which also entered the table's groups. */
    readonly group: boolean
  } | null
}

@Service()
export default class WorkspaceFieldCreateUseCase extends RelationshipMaterializationUseCase {
  constructor(
    protected readonly fields: FieldRepository,
    protected readonly slugService: SlugService,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    protected readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    protected readonly permission: PermissionService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
  ) {
    super()
  }

  /**
   * Opens the field (and, for a group, its natives), attaches it to the table
   * and, for a RELATIONSHIP, materializes the definition and the mirror.
   *
   * Compensation (decision #69, Mongo without a transaction): writes the
   * documents, then the table; a `left` or a throw after the first document
   * takes the field out of the table, when it was attached, and removes the
   * documents (`undo`), so the field does not stay an orphan.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const trail: FieldCreateTrail = {
      table: null,
      fieldIds: [],
      attached: null,
    }
    try {
      // A rule that does not apply to the type (IS_CPF on a DATE) was accepted and stayed
      // dead: the row write ignores it. Here it is only checked that the
      // rule applies to the type; the rules pass runs on the row create/update
      // (`FieldValidationService`).
      const inapplicable = this.ruleRegistry.firstInapplicable(
        {
          type: payload.type,
          format: payload.format ?? null,
          multiple: payload.multiple,
        },
        payload.validations,
      )
      if (inapplicable)
        return left(fieldValidationInapplicableException(t, inapplicable))

      const tableSlug = payload.tableSlug ?? payload.slug
      if (!tableSlug) {
        return left(
          HTTPException.BadRequest(
            t('field.invalid_table'),
            'INVALID_TABLE_SLUG',
          ),
        )
      }

      const table = await this.tables.activeDetailBySlug(tableSlug)
      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      // No relationship-of-relationship (§7): a RELATIONSHIP field cannot
      // point to a table that is only a relationship/group structure.
      if (
        payload.type === FIELD_TYPE.RELATIONSHIP &&
        payload.relationship?.table?.slug
      ) {
        const target = await this.tables.activeDetailBySlug(
          payload.relationship.table.slug,
        )
        if (target) {
          const accepted = Field.acceptRelationshipTarget(target.type)
          if (accepted.isLeft())
            return left(fieldRelationshipTargetException(t, accepted.value))
        }
      }

      let slugInput: string | undefined
      if (payload.tableSlug) slugInput = payload.slug
      const resolvedSlug = this.slugService.resolve({
        name: payload.name,
        slug: slugInput,
      })

      if (resolvedSlug.error) {
        return left(
          HTTPException.BadRequest(
            t('field.invalid_slug'),
            'INVALID_FIELD_SLUG',
            {
              slug: resolvedSlug.error,
            },
          ),
        )
      }

      const claimed = Field.claimSlug(resolvedSlug.slug, table.fields)
      if (claimed.isLeft()) return left(fieldSlugException(t, claimed.value))
      const slug = claimed.value

      if (Field.hasDuplicateLabels(payload.dropdown)) {
        return left(
          HTTPException.Conflict(
            t('field.dropdown_options_duplicated'),
            'DROPDOWN_OPTION_ALREADY_EXISTS',
            { dropdown: t('field.dropdown_option_already_exists') },
          ),
        )
      }

      // The materialization refusals (missing configuration, non-existent target,
      // without CREATE_FIELD on the target) come before storing: afterwards, the field was already
      // on the table and stayed an orphan with `relationshipId: null`.
      // An explicit `relationship: null` is the "raw" field that the definitions
      // route (`POST /tables/:slug/relationships`) binds later; only the
      // missing key is forgotten configuration.
      if (
        payload.type === FIELD_TYPE.RELATIONSHIP &&
        payload.relationship !== null
      ) {
        const checked = await this.preflight({
          ref: payload.relationship?.table,
          actorUserId: payload.actor.id,
        })
        if (checked.isLeft()) {
          return left(relationshipPreflightException(t, checked.value))
        }
      }

      // `tableSlug` and `actor` belong to the controller, not to the field: without
      // Mongoose's `strict` what enters the document is stored as it is.
      const { tableSlug: _tableSlug, actor: _actor, ...body } = payload
      // The write that fails, or the materialization that refuses, undoes
      // what was already stored (`undo`), and the field does not stay an
      // orphan on the table.
      trail.table = table
      const result = await this.transaction.run<HTTPException, Entity>(
        async () => {
          let field = await this.fields.open({
            ...body,
            defaultValue: Field.storedDefault(
              payload.type,
              payload.defaultValue,
            ),
            permissions: Field.openingPermissions(body.permissions),
            slug,
            group: null,
          })
          trail.fieldIds.push(field._id)

          let groups: GroupConfiguration[] | undefined

          if (field.type === FIELD_TYPE.FIELD_GROUP) {
            // The group is born with the natives and their `_schema`, as in the
            // update: `fields: []` and `_schema: {}` gave an invalid group.
            const natives = await this.fields.openMany(FIELD_GROUP_NATIVE_LIST)
            trail.fieldIds.push(...natives.map((native) => native._id))
            const newGroup: GroupConfiguration = {
              slug,
              name: field.name,
              fields: natives,
              _schema: TableSchemas.of(natives),
            }

            groups = [...(table.groups || []), newGroup]

            const grouped = await this.fields.assignGroup(field._id, { slug })
            // Removed by someone else right after it was created: the Left
            // also rolls back the writes above.
            if (!grouped) return left(fieldNotFoundException(t))
            field = grouped
          }

          // A new field goes in before the natives, and not after them: the
          // "Criador" column came before the freshly created "Nome". The model is
          // recompiled with the post-update doc.
          const attached = await this.tables.attachField(
            table._id,
            TableEntity.fieldAttachment(table, field, {
              insertBeforeNatives: true,
              groups,
            }),
          )
          if (!attached) return left(tableNotFoundException(t))
          trail.attached = {
            id: field._id,
            slug: field.slug,
            group: groups !== undefined,
          }
          // POST-update doc: with the old `updatedAt` the model cache hit and
          // served the schema without the newly injected field.
          await this.rows.sync(attached)

          // A RELATIONSHIP field is born pivot: materializes the definition + the
          // mirror field on the target and binds both sides. It runs after the
          // update/model of the source table to support self-relationship
          // (target == source loaded fresh inside the service). The config
          // (onDelete/mirror) comes from the payload; without it, the safe default
          // onDelete=SET_NULL and a single/invisible mirror (1:N).
          if (
            field.type === FIELD_TYPE.RELATIONSHIP &&
            field.relationship?.table
          ) {
            const materialized = await this.materialize({
              ...Field.restore(field).materializeInput(),
              sourceField: field,
              sourceTable: table,
              actorUserId: payload.actor.id,
            })
            if (materialized.isLeft()) {
              return left(
                relationshipMaterializeException(t, materialized.value),
              )
            }

            const refreshed = await this.fields.findActiveById(field._id)
            if (refreshed) field = refreshed
          }

          return right(field)
        },
      )
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      await this.undo(trail)
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > create][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_CREATE_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes a creation that failed after the first document: the field leaves
   * the table (and its group the table's groups), the documents go, and the
   * store is recompiled. Best effort: a failure here is logged, and the answer
   * stays the one of the original failure.
   */
  private async undo(trail: FieldCreateTrail): Promise<void> {
    if (!trail.table || trail.fieldIds.length === 0) return
    try {
      let restored: Table | null = null
      if (trail.attached) {
        restored = await this.tables.detachField(trail.table._id, {
          id: trail.attached.id,
          slug: trail.attached.slug,
        })
        // A group also entered the table's groups (`fieldAttachment`).
        if (trail.attached.group)
          restored = await this.tables.writeFieldLayout(trail.table._id, {
            groups: trail.table.groups ?? [],
          })
      }
      await this.fields.deleteMany(trail.fieldIds)
      // Last: the write that failed may have been this very sync.
      if (restored) await this.rows.sync(restored)
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/fields > create][undo] incompleto',
      )
    }
  }
}
