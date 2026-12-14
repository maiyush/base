import { FieldRules } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TableFields,
  FIELD_NATIVE_LIST,
  FieldPresets,
  UserRoles,
  TableOwnership,
  RowValues,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  GoogleDriveFields,
  LayoutFields,
  Table,
  RowFieldGroupItem,
  RowWriteDocument,
  RowWriteValue,
  TableModelPayload,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { left, right } from '#core/either'
import type { Either } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { InvalidRawDocumentKey } from '#core/write-refusal'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CloneRelationshipRemapperService from '#extensions/core/tools/clone-table/clone-relationship-remapper.service'
import type {
  CloneContext,
  CloneTableDeps,
  CloneTableResponse,
  CloneTableUseCasePayload,
} from '#extensions/core/tools/clone-table/clone-table.types'
import { tableIdDenialException } from '#extensions/core/tools/clone-table/tables/_shared.table-refusal'
import TableTemplateService from '#extensions/core/tools/clone-table/templates/table-template.service'
import TemplateFieldService from '#extensions/core/tools/clone-table/templates/template-field.service'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import SlugService from '#services/slug/slug.service'
import TablePurgeService from '#services/table-purge/table-purge.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = CloneTableResponse

type CopiedRowsByTable = Map<string, Map<string, string>>

/**
 * What a clone stored, for the undo: every table it opened and every field it
 * created, as each write happens. Mongo has no transaction (decision #69).
 */
type CloneTrail = {
  readonly tables: Array<Pick<Table, '_id' | 'slug' | 'fields'>>
  readonly fieldIds: string[]
}

@Service()
export default class CloneTableTableCloneUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly rowStorage: RowRepository,
    private readonly slugService: SlugService,
    private readonly tableTemplate: TableTemplateService,
    private readonly permission: PermissionService,
    private readonly relationshipRemapper: CloneRelationshipRemapperService,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly users: UserRepository,
    private readonly templateFields: TemplateFieldService,
    private readonly rowGuard: RowAccessGuardService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    private readonly tablePurge: TablePurgeService,
  ) {}

  /**
   * Each source table cited in the body goes through the same access decision
   * the route would apply if it were the `:slug` table.
   *
   * `VIEW_TABLE` for whoever only hands over the structure; `VIEW_ROW` in addition for whoever
   * shows up in `copyDataTableIds`, because then the rows are copied.
   */
  private async assertCanReadSources(
    t: Translate,
    payload: CloneTableUseCasePayload,
  ): Promise<HTTPException | null> {
    const structureIds = new Set<string>()
    for (const id of payload.baseTableIds ?? []) structureIds.add(id)
    if (payload.baseTableId) structureIds.add(payload.baseTableId)

    return await this.assertCanRead(
      t,
      payload.actor.id,
      structureIds,
      new Set<string>(payload.copyDataTableIds ?? []),
    )
  }

  /**
   * `VIEW_TABLE` on every table whose structure goes out, `VIEW_ROW` in addition on those
   * whose rows are copied.
   */
  private async assertCanRead(
    t: Translate,
    actorUserId: string,
    structure: Set<string>,
    dataIds: Set<string>,
  ): Promise<HTTPException | null> {
    const structureIds = new Set<string>(structure)
    for (const id of dataIds) structureIds.add(id)

    if (structureIds.size === 0) return null

    const actor = await this.users.findActiveView(actorUserId)

    for (const tableId of structureIds) {
      // An id that is a template, and not a table, does not come through here:
      // `tableTemplate.findById` resolves first and returns a structure embedded in the
      // code, without touching the database.
      if (this.tableTemplate.findById(tableId)) continue

      const required: Array<ValueOf<typeof TABLE_PERMISSION>> = [
        TABLE_PERMISSION.VIEW_TABLE,
      ]
      if (dataIds.has(tableId)) required.push(TABLE_PERMISSION.VIEW_ROW)

      for (const requiredPermission of required) {
        const access = await this.permission.accessToTableId({
          tableId,
          requiredPermission,
          user: actor,
          userId: actorUserId,
          userRole: UserRoles.resolve(actor),
          httpMethod: 'POST',
        })
        if (access.isLeft()) return tableIdDenialException(t, access.value)
      }
    }

    return null
  }

  private getTemplateDeps(): CloneTableDeps {
    return {
      rowService: this.rowService,
      slugService: this.slugService,
      templateFields: this.templateFields,
    }
  }

  /**
   * Clones the source tables (and the related ones) with their fields, and the
   * rows asked for.
   *
   * Compensation (decision #69, Mongo without a transaction): each table and
   * field goes into the trail as it is written; a `left` or a throw after the
   * first write purges them (`undo`), so a failed clone leaves neither tables
   * nor fields behind, nor the copy's name taken. With Postgres the rows also
   * roll back with the unit of work.
   */
  async execute(payload: CloneTableUseCasePayload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const trail: CloneTrail = { tables: [], fieldIds: [] }
    try {
      if (!payload.actor.id) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.owner_id_required'),
            'OWNER_ID_REQUIRED',
          ),
        )
      }

      // The route requires `USE_CLONE_TABLE`, but no guard looked at the SOURCE
      // tables: they come by `_id` in the body, and `TableAccessMiddleware` only
      // knows the route slug. Whoever had the tool's capability cloned the
      // structure -- and, with `copyDataTableIds`, the rows -- of any table
      // of the environment, and the clone was born with `owner` = the caller.
      const denied = await this.assertCanReadSources(t, payload)
      if (denied) return left(denied)

      const templateDeps = this.getTemplateDeps()

      const template = this.tableTemplate.findById(payload.baseTableId ?? '')
      if (!payload.baseTableIds?.length && template) {
        const conflict = await this.nameConflict(t, payload.name)
        if (conflict) return left(conflict)
        return await this.tableTemplate.create(template, payload, templateDeps)
      }

      let requestedBaseTableIds: string[] = []
      if (payload.baseTableIds?.length) {
        requestedBaseTableIds = [...new Set(payload.baseTableIds)]
      }
      if (!payload.baseTableIds?.length && payload.baseTableId) {
        requestedBaseTableIds = [payload.baseTableId]
      }

      const expanded = await this.expandTablesWithRelationships(
        t,
        requestedBaseTableIds.filter((id) => !this.tableTemplate.findById(id)),
      )
      if (expanded.isLeft()) return left(expanded.value)
      const baseTables = expanded.value
      const baseTableIds = baseTables.map((table) => table._id)

      // The expansion above pulls the related tables (and the data one, below,
      // the related tables of those whose rows are copied). The guard before only saw
      // the requested ids: structure **and rows** of a table the actor does not
      // see came out cloned for being the neighbour of one they do see.
      const expandedData = this.expandDataCopyTableIds({
        tablesById: new Map(baseTables.map((table) => [table._id, table])),
        requestedCopyDataTableIds: payload.copyDataTableIds ?? [],
      })
      const deniedExpanded = await this.assertCanRead(
        t,
        payload.actor.id,
        new Set(baseTableIds),
        expandedData,
      )
      if (deniedExpanded) return left(deniedExpanded)

      // Whatever fails halfway, or the refusal after creating, is undone by
      // `undo` from the trail (decision #69). Without it each attempt left
      // tables and fields half-done, with the copy's name taken.
      const result = await this.transaction.run(async (): Promise<Response> => {
        // A template in the batch is not a database table: it went into the expansion and came
        // out as "Tabela base nao encontrada". Each one becomes a table through its own
        // template, with the same prefix as the copies.
        const templateTables: Table[] = []
        for (const id of requestedBaseTableIds) {
          const descriptor = this.tableTemplate.findById(id)
          if (!descriptor) continue
          const name = await this.buildCloneName({
            baseName: descriptor.description,
            name: payload.name ?? '',
            usePrefix: true,
          })
          const created = await this.tableTemplate.create(
            descriptor,
            { ...payload, name },
            templateDeps,
          )
          if (created.isLeft()) return left(created.value)
          trail.tables.push(created.value.table)
          templateTables.push(created.value.table)
        }

        const isBatchClone = Boolean(payload.baseTableIds?.length)
        const usePrefix = isBatchClone || baseTableIds.length > 1

        // The 409 only holds when the copy takes the typed name. With the expansion, it
        // becomes a prefix (`<name> <table>`), and "Clientes" already existing does not
        // prevent "Clientes Clientes".
        if (!usePrefix) {
          const conflict = await this.nameConflict(t, payload.name)
          if (conflict) return left(conflict)
        }

        const cloneContexts: CloneContext[] = []

        for (const baseTable of baseTables) {
          const cloneName = await this.buildCloneName({
            baseName: baseTable.name,
            name: payload.name ?? '',
            usePrefix,
          })

          const context = await this.cloneExistingTable({
            baseTable,
            name: cloneName,
            actorUserId: payload.actor.id,
            trail,
          })

          cloneContexts.push(context)
        }

        const remappedContexts =
          await this.relationshipRemapper.remap(cloneContexts)

        const tables = [
          ...remappedContexts.map((context) => context.table),
          ...templateTables,
        ]
        const firstTable = tables[0]
        if (!firstTable) {
          return left(
            HTTPException.BadRequest(
              t('ext_core.clone_table_required'),
              'TABLE_REQUIRED',
            ),
          )
        }

        const copied = await this.copySelectedRows({
          actorUserId: payload.actor.id,
          contexts: remappedContexts,
          requestedCopyDataTableIds: payload.copyDataTableIds ?? [],
        })
        if (copied.isLeft())
          return left(ErrorTranslation.rawDocumentKeyException(t, copied.value))

        return right({
          table: firstTable,
          tables,
          fieldIdMap: remappedContexts[0]?.fieldIdMap ?? {},
          fieldIdMaps: remappedContexts.reduce<
            Record<string, Record<string, string>>
          >((acc, context) => {
            acc[context.baseTable._id] = context.fieldIdMap
            return acc
          }, {}),
        })
      })
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      await this.undo(trail)
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)

      logger.error({ err: error }, '[tools > clone-table][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.clone_table_error'),
          'CLONE_TABLE_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes a clone that failed after writing. Best effort: a failure here is
   * logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: CloneTrail): Promise<void> {
    try {
      for (const table of trail.tables) await this.tablePurge.purge(table)
      if (trail.fieldIds.length > 0)
        await this.fields.deleteMany(trail.fieldIds)
    } catch (error) {
      logger.error({ err: error }, '[tools > clone-table][undo] incompleto')
    }
  }

  /**
   * The source's server-side scripts, blank for whoever may not edit the
   * source: reading `methods.*.code` takes UPDATE_TABLE (show redacts it), and
   * the clone made the cloner OWNER of a copy that carried the code.
   */
  private async methodsFor(
    baseTable: Table,
    actorUserId: string,
  ): Promise<Table['methods']> {
    const access = await this.permission.accessToTableId({
      tableId: baseTable._id,
      requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
      userId: actorUserId,
      httpMethod: 'PUT',
    })
    if (access.isRight()) return baseTable.methods
    return TableEntity.blankMethods(baseTable.methods)
  }

  private async cloneExistingTable({
    baseTable,
    name,
    actorUserId,
    trail,
  }: {
    baseTable: Table
    name: string
    actorUserId: string
    trail: CloneTrail
  }): Promise<CloneContext> {
    const newSlug = this.slugService.normalize(name)

    const { nativeFields, nativeFieldIds } = await this.createNativeFields()
    trail.fieldIds.push(...nativeFieldIds)

    const nativeIdMap: Record<string, string> = {}
    const baseNativeFields = baseTable.fields.filter((f) => f.native)
    for (const baseNative of baseNativeFields) {
      const matched = nativeFields.find((nf) => nf.slug === baseNative.slug)
      if (matched) {
        nativeIdMap[baseNative._id] = matched._id
      }
    }

    const nonNativeFields = baseTable.fields.filter(
      (f) => !f.native && !f.trashed,
    )

    const { newFieldIds, fieldIdMap, clonedFields } = await this.cloneFields(
      nonNativeFields,
      trail,
    )

    const combinedFieldIdMap = { ...nativeIdMap, ...fieldIdMap }

    const clonedGroups = await this.cloneGroups(
      baseTable.groups,
      clonedFields,
      combinedFieldIdMap,
      trail,
    )

    const _schema = TableSchemas.of(
      [...nativeFields, ...clonedFields],
      clonedGroups,
    )

    const [orderList, orderForm, orderFilter, orderDetail] = (
      [
        'fieldOrderList',
        'fieldOrderForm',
        'fieldOrderFilter',
        'fieldOrderDetail',
      ] as const
    ).map((key) => this.remapFieldIds(baseTable[key], combinedFieldIdMap))

    const createPayload: TableModelPayload = {
      _schema,
      name,
      slug: newSlug,
      description: baseTable.description ?? null,
      type: baseTable.type,
      logo: baseTable.logo?._id ?? null,
      fields: [...nativeFieldIds, ...newFieldIds],
      style: baseTable.style,
      permissions: baseTable.permissions,
      // Whoever clones is the owner, and the only member: copying `members` left the
      // original's owner as OWNER of the copy and the cloner out.
      members: [{ user: actorUserId, profile: TABLE_PROFILE.OWNER }],
      owner: actorUserId,
      fieldOrderList: orderList,
      fieldOrderForm: orderForm,
      fieldOrderFilter: orderFilter,
      fieldOrderDetail: orderDetail,
      methods: await this.methodsFor(baseTable, actorUserId),
      groups: clonedGroups,
      order: this.remapOrder(baseTable.order, combinedFieldIdMap),
      layoutFields: this.remapLayoutFields(
        baseTable.layoutFields,
        combinedFieldIdMap,
      ),
      googleDriveFields: this.remapGoogleDriveFields(
        baseTable.googleDriveFields,
        combinedFieldIdMap,
      ),
      // Without this the copy lost the slug field, and since the title field
      // also feeds `sharedRowSlug` this stopped being "the copy has no
      // friendly link": a table with `rowSlugFieldId` on one field and
      // `layoutFields.title` on another started generating, in the copy, a link from
      // the **title** -- links different from the original, without warning.
      rowSlugFieldId: this.remapFieldId(
        baseTable.rowSlugFieldId,
        combinedFieldIdMap,
      ),
    }

    const newTable = await this.tables.open(createPayload)
    trail.tables.push(newTable)

    return {
      baseTable,
      table: newTable,
      fields: [...nativeFields, ...clonedFields],
      groups: clonedGroups,
      fieldIdMap: combinedFieldIdMap,
    }
  }

  private async expandTablesWithRelationships(
    t: Translate,
    tableIds: string[],
  ): Promise<Either<HTTPException, Table[]>> {
    const result = new Map<string, Table>()
    const queue = [...new Set(tableIds)]

    while (queue.length > 0) {
      const tableId = queue.shift()
      if (tableId === undefined) break
      if (result.has(tableId)) continue

      const table = await this.tables.activeDetail(tableId)
      if (!table) {
        return left(
          HTTPException.NotFound(
            t('ext_core.clone_base_table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      result.set(table._id, table)

      for (const relationshipField of this.getRelationshipFields(table)) {
        const relatedTableId = relationshipField.relationship?.table?._id
        if (relatedTableId && !result.has(relatedTableId)) {
          queue.push(relatedTableId)
        }
      }
    }

    return right(Array.from(result.values()))
  }

  private getRelationshipFields(table: Table): Field[] {
    return TableFields.all(
      table,
      (field) => field.type === FIELD_TYPE.RELATIONSHIP && !field.trashed,
    )
  }

  private async cloneFields(
    fields: Field[],
    trail: CloneTrail,
  ): Promise<{
    newFieldIds: string[]
    fieldIdMap: Record<string, string>
    clonedFields: Field[]
  }> {
    const newFieldIds: string[] = []
    const fieldIdMap: Record<string, string> = {}
    const clonedFields: Field[] = []

    if (!fields) {
      return { newFieldIds, fieldIdMap, clonedFields }
    }

    for (const field of fields) {
      const createdFieldDoc = await this.fields.open(FieldPresets.copyOf(field))
      const createdField = createdFieldDoc
      trail.fieldIds.push(createdField._id)

      newFieldIds.push(createdField._id)
      fieldIdMap[field._id] = createdField._id
      clonedFields.push(createdField)
    }

    return { newFieldIds, fieldIdMap, clonedFields }
  }

  private async createNativeFields(): Promise<{
    nativeFields: Field[]
    nativeFieldIds: string[]
  }> {
    const nativeFields = await this.fields.openMany(FIELD_NATIVE_LIST)
    const nativeFieldIds = nativeFields.map((f) => f._id)
    return { nativeFields, nativeFieldIds }
  }

  private remapFieldIds(
    ids: string[] | undefined,
    map: Record<string, string>,
  ): string[] {
    if (!ids) return []

    return ids.flatMap((id) => {
      const mapped = map[id]
      if (!mapped) return []
      return [mapped]
    })
  }

  private remapOrder(
    order: Table['order'] | undefined,
    map: Record<string, string>,
  ): Table['order'] {
    if (!order?.field) return null

    const field = map[order.field]
    if (!field) return null

    return { field, direction: order.direction }
  }

  /** A field id of the source table to the equivalent id of the copy. */
  private remapFieldId(
    fieldId: string | null,
    map: Record<string, string>,
  ): string | null {
    if (!fieldId) return null
    return map[fieldId] ?? null
  }

  private remapLayoutFields(
    layoutFields: LayoutFields | undefined,
    map: Record<string, string>,
  ): LayoutFields | undefined {
    if (!layoutFields) return undefined

    const remap = (value: string | null): string | null => {
      if (!value) return null
      return map[value] ?? null
    }

    return {
      title: remap(layoutFields.title),
      description: remap(layoutFields.description),
      cover: remap(layoutFields.cover),
      category: remap(layoutFields.category),
      startDate: remap(layoutFields.startDate),
      endDate: remap(layoutFields.endDate),
      color: remap(layoutFields.color),
      participants: remap(layoutFields.participants),
      reminder: remap(layoutFields.reminder),
    }
  }

  private remapGoogleDriveFields(
    fields: GoogleDriveFields | undefined,
    map: Record<string, string>,
  ): GoogleDriveFields | undefined {
    if (!fields) return undefined

    return {
      name: this.remapFieldId(fields.name, map),
      mimeType: this.remapFieldId(fields.mimeType, map),
      owner: this.remapFieldId(fields.owner, map),
      modifiedTime: this.remapFieldId(fields.modifiedTime, map),
      link: this.remapFieldId(fields.link, map),
      thumbnail: this.remapFieldId(fields.thumbnail, map),
    }
  }

  /** 409 when a live table with the name's slug already exists. */
  private async nameConflict(
    t: Translate,
    name: string,
  ): Promise<HTTPException | null> {
    const existingTable = await this.tables.activeDetailBySlug(
      this.slugService.normalize(name),
    )
    if (!existingTable) return null
    return HTTPException.Conflict(
      t('ext_core.clone_table_already_exists'),
      'TABLE_ALREADY_EXISTS',
      { name: t('ext_core.clone_table_already_exists') },
    )
  }

  private async buildCloneName({
    baseName,
    name,
    usePrefix,
  }: {
    baseName: string
    name: string
    usePrefix: boolean
  }): Promise<string> {
    const trimmedName = name.trim()
    let candidate = trimmedName || `Clone de ${baseName}`
    // With a space between the two: the validator trims the prefix, so the "Clone de "
    // the screen suggests arrived as "Clone de" and the clone came out "Clone deClientes".
    if (usePrefix && trimmedName) candidate = `${trimmedName} ${baseName}`
    if (usePrefix && !trimmedName) candidate = `Clone de ${baseName}`

    return this.ensureUniqueTableName(candidate)
  }

  /** The name, or `"<name> N"`, whose slug is not a live table's. */
  private async ensureUniqueTableName(name: string): Promise<string> {
    const isTaken = async (slug: string): Promise<boolean> =>
      this.tables.activeSlugTaken(slug)

    if (!(await isTaken(this.slugService.normalize(name)))) return name
    return this.slugService.uniqueAsync(name, isTaken)
  }

  private async copySelectedRows({
    actorUserId,
    contexts,
    requestedCopyDataTableIds,
  }: {
    actorUserId: string
    contexts: CloneContext[]
    requestedCopyDataTableIds: string[]
  }): Promise<Either<InvalidRawDocumentKey, true>> {
    if (requestedCopyDataTableIds.length === 0) return right(true)

    const copyDataTableIds = this.expandDataCopyTableIds({
      tablesById: new Map(
        contexts.map((context) => [context.baseTable._id, context.baseTable]),
      ),
      requestedCopyDataTableIds,
    })

    const actorIsPrivileged = await this.userGroup.isPrivileged(
      await this.users.findActiveView(actorUserId),
    )

    const copiedRowsByTable: CopiedRowsByTable = new Map()
    const copiedRows: Array<{
      context: CloneContext
      sourceRow: RowWriteDocument
      clonedRowId: string
    }> = []

    for (const context of contexts) {
      if (!copyDataTableIds.has(context.baseTable._id)) continue

      // Only what the cloner may read: the listing's row cut (guards and
      // private forum channel) and no value of a field hidden from them.
      const baseTable = context.baseTable
      const rows = await this.rowStorage.findAllRaw(baseTable, {
        filter: await this.rowGuard.composeBulkReadQuery({
          table: baseTable,
          actorUserId,
        }),
      })
      const isOwner = TableOwnership.ownerId(baseTable) === actorUserId
      const hidden = await this.fieldVisibility.hiddenSlugs({
        fields: baseTable.fields,
        context: 'detail',
        userId: actorUserId,
        isOwner,
      })
      // Password hashes go to the clone only when the cloner owns the source
      // or is privileged: anyone else only ever sees them masked, and as owner
      // of the clone could read them out.
      const keepSecrets = isOwner || actorIsPrivileged
      const rowIdMap = new Map<string, string>()
      copiedRowsByTable.set(context.baseTable._id, rowIdMap)

      // The copy goes as it is: a row valid at the source (draft, hidden
      // required, field created later) cannot be refused by the copy's
      // shape. The draft store writes without requiring `required`.
      const relaxed = TableSchemas.draft(context.table)
      // A relationship FK goes in null: it still points to the source's
      // rows, and in Postgres the real FK refuses a target that is not the copy's. The
      // remapping below stores the right value.
      const relationshipSlugs = (context.table.fields ?? [])
        .filter((field) => field.type === FIELD_TYPE.RELATIONSHIP)
        .map((field) => field.slug)
      for (const source of rows) {
        let row = this.fieldVisibility.project(source, hidden)
        if (!keepSecrets) row = this.withoutSecrets(row, baseTable)
        const detached: RowWriteDocument = { ...row }
        for (const slug of relationshipSlugs) {
          if (slug in detached) detached[slug] = null
        }
        const cloned = await this.rowStorage.insertRaw(relaxed, detached)
        // A key with `.` or `$` at the source: the clone stops, as it stopped when the
        // guard threw, and the route answers the refusal.
        if (cloned.isLeft()) return left(cloned.value)
        rowIdMap.set(ObjectIds.idOfOrNull(row._id) ?? '', cloned.value._id)
        copiedRows.push({
          context,
          sourceRow: row,
          clonedRowId: cloned.value._id,
        })
      }
    }

    for (const copiedRow of copiedRows) {
      const data = this.remapRowRelationshipValues({
        context: copiedRow.context,
        row: copiedRow.sourceRow,
        copiedRowsByTable,
      })

      await this.rowService.update({
        table: TableSchemas.draft(copiedRow.context.table),
        _id: copiedRow.clonedRowId,
        data,
      })
    }

    return right(true)
  }

  /**
   * The copy of the row with `null` in the password fields, at the top level and in the
   * items of each group. The items are copied: the array is still the source row's.
   */
  private withoutSecrets(
    row: RowWriteDocument,
    table: Table,
  ): RowWriteDocument {
    const copy: RowWriteDocument = { ...row }
    for (const field of table.fields ?? []) {
      if (FieldRules.isPasswordField(field) && field.slug in copy)
        copy[field.slug] = null
    }
    for (const group of table.groups ?? []) {
      const secrets = (group.fields ?? []).filter(FieldRules.isPasswordField)
      const items = copy[group.slug]
      if (secrets.length === 0 || !RowValues.isList(items)) continue
      copy[group.slug] = items
        .filter((item) => RowValues.isGroupItem(item))
        .map((item) => {
          const next: RowFieldGroupItem = { ...item }
          for (const field of secrets) {
            if (field.slug in next) next[field.slug] = null
          }
          return next
        })
    }
    return copy
  }

  private expandDataCopyTableIds({
    tablesById,
    requestedCopyDataTableIds,
  }: {
    tablesById: Map<string, Table>
    requestedCopyDataTableIds: string[]
  }): Set<string> {
    const result = new Set<string>()
    const queue = [...new Set(requestedCopyDataTableIds)]

    while (queue.length > 0) {
      const tableId = queue.shift()
      if (tableId === undefined) break
      if (result.has(tableId)) continue

      const table = tablesById.get(tableId)
      if (!table) continue

      result.add(tableId)

      for (const relationshipField of this.getRelationshipFields(table)) {
        const relatedTableId = relationshipField.relationship?.table?._id
        if (relatedTableId && !result.has(relatedTableId)) {
          queue.push(relatedTableId)
        }
      }
    }

    return result
  }

  private remapRowRelationshipValues({
    context,
    row,
    copiedRowsByTable,
  }: {
    context: CloneContext
    row: RowWriteDocument
    copiedRowsByTable: CopiedRowsByTable
  }): RowWriteDocument {
    const data = { ...row }

    delete data._id
    delete data.createdAt
    delete data.updatedAt

    for (const field of context.baseTable.fields ?? []) {
      if (field.type === FIELD_TYPE.RELATIONSHIP) {
        const remapped = this.remapRelationshipValue({
          value: data[field.slug],
          field,
          copiedRowsByTable,
        })
        if (remapped !== undefined) data[field.slug] = remapped
        continue
      }

      if (field.type !== FIELD_TYPE.FIELD_GROUP || !field.group?.slug) {
        continue
      }

      const group = context.baseTable.groups?.find(
        (candidate) => candidate.slug === field.group?.slug,
      )
      if (!group) continue

      const groupRows = data[field.slug]
      if (!RowValues.isList(groupRows)) continue

      data[field.slug] = groupRows
        .filter((groupRow) => RowValues.isGroupItem(groupRow))
        .map((groupRow) => {
          const nextGroupRow: RowFieldGroupItem = { ...groupRow }
          for (const groupField of group.fields ?? []) {
            if (groupField.type !== FIELD_TYPE.RELATIONSHIP) continue
            const remapped = this.remapRelationshipValue({
              value: nextGroupRow[groupField.slug],
              field: groupField,
              copiedRowsByTable,
            })
            if (remapped === undefined) continue
            nextGroupRow[groupField.slug] = RowValues.toGroupItemValue(remapped)
          }
          return nextGroupRow
        })
    }

    return data
  }

  private remapRelationshipValue({
    value,
    field,
    copiedRowsByTable,
  }: {
    value: RowWriteValue | undefined
    field: Field
    copiedRowsByTable: CopiedRowsByTable
  }): RowWriteValue | undefined {
    const relatedTableId = field.relationship?.table?._id
    if (!relatedTableId) return value

    const rowIdMap = copiedRowsByTable.get(relatedTableId)
    if (!rowIdMap) return value

    if (RowValues.isList(value)) {
      const remapped: string[] = []
      for (const item of value) {
        const id = rowIdMap.get(ObjectIds.idOfOrNull(item) ?? '')
        if (id) remapped.push(id)
      }
      return remapped
    }

    if (value === null || value === '') return value

    return rowIdMap.get(String(value)) ?? null
  }

  private async cloneGroups(
    groups: GroupConfiguration[] | undefined,
    clonedFields: Field[],
    fieldIdMap: Record<string, string>,
    trail: CloneTrail,
  ): Promise<GroupConfiguration[]> {
    if (!groups || groups.length === 0) {
      return []
    }

    const clonedFieldMap = new Map(
      clonedFields.map((field) => [field._id, field]),
    )

    const clonedGroups: GroupConfiguration[] = []

    for (const group of groups) {
      const groupFields: Field[] = []

      for (const field of group.fields ?? []) {
        if (field.trashed) continue

        const existingId = fieldIdMap[field._id]
        if (existingId) {
          const mapped = clonedFieldMap.get(existingId)
          if (mapped) groupFields.push(mapped)
          continue
        }

        const createdFieldDoc = await this.fields.open({
          ...FieldPresets.copyOf(field),
          native: field.native,
        })
        const createdField = createdFieldDoc
        trail.fieldIds.push(createdField._id)

        fieldIdMap[field._id] = createdField._id
        clonedFieldMap.set(createdField._id, createdField)
        groupFields.push(createdField)
      }

      clonedGroups.push({
        slug: group.slug,
        name: group.name,
        fields: groupFields,
        _schema: TableSchemas.of(groupFields),
      })
    }

    return clonedGroups
  }
}
