import { UNSAFE_PATH_REGEX } from '@lowcodejs/shared'
import {
  left,
  right,
  FIELD_TYPE,
  RELATIONSHIP_SIDE,
  TABLE_PERMISSION,
  type RELATIONSHIP_ON_DELETE,
  FieldPresets,
  TitleFields,
  MATERIALIZATION_REFUSAL,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  RelationshipDefinition,
  Table,
  ValueOf,
  MaterializationDenied,
  RelationshipBindRefusal,
  RelationshipMaterializeRefusal,
  RelationshipPreflightRefusal,
  RelationshipSyncRefusal,
} from '@lowcodejs/shared'

import { Table as TableEntity } from '#domain/table/table.entity'
import type { FieldRepository } from '#repositories/field/field.repository'
import type { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import type { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import type { DateContract } from '#services/date/date.contract'
import type PermissionService from '#services/permission/permission.service'
import type SlugService from '#services/slug/slug.service'
import type TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

export type RelationshipMaterializeParams = {
  // Newly created RELATIONSHIP field (source side).
  readonly sourceField: Field
  // Table that contains the source field.
  readonly sourceTable: Table
  readonly onDelete: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  // Configuration of the mirror side (target). multiple derives the cardinality.
  readonly mirrorMultiple: boolean
  readonly mirrorVisible: boolean
  // Label/name of the mirror field; default = source table name.
  readonly mirrorLabel?: string
  /**
   * Who asked. Required: `materialize` writes to the **target** table (mirror
   * field + `_schema` + the four orders), and the target table comes by `_id` in the
   * body, never from the route `:slug` -- `TableAccessMiddleware` does not cover it.
   * Without the actor here there is no way to ask whether they may touch it.
   */
  readonly actorUserId: string
}

export type RelationshipPreflightParams = {
  // `relationship.table` from the body; absent becomes RELATIONSHIP_CONFIG_MISSING.
  readonly ref: { _id: string; slug: string } | null | undefined
  readonly actorUserId: string
}

export type RelationshipMaterializeResult = {
  readonly definitionId: string
  readonly mirrorFieldId: string
}

export type RelationshipSyncConfigParams = {
  // Source field already materialized (has relationship.relationshipId).
  readonly sourceField: Field
  readonly onDelete: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  readonly sourceVisible: boolean
  readonly sourceLabel: string
  readonly mirrorMultiple: boolean
  readonly mirrorVisible: boolean
  readonly mirrorLabel?: string
}

export type RelationshipBindParams = {
  readonly definition: RelationshipDefinition
  /** The table the route `TableAccessMiddleware` already authorized. */
  readonly routeTableSlug: string
  readonly actorUserId: string
}

/**
 * A RELATIONSHIP field born or changed as a pivot: the definition, the mirror field on
 * the target table, both sides bound and both `_schema` rebuilt. Orchestration
 * between field, definition, table and data collection, so it lives with the use-cases
 * (`domain.md` §7): the field and relationship routes, the schema import, the file
 * import job and the tables package import share it as their base.
 *
 * The subclasses declare the dependencies below in the constructor (same names) and call
 * `super()`: `fastify-decorators` resolves through `design:paramtypes`, which is only
 * emitted on the decorated class.
 */
export abstract class RelationshipMaterializationUseCase {
  protected abstract readonly tables: TableRepository
  protected abstract readonly rows: RowRepository
  protected abstract readonly slugService: SlugService
  protected abstract readonly fields: FieldRepository
  protected abstract readonly permission: PermissionService
  protected abstract readonly definitions: RelationshipDefinitionRepository
  protected abstract readonly tableLifecycle: TableLifecycleService
  protected abstract readonly date: DateContract
  protected abstract readonly transaction: UnitOfWork

  /**
   * A table that is not the route one requires `CREATE_FIELD`, as the route would require
   * if it were. The denial comes back as a value (`left` in the caller).
   */
  private async createFieldDenial(
    tableId: string,
    actorUserId: string,
  ): Promise<MaterializationDenied | null> {
    const access = await this.permission.accessToTableId({
      tableId,
      requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
      userId: actorUserId,
      httpMethod: 'POST',
    })
    if (access.isLeft()) return { denied: access.value }
    return null
  }

  // N:N (both sides multiple) generates a manageable mirror (formMode=manage).
  private formModeOf(
    sourceMultiple: boolean,
    mirrorMultiple: boolean,
  ): 'select' | 'manage' {
    if (sourceMultiple && mirrorMultiple) return 'manage'
    return 'select'
  }

  /** `_schema` of both ends rebuilt; a self-relationship rebuilds only one. */
  private async refreshEndpoints(endpoints: {
    source: { table: Table }
    target: { table: Table }
  }): Promise<void> {
    await this.refreshSchema(endpoints.source.table._id)
    if (endpoints.target.table._id !== endpoints.source.table._id)
      await this.refreshSchema(endpoints.target.table._id)
  }

  /**
   * The table is the same, but one of its fields changed configuration (bound or
   * unbound to a definition): the `_schema` of the fields as they are in the database,
   * and the store reassembled -- on Postgres that is what creates or drops the FK.
   */
  private async refreshSchema(tableId: string): Promise<void> {
    const table = await this.tables.detail(tableId)
    if (!table) return
    const refreshed = await this.tables.writeFieldLayout(
      table._id,
      TableEntity.schemaRefresh(table),
    )
    if (refreshed) await this.rows.sync(refreshed)
  }

  /**
   * The mirror slug becomes a `_schema` path: empty, or with `.`/`$`, does not
   * go in. It comes from `SlugService`, so the refusal should not happen; if
   * it does, it is the same 422 the field route would give.
   */
  private mirrorSlugRefusal(
    slug: string,
  ): RelationshipMaterializeRefusal | null {
    if (slug.length === 0) return MATERIALIZATION_REFUSAL.MIRROR_SLUG_MISSING
    if (UNSAFE_PATH_REGEX.test(slug)) {
      return MATERIALIZATION_REFUSAL.MIRROR_SLUG_UNSAFE
    }
    return null
  }

  /**
   * The `materialize` refusals without writing anything: missing configuration, missing
   * target and `CREATE_FIELD` on the target. Whoever writes the field before
   * materializing calls this first, otherwise the refusal leaves the field orphaned.
   * Returns the target table.
   */
  protected async preflight(
    params: RelationshipPreflightParams,
  ): Promise<Either<RelationshipPreflightRefusal, Table>> {
    const { ref, actorUserId } = params
    if (!ref) return left(MATERIALIZATION_REFUSAL.CONFIG_MISSING)

    const targetTable = await this.loadTargetTable(ref._id, ref.slug)
    if (!targetTable) {
      return left(MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND)
    }

    // The guard lives here, not in the callers, because there are three doors to the
    // same `attachField` on someone else's table: `field/fields/create`,
    // `field/fields/update` and `file-import`. What is required is the same the
    // route would require if the target were the `:slug` table: `CREATE_FIELD`.
    const denied = await this.createFieldDenial(targetTable._id, actorUserId)
    if (denied) return left(denied)

    return right(targetTable)
  }

  protected async materialize(
    params: RelationshipMaterializeParams,
  ): Promise<
    Either<RelationshipMaterializeRefusal, RelationshipMaterializeResult>
  > {
    const {
      sourceField,
      sourceTable,
      onDelete,
      mirrorMultiple,
      mirrorVisible,
      mirrorLabel,
    } = params
    const mirrorName = mirrorLabel ?? sourceTable.name

    const ref = sourceField.relationship?.table
    const checked = await this.preflight({
      ref,
      actorUserId: params.actorUserId,
    })
    if (checked.isLeft()) return left(checked.value)
    const targetTable = checked.value
    if (!ref) return left(MATERIALIZATION_REFUSAL.CONFIG_MISSING)

    // Dedup guard: a source field must have at most ONE definition. If it already
    // exists (re-materialization, the gap that generated the duplicates in migrations
    // 15/23 and in the double-submit), rebinds the field to the existing one instead of creating
    // another def + another mirror. Idempotent.
    const existing = await this.definitions.findActiveBySourceField(
      sourceField._id,
    )
    if (existing) {
      if (sourceField.relationship?.relationshipId !== existing._id) {
        await this.fields.setRelationship(sourceField._id, {
          ...sourceField.relationship,
          table: ref,
          field: sourceField.relationship?.field ?? existing.target.field,
          order: sourceField.relationship?.order ?? 'asc',
          relationshipId: existing._id,
          side: RELATIONSHIP_SIDE.SOURCE,
        })
      }
      return right({
        definitionId: existing._id,
        mirrorFieldId: existing.target.field._id,
      })
    }

    const mirrorSlug = this.resolveMirrorSlug(
      sourceTable,
      sourceField,
      targetTable,
    )

    // Mirror label: a readable field of the source table (not the
    // relationship field). Fallback to the source field itself.
    const mirrorLabelField = this.pickLabelField(sourceTable, {
      _id: sourceField._id,
      slug: sourceField.slug,
    })

    const mirrorFormMode = this.formModeOf(
      Boolean(sourceField.multiple),
      mirrorMultiple,
    )

    // Mirror, definition and both sides in the same transaction (decision #53): the
    // failing write undoes the previous ones, and the mirror is not left orphaned in the
    // target table.
    return this.transaction.run(
      async (): Promise<
        Either<RelationshipMaterializeRefusal, RelationshipMaterializeResult>
      > => {
        // 1. Mirror field on the target (opposite side).
        const slugRefusal = this.mirrorSlugRefusal(mirrorSlug)
        if (slugRefusal) return left(slugRefusal)
        const mirror = await this.fields.open(
          FieldPresets.create({
            name: mirrorName,
            slug: mirrorSlug,
            type: FIELD_TYPE.RELATIONSHIP,
            multiple: mirrorMultiple,
            showInFilter: false,
            widthInDetail: null,
            tip: null,
            relationship: {
              table: { _id: sourceTable._id, slug: sourceTable.slug },
              field: mirrorLabelField,
              order: 'asc',
              visible: mirrorVisible,
              relationshipId: null,
              side: RELATIONSHIP_SIDE.TARGET,
              onDelete,
              formMode: mirrorFormMode,
              // Espelho do lado oposto (source): deriva a cardinalidade/role.
              mirror: {
                multiple: Boolean(sourceField.multiple),
                visible: true,
                label: sourceField.name,
              },
            },
            allowCustomDropdownOptions: false,
            allowCreateRelationshipRecords: false,
          }),
        )

        // 2. RelationshipDefinition (source of truth of the link).
        const definition = await this.definitions.define({
          name: `${sourceTable.name} ↔ ${targetTable.name}`,
          source: {
            table: { _id: sourceTable._id, slug: sourceTable.slug },
            field: { _id: sourceField._id, slug: sourceField.slug },
            visible: true,
            label: sourceField.name,
          },
          target: {
            table: { _id: targetTable._id, slug: targetTable.slug },
            field: { _id: mirror._id, slug: mirror.slug },
            visible: mirrorVisible,
            label: mirrorName,
          },
          onDelete,
          createdAt: this.date.now(),
        })
        // N:N on Postgres is one pivot table per definition, created in the same
        // `pg` transaction; on Mongo, nothing.
        await this.tableLifecycle.ensurePivot(definition)

        // 3. Binds both sides to the definition.
        await this.fields.setRelationship(sourceField._id, {
          ...sourceField.relationship,
          table: ref,
          field:
            sourceField.relationship?.field ??
            this.pickLabelField(targetTable, {
              _id: mirror._id,
              slug: mirror.slug,
            }),
          order: sourceField.relationship?.order ?? 'asc',
          visible: true,
          relationshipId: definition._id.toString(),
          side: RELATIONSHIP_SIDE.SOURCE,
          onDelete,
          // Espelho do lado oposto (target): deriva a cardinalidade/role.
          mirror: {
            multiple: mirrorMultiple,
            visible: mirrorVisible,
            label: mirrorName,
          },
        })
        await this.fields.setRelationship(mirror._id, {
          table: { _id: sourceTable._id, slug: sourceTable.slug },
          field: mirrorLabelField,
          order: 'asc',
          visible: mirrorVisible,
          relationshipId: definition._id.toString(),
          side: RELATIONSHIP_SIDE.TARGET,
          onDelete,
          formMode: mirrorFormMode,
          // Espelho do lado oposto (source): deriva a cardinalidade/role.
          mirror: {
            multiple: Boolean(sourceField.multiple),
            visible: true,
            label: sourceField.name,
          },
        })

        // 4. Injects the mirror into the target (fields + orders + _schema + model).
        const attached = await this.tables.attachField(
          targetTable._id,
          TableEntity.fieldAttachment(targetTable, mirror),
        )
        // The target vanished after the preflight: the Left undoes the mirror.
        if (!attached) return left(MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND)
        // POST-update doc: with the old `updatedAt` the model cache hit and
        // served the schema without the mirror.
        await this.rows.sync(attached)

        // 5. Both `_schema` rebuilt with the pair already bound. The source went
        // into the table (and the mirror above) without `relationshipId`/`side`, and without the
        // role the path became a list: on Postgres the 1:N FK was born a list
        // column, the row stored `[id]` and the REVERSE side never matched it.
        await this.refreshEndpoints({
          source: { table: sourceTable },
          target: { table: targetTable },
        })

        return right({
          definitionId: definition._id.toString(),
          mirrorFieldId: mirror._id,
        })
      },
    )
  }

  protected async syncConfig(
    params: RelationshipSyncConfigParams,
  ): Promise<Either<RelationshipSyncRefusal, true>> {
    const relationshipId = params.sourceField.relationship?.relationshipId
    if (!relationshipId) {
      return left(MATERIALIZATION_REFUSAL.NOT_MATERIALIZED)
    }

    const definition = await this.definitions.findActiveDocument(relationshipId)
    if (!definition) {
      return left(MATERIALIZATION_REFUSAL.DEFINITION_NOT_FOUND)
    }

    const mirrorLabel = params.mirrorLabel ?? definition.target.label

    await this.definitions.configureEnds(definition._id, {
      onDelete: params.onDelete,
      source: {
        ...definition.source,
        visible: params.sourceVisible,
        label: params.sourceLabel,
      },
      target: {
        ...definition.target,
        visible: params.mirrorVisible,
        label: mirrorLabel,
      },
    })

    // Syncs the denormalized mirror of the source field: derives from the opposite side
    // (target), whose `multiple` just changed.
    await this.fields.setRelationship(params.sourceField._id, {
      ...params.sourceField.relationship,
      table: params.sourceField.relationship?.table ?? definition.target.table,
      field: params.sourceField.relationship?.field ?? definition.target.field,
      order: params.sourceField.relationship?.order ?? 'asc',
      visible: params.sourceVisible,
      relationshipId: definition._id.toString(),
      side: RELATIONSHIP_SIDE.SOURCE,
      onDelete: params.onDelete,
      mirror: {
        multiple: params.mirrorMultiple,
        visible: params.mirrorVisible,
        label: mirrorLabel,
      },
    })

    // Updates the mirror field: multiple (cardinality) + visibility +
    // denormalized mirror (opposite side = source).
    const mirror = await this.fields.findActiveById(definition.target.field._id)
    if (mirror) {
      const mirrorFormMode = this.formModeOf(
        Boolean(params.sourceField.multiple),
        params.mirrorMultiple,
      )

      await this.fields.setRelationship(
        mirror._id,
        {
          ...mirror.relationship,
          table: mirror.relationship?.table ?? definition.source.table,
          field: mirror.relationship?.field ?? definition.source.field,
          order: mirror.relationship?.order ?? 'asc',
          visible: params.mirrorVisible,
          relationshipId: definition._id.toString(),
          side: RELATIONSHIP_SIDE.TARGET,
          onDelete: params.onDelete,
          formMode: mirrorFormMode,
          mirror: {
            multiple: Boolean(params.sourceField.multiple),
            visible: params.sourceVisible,
            label: params.sourceLabel,
          },
        },
        { multiple: params.mirrorMultiple },
      )
    }

    return right(true)
  }

  // ── Definition created by the relationships route ─────────────

  /** Both ends of the definition, with the RELATIONSHIP field of each side. */
  private async endpointsOf(definition: RelationshipDefinition): Promise<{
    source: { table: Table; field: Field }
    target: { table: Table; field: Field }
  } | null> {
    const sourceTable = await this.loadTargetTable(
      definition.source.table._id,
      definition.source.table.slug,
    )
    const targetTable = await this.loadTargetTable(
      definition.target.table._id,
      definition.target.table.slug,
    )
    if (!sourceTable || !targetTable) return null
    const sourceField = sourceTable.fields.find(
      (field) => String(field._id) === definition.source.field._id,
    )
    const targetField = targetTable.fields.find(
      (field) => String(field._id) === definition.target.field._id,
    )
    if (!sourceField || !targetField) return null
    return {
      source: { table: sourceTable, field: sourceField },
      target: { table: targetTable, field: targetField },
    }
  }

  /**
   * A definition created by the relationships route, over two
   * RELATIONSHIP fields that already exist: writes in each field the `relationshipId`, the
   * `side`, the `onDelete` and the mirror of the other side, and rebuilds the `_schema`
   * of both tables. Without this the definition existed alone: the storage
   * role of each field was undefined and Postgres did not create the FK.
   * Authorizes `CREATE_FIELD` on the table that is not the route one.
   */
  protected async bindDefinition(
    params: RelationshipBindParams,
  ): Promise<Either<RelationshipBindRefusal, null>> {
    const { definition } = params
    const endpoints = await this.endpointsOf(definition)
    if (!endpoints) return left(MATERIALIZATION_REFUSAL.ENDPOINT_NOT_FOUND)

    // The route only authorized the `:slug` table; the other end requires the same
    // as the route would require if it were the route one.
    const other = [endpoints.source.table, endpoints.target.table].find(
      (table) => table.slug !== params.routeTableSlug,
    )
    if (other) {
      const denied = await this.createFieldDenial(other._id, params.actorUserId)
      if (denied) return left(denied)
    }

    const relationshipId = String(definition._id)
    const sides = [
      {
        own: endpoints.source,
        other: endpoints.target,
        side: RELATIONSHIP_SIDE.SOURCE,
      },
      {
        own: endpoints.target,
        other: endpoints.source,
        side: RELATIONSHIP_SIDE.TARGET,
      },
    ]

    // Both ends in the same transaction (decision #53): the second one failing
    // leaves the first as it was, and it is not stuck to a definition the
    // caller discards.
    return this.transaction.run(
      async (): Promise<Either<RelationshipBindRefusal, null>> => {
        for (const { own, other: opposite, side } of sides) {
          await this.fields.setRelationship(own.field._id, {
            ...own.field.relationship,
            table: { _id: opposite.table._id, slug: opposite.table.slug },
            field:
              own.field.relationship?.field ??
              this.pickLabelField(opposite.table, {
                _id: opposite.field._id,
                slug: opposite.field.slug,
              }),
            order: own.field.relationship?.order ?? 'asc',
            visible: own.field.relationship?.visible ?? true,
            relationshipId,
            side,
            onDelete: definition.onDelete,
            mirror: {
              multiple: Boolean(opposite.field.multiple),
              visible: opposite.field.relationship?.visible ?? true,
              label: opposite.field.name,
            },
          })
        }

        await this.refreshEndpoints(endpoints)
        return right(null)
      },
    )
  }

  /** The inverse: both fields lose the link with the deleted definition. */
  protected async unbindDefinition(
    definition: RelationshipDefinition,
  ): Promise<void> {
    const endpoints = await this.endpointsOf(definition)
    if (!endpoints) return
    for (const { field } of [endpoints.source, endpoints.target]) {
      if (!field.relationship) continue
      await this.fields.setRelationship(field._id, {
        ...field.relationship,
        relationshipId: null,
        side: null,
      })
    }
    await this.refreshEndpoints(endpoints)
  }

  /** The `onDelete` policy changed on the definition: the fields (and the FK) follow. */
  protected async syncOnDelete(
    definition: RelationshipDefinition,
  ): Promise<void> {
    const endpoints = await this.endpointsOf(definition)
    if (!endpoints) return
    for (const { field } of [endpoints.source, endpoints.target]) {
      if (!field.relationship) continue
      await this.fields.setRelationship(field._id, {
        ...field.relationship,
        onDelete: definition.onDelete,
      })
    }
    // The Postgres FK carries the `onDelete` in the DDL itself: `open()` compares and
    // recreates it.
    await this.refreshEndpoints(endpoints)
  }

  private async loadTargetTable(
    _id: string | undefined,
    slug: string | undefined,
  ): Promise<Table | null> {
    if (_id) {
      const byId = await this.tables.activeDetail(_id)
      if (byId) return byId
    }
    if (slug) return this.tables.activeDetailBySlug(slug)
    return null
  }

  // Table field used as the label of the options on the other side. No manual
  // selector (removed from the UI). The whole choice lives in `TitleFields.of`
  // (`shared/src/records/table.ts`), which absorbed this copy; what remains here is the
  // informed fallback — the relationship field itself —, which only this
  // caller has.
  private pickLabelField(
    table: Table,
    fallback: { _id: string; slug: string },
  ): { _id: string; slug: string } {
    const picked = TitleFields.of(table)
    if (picked) return { _id: picked._id, slug: picked.slug }
    return fallback
  }

  private resolveMirrorSlug(
    sourceTable: Table,
    sourceField: Field,
    targetTable: Table,
  ): string {
    const base = this.slugService.resolve({
      name: `${sourceTable.name} ${sourceField.name}`,
    })
    let slug = base.slug
    const used = new Set((targetTable.fields ?? []).map((f) => f.slug))
    let suffix = 1
    while (used.has(slug)) {
      slug = `${base.slug}-${suffix}`
      suffix++
    }
    return slug
  }
}
