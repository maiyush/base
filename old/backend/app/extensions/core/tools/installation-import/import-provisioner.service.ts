import {
  ROLE,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
  TABLE_PERMISSION,
  TablePresets,
  FieldPresets,
  FIELD_NATIVE_LIST,
  TableSchemas,
} from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { I18nText } from '#core/i18n'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { Found } from '#repositories/shared/or-fail'
import { TableRepository } from '#repositories/table/table.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import PermissionService from '#services/permission/permission.service'
import { JobFailure } from '#services/queue-worker/queue-worker.service'
import SlugService from '#services/slug/slug.service'

import type { RunState } from './ir.types'
import type { ResolvedPlanTable } from './plan-resolver.service'
import type { PlanFieldDefinition } from './plan.types'

type NewFieldDocument = {
  name: string
  slug: string
  type: string
  format: string | null
  multiple: boolean
  required: boolean
  native: boolean
  locked: boolean
  showInFilter: boolean
  permissions: ReturnType<typeof FieldPresets.permissions>
  widthInForm: number
  widthInList: number
  widthInDetail: number | null
  defaultValue: null
  relationship: null
  dropdown: Array<{ id: string; label: string }>
  category: never[]
  group: null
}

/**
 * The **target** of an installation import: creates the table that will receive the
 * data, creates its fields and decides in which order the tables are born.
 *
 * It came out of `ImportExecutor`, which had 665 lines and four subjects: job
 * state, target provisioning (this), source reading and row
 * writing. Provisioning happens **once per table**; writing a row happens
 * thousands of times.
 */
@Service()
export default class ImportProvisionerService {
  constructor(
    private readonly rowStores: RowRepository,
    private readonly slug: SlugService,
    private readonly permission: PermissionService,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly userGroups: UserGroupRepository,
  ) {}

  /**
   * A table that already existed and is going to be reused as the target: the apply
   * adds fields to it (`ensureFields` rewrites `fields`, `_schema` and the
   * four orders) and writes rows with the native driver. `USE_INSTALLATION_IMPORT`
   * is an area capability and says nothing about WHICH table.
   *
   * It holds for both branches: the plan's `targetTableId` and -- the path that
   * no report saw -- the table found **by slug**, which hits someone else's table
   * without citing any `_id`, just by naming the plan with its slug.
   */
  private async assertCanProvision(
    tableId: string,
    userId: string,
  ): Promise<void> {
    const required = [
      TABLE_PERMISSION.CREATE_FIELD,
      TABLE_PERMISSION.CREATE_ROW,
    ]

    for (const requiredPermission of required) {
      const access = await this.permission.accessToTableId({
        tableId,
        requiredPermission,
        userId,
        httpMethod: 'POST',
      })
      // Runs in the apply worker, and not in a request: the denial aborts the job,
      // and the executor's `catch` stores its message in the report.
      if (access.isLeft()) {
        throw JobFailure.ofTableIdDenial(access.value)
      }
    }
  }

  /**
   * A referenced table is born before whoever references it: a relationship
   * pointing to a table that does not exist yet has nowhere to point.
   */
  sortTopologically(tables: ResolvedPlanTable[]): ResolvedPlanTable[] {
    const bySlug = new Map(
      tables.map((table) => [table.planTable.source.slug, table]),
    )

    const ordered: ResolvedPlanTable[] = []
    const visited = new Set<string>()
    const visiting = new Set<string>()

    const visit = (slug: string): void => {
      if (visited.has(slug)) return
      // Cycle: stops here and lets the original order resolve it.
      if (visiting.has(slug)) return

      const table = bySlug.get(slug)
      if (!table) return

      visiting.add(slug)

      for (const field of table.sourceTable.fields) {
        if (!field.relationTargetSlug) continue
        if (field.relationTargetSlug === slug) continue
        visit(field.relationTargetSlug)
      }

      visiting.delete(slug)
      visited.add(slug)
      ordered.push(table)
    }

    for (const table of tables) visit(table.planTable.source.slug)

    return ordered
  }

  // ----------------------------------------------------------------
  // Fase `table`
  // ----------------------------------------------------------------

  /** The target table, created or reused. */
  async ensureTable(table: ResolvedPlanTable, state: RunState): Promise<Table> {
    if (table.targetTableId) {
      const existing = await this.tables.activeDetail(table.targetTableId)

      if (existing) {
        await this.assertCanProvision(existing._id, state.userId)
        return existing
      }
    }

    const desiredSlug = this.slug.normalize(table.targetTableName)

    // Idempotency: the plan may have been applied before, or the operator may
    // have created the table by hand in the meantime. Reusing is the correct
    // behaviour; creating a second `clientes-2` would be the wrong one.
    const bySlug = await this.tables.activeDetailBySlug(desiredSlug)
    if (bySlug) {
      await this.assertCanProvision(bySlug._id, state.userId)
      return bySlug
    }

    // Free among active tables is not free: a trashed table keeps its row
    // collection, keyed by slug, until purged, and a reserved or invalid slug
    // is no table name. `uniqueTableSlug` treats both as taken (`clientes-2`), as
    // `POST /tables` does; reusing the slug made the actor OWNER of the
    // trashed table's rows.
    const allocated = this.slug.uniqueTableSlug(
      desiredSlug,
      await this.tables.slugsStartingWith(desiredSlug),
    )
    if (allocated.isLeft()) {
      // The sentence is born in SlugService, outside the catalog.
      throw new JobFailure(
        I18nText.untranslated(allocated.value.message),
        'INVALID_TABLE_SLUG',
      )
    }
    const slug = allocated.value

    const nativeFields = await this.fields.openMany(FIELD_NATIVE_LIST)
    const nativeFieldIds = nativeFields.map((field) => field._id)

    const registeredGroup = await this.userGroups.findActiveIdBySlug(
      ROLE.REGISTERED,
    )

    const created = await this.tables.open({
      name: table.targetTableName,
      slug,
      description: table.sourceTable.description,
      _schema: TableSchemas.of(nativeFields),
      fields: nativeFieldIds,
      type: TABLE_TYPE.TABLE,
      style: TABLE_STYLE.LIST,
      owner: state.userId,
      permissions: TablePresets.defaultPermissions(registeredGroup),
      members: [{ user: state.userId, profile: TABLE_PROFILE.OWNER }],
      fieldOrderList: nativeFieldIds,
      fieldOrderForm: nativeFieldIds,
      fieldOrderFilter: nativeFieldIds,
      fieldOrderDetail: nativeFieldIds,
    })

    state.tablesCreated.push(slug)

    return created
  }

  // ----------------------------------------------------------------
  // Fase `table+fields`
  // ----------------------------------------------------------------

  private toFieldDocument(definition: PlanFieldDefinition): NewFieldDocument {
    return {
      name: definition.name,
      slug: definition.slug,
      type: definition.type,
      format: definition.format,
      multiple: definition.multiple,
      required: definition.required,
      native: false,
      locked: false,
      showInFilter: false,
      permissions: FieldPresets.permissions(true, true, true),
      widthInForm: 50,
      widthInList: 10,
      widthInDetail: null,
      defaultValue: null,
      relationship: null,
      // The source's option ids: with the same id on both sides, the stored
      // value is already the right one and the created field does not need `valueMaps`.
      dropdown: definition.dropdown ?? [],
      category: [],
      group: null,
    }
  }

  /**
   * Creates the missing fields and recompiles the dynamic model.
   *
   * Follows the same path as the core's field creation use-case: builds the
   * `_schema` with `TableSchemas` and recompiles the store through `RowRepository`. Without that
   * recompilation the in-memory schema would stay without the new fields.
   */
  async ensureFields(
    table: ResolvedPlanTable,
    target: Table,
    state: RunState,
  ): Promise<Table> {
    const existingSlugs = new Set(
      (target.fields ?? []).map((field) => field.slug),
    )

    const pending = table.mappings.flatMap((mapping) => {
      if (!mapping.create || existingSlugs.has(mapping.targetSlug)) return []
      return [mapping.create]
    })

    if (pending.length === 0) return target

    const created = await this.fields.openMany(
      pending.map((create) => this.toFieldDocument(create)),
    )

    for (const field of created) {
      state.fieldsCreated.push(`${target.slug}.${field.slug}`)
    }

    const fields = [...(target.fields ?? []), ...created]
    const _schema = { ...target._schema, ...TableSchemas.of(fields) }
    const fieldIds = fields.map((field) => field._id)

    // POST-update doc: with the old `updatedAt` the model cache hit and served
    // the schema from before the imported fields.
    const updatedTable = await Found.orFail(
      this.tables.writeFieldLayout(target._id, {
        fields: fieldIds,
        schema: _schema,
        fieldOrderList: fieldIds,
        fieldOrderForm: fieldIds,
        fieldOrderFilter: fieldIds,
        fieldOrderDetail: fieldIds,
      }),
    )
    await this.rowStores.sync(updatedTable)

    return updatedTable
  }
}
