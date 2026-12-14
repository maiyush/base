import { FieldRules } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  RowValues,
  TableFields,
  ACCESS_DENIAL,
  UserRoles,
  TableOwnership,
} from '@lowcodejs/shared'
import type {
  AccessDenial,
  Field,
  Table,
  QueryFilter,
  RowFieldGroupItem,
  ValueOf,
  RowFieldItem,
  RowFormattableValue,
  RowWriteValue,
  Merge,
  RowWriteDocument,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import ExportMenuService from '#extensions/core/tools/tables-import-export/export-menu.service'
import type {
  ExportedField,
  ExportedGroup,
  ExportedMenu,
  ExportedRow,
  ExportedStructure,
  ExportedTable,
  ExportResult,
  ExportTableResponse,
  ExportFileRef,
  ExportTableUseCasePayload,
} from '#extensions/core/tools/tables-import-export/export-table.types'
import { accessDenialException } from '#extensions/core/tools/tables-import-export/tables/_shared.table-refusal'
import { RowRepository } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/**
 * What happens to the value of each field type in the export.
 *
 *  - `skip`  does not travel: depends on a binary in the source storage or on an
 *            instance-specific aggregate (FILE, EVALUATION, REACTION).
 *  - `ids`   travels as an id (or list of ids), resolved on import: the same
 *            installation resolves it, another one stays empty without an error.
 *  - `value` travels as it is.
 *
 * TOTAL map over `FIELD_TYPE` -- they were two loose skip-lists (`Set<string>`)
 * consulted in sequence, and a new type silently went in as `value`.
 */
const EXPORT_VALUE_KIND = {
  [FIELD_TYPE.FILE]: 'skip',
  [FIELD_TYPE.EVALUATION]: 'skip',
  [FIELD_TYPE.REACTION]: 'skip',

  [FIELD_TYPE.RELATIONSHIP]: 'ids',
  [FIELD_TYPE.USER]: 'ids',
  [FIELD_TYPE.USER_GROUP]: 'ids',

  [FIELD_TYPE.TEXT_SHORT]: 'value',
  [FIELD_TYPE.TEXT_LONG]: 'value',
  [FIELD_TYPE.DROPDOWN]: 'value',
  [FIELD_TYPE.CATEGORY]: 'value',
  [FIELD_TYPE.DATE]: 'value',
  [FIELD_TYPE.HTML_CONTENT]: 'value',
  // Handled apart (group sub-rows), before falling back to the raw value.
  [FIELD_TYPE.FIELD_GROUP]: 'value',

  // NATIVE: both loops filter `native` before consulting the table.
  // `CREATOR` keeps `ids` because that is what its row always declared.
  [FIELD_TYPE.CREATOR]: 'ids',
  [FIELD_TYPE.IDENTIFIER]: 'value',
  [FIELD_TYPE.CREATED_AT]: 'value',
  [FIELD_TYPE.UPDATED_AT]: 'value',
  [FIELD_TYPE.UPDATER]: 'value',
  [FIELD_TYPE.TRASHED_AT]: 'value',
  [FIELD_TYPE.STATUS]: 'value',
} as const satisfies Record<
  ValueOf<typeof FIELD_TYPE>,
  'skip' | 'ids' | 'value'
>

@Service()
export default class TablesImportExportTableExportUseCase {
  constructor(
    private readonly rows: RowRepository,
    private readonly exportMenu: ExportMenuService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly rowGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * `fileRefs`: when it comes, each attachment (FILE field) of the exported rows is
   * appended to it. The package stays without the field value; whoever asked builds
   * the zip from the list.
   */
  async execute(
    payload: ExportTableUseCasePayload,
    fileRefs?: ExportFileRef[],
  ): Promise<ExportTableResponse> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const slugs = this.normalizeSlugs(payload)
      if (slugs.length === 0) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.export_table_required'),
            'TABLE_SLUG_REQUIRED',
            { slugs: t('ext_core.field_error_export_table_required') },
          ),
        )
      }

      const includeStructure =
        payload.exportType === 'structure' || payload.exportType === 'full'
      const includeData =
        payload.exportType === 'data' || payload.exportType === 'full'

      // The tool's capability is not table access: without this guard, whoever
      // only had USE_TABLE_IMPORT_EXPORT exported structure and data of every
      // table of the environment, including those they do not even see.
      const actor = await this.users.findActiveView(payload.actor.id)
      const actions: Array<ValueOf<typeof TABLE_PERMISSION>> = [
        TABLE_PERMISSION.VIEW_TABLE,
      ]
      if (includeData) actions.push(TABLE_PERMISSION.VIEW_ROW)

      const tables: Table[] = []
      const notFound: string[] = []
      let denied: AccessDenial | null = null
      for (const slug of slugs) {
        const table = await this.tables.activeDetailBySlug(slug)
        if (!table) {
          notFound.push(slug)
          continue
        }
        const denial = await this.denialOf(table, actions, payload, actor)
        // A table the actor cannot see answers exactly like a missing slug
        // (`backend.md` §4.6). On a plane export the actor did not pick the slugs,
        // so naming the hidden one would give it away: the package is refused with
        // the 403 of a denial instead.
        if (denial === ACCESS_DENIAL.TABLE_HIDDEN) {
          if (payload.planeExport) {
            denied ??= ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS
            continue
          }
          notFound.push(slug)
          continue
        }
        if (denial) denied ??= denial
        tables.push(table)
      }

      if (notFound.length > 0) {
        return left(
          HTTPException.NotFound(
            t('ext_core.export_tables_not_found'),
            'TABLE_NOT_FOUND',
            { slugs: notFound.join(', ') },
          ),
        )
      }
      // Before the empty-list check: a plane export whose every table is hidden
      // is a denial, not a missing table.
      if (denied) return left(accessDenialException(t, denied))
      // `slugs` is not empty: with none missing nor denied, there is a table.
      const [first] = tables
      if (!first) {
        return left(
          HTTPException.NotFound(
            t('ext_core.export_tables_not_found'),
            'TABLE_NOT_FOUND',
            { slugs: notFound.join(', ') },
          ),
        )
      }

      // After the access check: the relationships of a table are its
      // structure, which only the actor who reaches it may learn.
      const selectedSlugs = new Set(tables.map((t) => t.slug))
      const missing = this.collectMissingRelationships(tables, selectedSlugs)

      if (missing.length > 0 && !payload.acknowledgeMissingRelationships) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.missing_related_tables'),
            'MISSING_RELATED_TABLES',
            { missingTables: missing.join(',') },
          ),
        )
      }

      const exportedTables: ExportedTable[] = []
      for (const table of tables) {
        const isOwner = TableOwnership.ownerId(table) === payload.actor.id
        // Identity always present, essential for the "data only" import to
        // match the existing table at the target.
        const exp: ExportedTable = {
          tableSlug: table.slug,
          tableName: table.name,
        }

        // The export read `findAllRaw`: ALL the rows, without a guard and without the hidden-field
        // projection. It was the shortest path to take out of the installation what
        // the UI hides. The two guards of the regular read hold here.
        const hidden = await this.fieldVisibility.hiddenSlugs({
          fields: table.fields,
          context: 'detail',
          userId: payload.actor.id,
          isOwner,
        })

        if (includeStructure) {
          exp.structure = this.exportStructure(table, hidden)
        }
        if (includeData) {
          const readable = await this.rowGuard.composeBulkReadQuery({
            table,
            actorUserId: payload.actor.id,
          })
          exp.data = await this.exportData(table, hidden, readable, fileRefs)
        }
        exportedTables.push(exp)
      }

      let exportedMenus: ExportedMenu[] = []
      if (includeStructure) {
        exportedMenus = await this.exportMenu.forTables(tables)
      }

      const result: ExportResult = {
        header: {
          version: '2.0',
          platform: 'lowcodejs',
          tableName: first.name,
          tableSlug: first.slug,
          exportedBy: payload.actor.email,
          exportedAt: new Date().toISOString(),
          exportType: payload.exportType,
          tablesCount: tables.length,
          menusCount: exportedMenus.length,
        },
        tables: exportedTables,
        menus: exportedMenus,
      }

      return right(result)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[tools > export-table][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.export_table_error'),
          'EXPORT_TABLE_ERROR',
        ),
      )
    }
  }

  /** The first action of `actions` the actor is denied on the table, or `null`. */
  private async denialOf(
    table: Table,
    actions: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
    payload: ExportTableUseCasePayload,
    actor: Awaited<ReturnType<UserRepository['findActiveView']>>,
  ): Promise<AccessDenial | null> {
    for (const requiredPermission of actions) {
      const access = await this.permission.authorize({
        table,
        userId: payload.actor.id,
        userRole: UserRoles.resolve(actor),
        user: actor,
        requiredPermission,
        httpMethod: 'POST',
      })
      if (!access.allowed) return access.denial
    }
    return null
  }

  private normalizeSlugs(payload: ExportTableUseCasePayload): string[] {
    if (payload.slugs && payload.slugs.length > 0) {
      return Array.from(new Set(payload.slugs))
    }
    if (payload.slug) return [payload.slug]
    return []
  }

  private collectMissingRelationships(
    tables: Table[],
    selectedSlugs: Set<string>,
  ): string[] {
    const missing = new Set<string>()
    for (const t of tables) {
      for (const f of TableFields.all(t)) {
        if (
          f.type === FIELD_TYPE.RELATIONSHIP &&
          f.relationship?.table?.slug &&
          !selectedSlugs.has(f.relationship.table.slug)
        ) {
          missing.add(f.relationship.table.slug)
        }
      }
    }
    return Array.from(missing)
  }

  private exportStructure(
    table: Table,
    hidden: Set<string>,
  ): ExportedStructure {
    const nonNativeFields = table.fields.filter(
      (f) => !f.native && !hidden.has(f.slug),
    )

    // The map feeds `fieldOrder*` and `layoutFields`; leaving the hidden field
    // out of it also removes the slug from those lists, without an extra filter.
    const fieldSlugMap = new Map<string, string>()
    for (const field of table.fields) {
      if (hidden.has(field.slug)) continue
      fieldSlugMap.set(field._id, field.slug)
    }

    const exportedFields = nonNativeFields
      .filter((f) => !f.group)
      .map((f) => this.exportField(f))

    const exportedGroups: ExportedGroup[] = (table.groups || [])
      .filter((group) => !hidden.has(group.slug))
      .map((group) => ({
        slug: group.slug,
        name: group.name,
        fields: (group.fields || [])
          .filter((f) => !f.native && !hidden.has(f.slug))
          .map((f) => this.exportField(f)),
      }))

    const mapOrder = (ids: string[] | undefined): string[] =>
      (ids || [])
        .map((id) => fieldSlugMap.get(id))
        .filter((slug): slug is string => Boolean(slug))

    return {
      name: table.name,
      slug: table.slug,
      description: table.description,
      style: table.style,
      fields: exportedFields,
      groups: exportedGroups,
      fieldOrderList: mapOrder(table.fieldOrderList),
      fieldOrderForm: mapOrder(table.fieldOrderForm),
      fieldOrderFilter: mapOrder(table.fieldOrderFilter),
      fieldOrderDetail: mapOrder(table.fieldOrderDetail),
      layoutFields:
        (table.layoutFields &&
          this.exportLayoutFields(table.layoutFields, fieldSlugMap)) ||
        {},
      // Exported as a **slug**, like `layoutFields`: a field id does not
      // cross installations. Without this the package lost the slug field, and since
      // the title field also feeds `sharedRowSlug`, the imported table
      // started generating a link from the title -- different from the
      // source, without warning.
      rowSlugFieldSlug:
        (table.rowSlugFieldId && fieldSlugMap.get(table.rowSlugFieldId)) ||
        null,
      // The methods code does not travel. The import already discards it, so carrying the
      // installation's server-side script inside a downloadable JSON would only serve
      // to exfiltrate it. The key stays, empty, so the package stays readable
      // by an old importer.
      methods: {
        onLoad: { code: null },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
    }
  }

  private exportLayoutFields(
    layoutFields: Record<string, string | null>,
    fieldSlugMap: Map<string, string>,
  ): Record<string, string | null> {
    const result: Record<string, string | null> = {}
    for (const [key, value] of Object.entries(layoutFields)) {
      if (value && fieldSlugMap.has(value)) {
        result[key] = fieldSlugMap.get(value) || null
      } else {
        result[key] = value
      }
    }
    return result
  }

  private exportField(field: Field): ExportedField {
    let group: { slug: string } | null = null
    if (field.group) group = { slug: field.group.slug }
    let relationship: ExportedField['relationship'] = null
    if (field.relationship) {
      relationship = {
        tableSlug: field.relationship.table.slug,
        fieldSlug: field.relationship.field.slug,
        order: field.relationship.order,
        relationshipId: field.relationship.relationshipId ?? null,
        side: field.relationship.side ?? null,
        onDelete: field.relationship.onDelete,
        visible: field.relationship.visible,
      }
    }
    return {
      name: field.name,
      slug: field.slug,
      type: field.type,
      required: field.required,
      multiple: field.multiple,
      format: field.format,
      validations: field.validations ?? [],
      showInFilter: field.showInFilter,
      showInParentList: field.showInParentList,
      visibleInParentList: field.visibleInParentList,
      permissions: field.permissions,
      widthInForm: field.widthInForm,
      widthInList: field.widthInList,
      widthInDetail: field.widthInDetail ?? null,
      defaultValue: field.defaultValue,
      locked: field.locked,
      relationship,
      dropdown: field.dropdown || [],
      category: field.category || [],
      group,
    }
  }

  private async exportData(
    table: Table,
    hidden: Set<string>,
    readable: QueryFilter | undefined,
    fileRefs?: ExportFileRef[],
  ): Promise<{ totalRows: number; rows: ExportedRow[] }> {
    // The link lives in the links (N:N) or in the other table's FK (the "1" side of
    // 1:N): the raw row keeps `[]` on those sides, and the mirror came out empty.
    // Hydrated, each side carries the ids the source shows.
    const raw = await this.rows.findAllRaw(table, {
      filter: readable,
      linkFields: table.fields.filter((f) => !hidden.has(f.slug)),
    })
    const rows: Array<Merge<RowWriteDocument, { _id: string }>> = raw.map(
      (row) => ({
        ...row,
        _id: ObjectIds.idOfOrNull(row['_id']) ?? '',
      }),
    )

    const nonNativeFields = table.fields.filter(
      (f) => !f.native && !hidden.has(f.slug),
    )

    const exportedRows: ExportedRow[] = rows.map((row) => {
      const originalId = ObjectIds.idOfOrNull(row['_id']) || ''
      const exportedRow: ExportedRow = { _originalId: originalId }

      // Native CREATOR field (slug `creator`): travels as a user ID.
      const creatorId = ObjectIds.idOfOrNull(row['creator'])
      if (creatorId) exportedRow._originalCreator = creatorId

      for (const field of nonNativeFields) {
        const value = row[field.slug]
        if (value === undefined || value === null) continue

        if (field.type === FIELD_TYPE.FIELD_GROUP) {
          const group = (table.groups || []).find(
            (g) => g.slug === field.group?.slug,
          )
          if (group && RowValues.isList(value)) {
            const subRows = value
              .filter((groupRow) => RowValues.isGroupItem(groupRow))
              .map((groupRow, groupIndex) => {
                const exportedGroupRow: RowFieldGroupItem = {}
                const groupOriginalId = ObjectIds.idOfOrNull(groupRow['_id'])
                if (groupOriginalId) {
                  exportedGroupRow._originalId = groupOriginalId
                }
                const groupCreatorId = ObjectIds.idOfOrNull(groupRow['creator'])
                if (groupCreatorId) {
                  exportedGroupRow._originalCreator = groupCreatorId
                }
                for (const gf of group.fields || []) {
                  if (gf.native || hidden.has(gf.slug)) continue
                  this.collectFiles(fileRefs, gf, groupRow[gf.slug], {
                    tableSlug: table.slug,
                    rowId: originalId,
                    groupItem: groupOriginalId || String(groupIndex),
                  })
                  const gv = this.exportValue(gf, groupRow[gf.slug])
                  if (gv !== undefined) exportedGroupRow[gf.slug] = gv
                }
                return exportedGroupRow
              })
            exportedRow[field.slug] = subRows
          }
          continue
        }

        this.collectFiles(fileRefs, field, value, {
          tableSlug: table.slug,
          rowId: originalId,
        })
        const exported = this.exportValue(field, value)
        if (exported !== undefined) exportedRow[field.slug] = exported
      }

      return exportedRow
    })

    return {
      totalRows: exportedRows.length,
      rows: exportedRows,
    }
  }

  /** The attachments of a FILE field, in the list of whoever asked for the zip; another type or no list, nothing. */
  private collectFiles(
    fileRefs: ExportFileRef[] | undefined,
    field: Field,
    value:
      RowWriteValue | RowFormattableValue | RowFieldItem | null | undefined,
    where: Pick<ExportFileRef, 'tableSlug' | 'rowId' | 'groupItem'>,
  ): void {
    if (!fileRefs || field.type !== FIELD_TYPE.FILE) return
    for (const item of RowValues.listOrEmpty(value)) {
      const storageId = ObjectIds.idOfOrNull(item)
      if (storageId)
        fileRefs.push({ ...where, fieldSlug: field.slug, storageId })
    }
  }

  /**
   * The field value as it travels in the package (see `EXPORT_VALUE_KIND`), or
   * `undefined` when it does not travel: empty or `skip` type. It holds for the row and
   * for the group sub-row.
   *
   * A password never travels, not even for the owner: the package is the route's response (and the
   * zip), and no response carries a hash (`secret-leak` hook, `docs/RULES.md`
   * "Segredo na resposta"). The owner carried the hash "for the backup", and the hook brought the route down.
   */
  private exportValue<
    TValue extends RowWriteValue | RowFormattableValue | RowFieldItem,
  >(
    field: Field,
    value: TValue | null | undefined,
  ): TValue | string | string[] | null | undefined {
    if (value === undefined || value === null) return undefined
    const kind = EXPORT_VALUE_KIND[field.type]
    if (kind === 'skip') return undefined
    if (FieldRules.isPasswordField(field)) return undefined
    if (kind === 'ids') return this.serializeRelationshipValue(value)
    return value
  }

  private serializeRelationshipValue(
    value: RowWriteValue | RowFormattableValue | RowFieldItem,
  ): string | string[] | null {
    const list = RowValues.listOrNull(value)
    if (list) {
      return list
        .map((v) => ObjectIds.idOfOrNull(v))
        .filter((v): v is string => Boolean(v))
    }
    // `|| null`: an empty id does not travel (the package always stored `null` there).
    return ObjectIds.idOfOrNull(value) || null
  }
}
