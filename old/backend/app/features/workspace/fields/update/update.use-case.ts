import {
  left,
  right,
  FIELD_TYPE,
  FIELD_GROUP_NATIVE_LIST,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Either,
  Actor,
  Field as Entity,
  Table,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { Field } from '#domain/field/field.entity'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { fieldValidationInapplicableException } from '#features/_shared.field-validation-refusal'
import { relationshipMaterializeException } from '#features/_shared.relationship-materialization'
import { relationshipSyncException } from '#features/_shared.relationship-materialization'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { tableNotFoundException } from '#features/_shared.table-refusal'
import {
  fieldDataException,
  fieldGroupPlacementException,
  fieldLockedEditException,
  fieldNativeEditException,
  fieldNotFoundException,
  fieldRelationshipTargetException,
  fieldSlugException,
} from '#features/workspace/_shared.field-refusal'
import type { WorkspaceFieldUpdatePayload } from '#features/workspace/fields/fields.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { DateContract } from '#services/date/date.contract'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldDataCheckService from '#services/field-data-check/field-data-check.service'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

type Response = Either<HTTPException, Entity>
/** `actor`: see `field/fields/create`. The late materialization goes through here. */
type Payload = Merge<WorkspaceFieldUpdatePayload, WithActor>

@Service()
export default class WorkspaceFieldUpdateUseCase extends RelationshipMaterializationUseCase {
  constructor(
    private readonly dataCheck: FieldDataCheckService,
    protected readonly rows: RowRepository,
    protected readonly fields: FieldRepository,
    protected readonly slugService: SlugService,
    protected readonly tables: TableRepository,
    private readonly events: DomainEventsService,
    protected readonly date: DateContract,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    protected readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    protected readonly permission: PermissionService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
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

      const targetGuard = await this.guardTargetTable(t, payload)
      if (targetGuard) return left(targetGuard)

      // The field `_id` comes from the path and the table comes from `:slug`: without crossing the
      // two, access to one table reached a field of another.
      const current = await this.fields.findInScope(table, payload._id)
      if (!current) return left(fieldNotFoundException(t))
      const field = current.snapshot()

      // A native only accepts visibility and width; the rest of the payload (name,
      // type, format...) is silently ignored and the stored value stays. The trash
      // is the only refusal that also holds for it. A locked non-native, on the
      // contrary, refuses with FIELD_LOCKED (`authorizeEdit`): a native field
      // is also `locked`, and checking the locked one before this branch made a custom
      // label PUT come back 403 instead of 200.
      if (current.native) {
        const edited = current.editNative(payload)
        if (edited.isLeft())
          return left(fieldNativeEditException(t, edited.value))

        // Field and table in the same transaction (decision #53).
        return await this.transaction.run<HTTPException, Entity>(async () => {
          const updatedField = await this.fields.save(edited.value)
          if (!updatedField) return left(fieldNotFoundException(t))

          const replaced = await this.tables.writeFieldLayout(
            table._id,
            TableEntity.fieldReplacement(table, updatedField),
          )
          if (!replaced) return left(tableNotFoundException(t))

          return right(updatedField)
        })
      }

      // A body without `category` counts as an empty list in the comparison (the group
      // field, on the contrary, treats the missing key as "I did not touch it").
      const authorized = current.authorizeEdit(
        { ...payload, category: payload.category ?? [] },
        { compareSlug: true, compareGroup: true },
      )
      if (authorized.isLeft())
        return left(fieldLockedEditException(t, authorized.value))

      if (
        table.fields?.filter((f) => !f.trashed).length === 1 &&
        payload.trashed
      ) {
        return left(
          HTTPException.Conflict(
            t('field.last_active_field'),
            'LAST_ACTIVE_FIELD',
          ),
        )
      }

      // The rule that does not apply to the type, as in create (F4b-11): accepted
      // here, it stayed dead, because the row write ignores it.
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

      // Do the records that already exist fit the new shape? Uniqueness, numeric
      // format and date are checked **before** storing: Postgres
      // enforces them in the database, and a persisted edit the data did not accept
      // locked the table on the next open().
      const fits = await this.dataCheck.assertFits(table, field, {
        type: payload.type,
        format: payload.format ?? null,
        multiple: payload.multiple,
        validations: payload.validations ?? [],
      })
      if (fits.isLeft()) return left(fieldDataException(t, fits.value))

      // The slug is editable on non-native fields: it honours `payload.slug` (the
      // "url"/technical key) when it comes through the real route (`tableSlug` present).
      // Without a slug, it derives from `name`. A slug change propagates a rename of the data
      // further below (oldSlug !== slug). The `payload.tableSlug ? ...` guard
      // mirrors create and avoids confusing the field slug with the table slug
      // when the caller passes only `slug` (= table).
      const oldSlug = field.slug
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

      const renamed = Field.renameSlug(
        resolvedSlug.slug,
        table.fields,
        field._id,
      )
      if (renamed.isLeft()) return left(fieldSlugException(t, renamed.value))
      const slug = renamed.value

      if (Field.hasDuplicateLabels(payload.dropdown)) {
        return left(
          HTTPException.Conflict(
            t('field.dropdown_options_duplicated'),
            'DROPDOWN_OPTION_ALREADY_EXISTS',
            { dropdown: t('field.dropdown_option_already_exists') },
          ),
        )
      }

      // `tableSlug`, `_id` and `actor` came from the controller and are not
      // fields: without Mongoose's `strict` they would enter the `$set` as they are. The
      // relationship stays tied to the definition the field already has.
      const {
        tableSlug: _tableSlug,
        _id: _routeId,
        actor: _actor,
        ...body
      } = payload
      current.edit(
        {
          config: {
            ...body,
            relationship: current.boundRelationship(payload.relationship),
            category: current.boundCategory(payload.category),
          },
          type: payload.type,
          slug,
          defaultValue: payload.defaultValue,
          group: payload.group,
          trashed: payload.trashed,
        },
        this.date.now(),
      )

      // Field, group, table, data and relationship in the same transaction
      // (decision #53): whatever fails halfway, or the materialization that refuses,
      // leaves the field and the table as they were.
      return await this.transaction.run<HTTPException, Entity>(async () => {
        const saved = await this.fields.save(current)
        if (!saved) return left(fieldNotFoundException(t))
        let updatedField: Entity = saved

        let groups = table.groups || []

        if (updatedField.type === FIELD_TYPE.FIELD_GROUP) {
          const existingGroup = groups.find((g) => g.slug === field.group?.slug)
          const groupId = updatedField._id

          if (!existingGroup) {
            // Before it was born with `fields: []` and `_schema: {}` — a structurally
            // invalid group, without the natives create inserts, and
            // no route repaired it afterwards.
            const natives = await this.fields.openMany(FIELD_GROUP_NATIVE_LIST)
            groups = [
              ...groups,
              {
                _id: groupId,
                slug,
                name: updatedField.name,
                fields: natives,
                _schema: TableSchemas.of(natives),
              },
            ]
          } else {
            groups = groups.map((g) => {
              if (g.slug === existingGroup.slug) {
                return { ...g, _id: groupId, slug, name: updatedField.name }
              }
              return g
            })
          }

          const regrouped = await this.fields.assignGroup(updatedField._id, {
            slug,
            _id: groupId,
          })
          // Removed after the read: the Left also rolls back the writes
          // above.
          if (!regrouped) return left(fieldNotFoundException(t))
          updatedField = regrouped
        }

        const updatedTable = await this.tables.writeFieldLayout(
          table._id,
          TableEntity.fieldReplacement(table, updatedField, { groups }),
        )
        if (!updatedTable) return left(tableNotFoundException(t))

        const effects = await this.applyEffects(t, {
          table,
          updatedTable,
          field,
          updatedField,
          oldSlug,
          slug,
          trashed: Boolean(payload.trashed),
          actor: payload.actor,
        })
        if (effects.isLeft()) return left(effects.value)
        updatedField = effects.value

        return right(updatedField)
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_UPDATE_ERROR',
        ),
      )
    }
  }

  /**
   * The refusals that depend only on the payload and the target table, before loading the
   * field. They are two structural relationship rules (§7 and §2) that were
   * in the middle of `execute()`.
   */
  private async guardTargetTable(
    t: Translate,
    payload: Payload,
  ): Promise<HTTPException | null> {
    // No relationship-of-relationship (§7): RELATIONSHIP cannot
    // point to a group table.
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
          return fieldRelationshipTargetException(t, accepted.value)
      }
    }

    const placed = Field.acceptGroupPlacement(payload.type, payload.group)
    if (placed.isLeft()) return fieldGroupPlacementException(t, placed.value)
    return null
  }

  /**
   * The tail of effects the update fires after storing: rebuilding the
   * model when the slug changed, renaming the key in the already stored documents,
   * announcing that the field left and materializing (or syncing) the relationship.
   *
   * It is a phase distinct from `execute()`: nothing here decides **whether** the update
   * happens — it has already happened.
   */
  private async applyEffects(
    t: Translate,
    input: {
      readonly table: Table
      readonly updatedTable: Table
      readonly field: Entity
      readonly updatedField: Entity
      readonly oldSlug: string
      readonly slug: string
      readonly trashed: boolean
      readonly actor: Actor
    },
  ): Promise<Either<HTTPException, Entity>> {
    const field = input.updatedField

    if (input.oldSlug !== input.slug) {
      // POST-update doc: with the old `updatedAt` the model cache hit and
      // served the schema from before the rename.
      // Rename BEFORE recompiling: the rename operates on the old shape (in
      // Postgres it is a RENAME COLUMN over the old column); recompiling first
      // would create the new empty column and the rename would bump into it.
      await this.rows.renameField(input.table, input.oldSlug, input.slug)
      await this.rows.sync(input.updatedTable)
    }

    if (input.trashed) {
      await this.events.publish('field.removed', {
        tableSlug: input.table.slug,
        fieldId: input.field._id,
        fieldSlug: input.field.slug,
      })
    }

    // Relationship config (pivot): if not materialized yet, materializes
    // (late born-pivot); otherwise, syncs the mirror's onDelete/visibility/cardinality
    // in the RelationshipDefinition.
    if (
      field.type === FIELD_TYPE.RELATIONSHIP &&
      field.relationship?.table &&
      !input.trashed
    ) {
      const config = field.relationship
      const materialize = Field.restore(field).materializeInput()

      if (!config.relationshipId) {
        const materialized = await this.materialize({
          ...materialize,
          sourceField: field,
          sourceTable: input.table,
          actorUserId: input.actor.id,
        })
        if (materialized.isLeft()) {
          return left(relationshipMaterializeException(t, materialized.value))
        }
      } else {
        const synced = await this.syncConfig({
          ...materialize,
          sourceField: field,
          sourceVisible: config.visible ?? true,
          sourceLabel: field.name,
        })
        if (synced.isLeft())
          return left(relationshipSyncException(t, synced.value))
      }

      const refreshed = await this.fields.findActiveById(field._id)
      if (refreshed) return right(refreshed)
    }

    return right(field)
  }
}
