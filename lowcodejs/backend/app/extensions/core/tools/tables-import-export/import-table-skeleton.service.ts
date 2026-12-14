import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TablePresets,
  FieldPresets,
  FIELD_GROUP_NATIVE_LIST,
  FIELD_NATIVE_LIST,
  UserRoles,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  LayoutFields,
  Table,
  TableModelPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { ExportedField } from '#extensions/core/tools/tables-import-export/export-table.types'
import type { PackagedStructure } from '#extensions/core/tools/tables-import-export/import-table.types'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import PermissionService from '#services/permission/permission.service'

/**
 * Phase A of each package table: natives, fields, groups and the table. It came
 * out of the import use-case (9.4) with what only it uses.
 */
@Service()
export default class ImportTableSkeletonService {
  constructor(
    private readonly fields: FieldRepository,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly users: UserRepository,
  ) {}

  /** `VIEW_TABLE` on the table, through the same decision as the route. */
  private async canViewTable(
    table: Table,
    actorUserId: string,
  ): Promise<boolean> {
    const user = await this.users.findActiveView(actorUserId)

    const access = await this.permission.checkTableAccess({
      table,
      userId: actorUserId,
      userRole: UserRoles.resolve(user),
      user,
      requiredPermission: TABLE_PERMISSION.VIEW_TABLE,
      httpMethod: 'GET',
    })
    return access.allowed
  }

  /**
   * Phase A of a table: creates the natives, the fields, the groups and the table.
   * A relationship that points to a table of the package itself is born `null` and is
   * resolved in phase B.
   */
  async createTableSkeleton(args: {
    structure: PackagedStructure
    newName: string
    newSlug: string
    actorUserId: string
    packageSlugs: Set<string>
  }): Promise<{
    tableId: string
    fieldSlugToId: Map<string, string>
    fieldsIds: string[]
    allFields: Field[]
    groups: GroupConfiguration[]
  }> {
    const { structure, newName, newSlug, actorUserId, packageSlugs } = args

    const nativeFields = await this.fields.openMany(FIELD_NATIVE_LIST)
    const allFields: Field[] = [...nativeFields]
    const fieldsIds: string[] = nativeFields.map((f) => f._id)
    const fieldSlugToId = new Map<string, string>()
    for (const nf of nativeFields) fieldSlugToId.set(nf.slug, nf._id)

    for (const exported of structure.fields) {
      const field = await this.createField(exported, packageSlugs, actorUserId)
      allFields.push(field)
      fieldsIds.push(field._id)
      fieldSlugToId.set(field.slug, field._id)
    }

    const groups: GroupConfiguration[] = []
    for (const group of structure.groups || []) {
      const groupFields: Field[] = []

      const fieldGroupFieldDoc = await this.fields.open({
        name: group.name,
        slug: group.slug,
        type: FIELD_TYPE.FIELD_GROUP,
        required: false,
        multiple: false,
        format: null,
        permissions: FieldPresets.permissions(true, true, true),
        showInFilter: false,
        widthInForm: null,
        widthInList: null,
        widthInDetail: null,
        defaultValue: null,
        relationship: null,
        dropdown: [],
        category: [],
        group: { slug: group.slug },
      })
      const fieldGroupField = fieldGroupFieldDoc
      allFields.push(fieldGroupField)
      fieldsIds.push(fieldGroupField._id)
      fieldSlugToId.set(fieldGroupField.slug, fieldGroupField._id)

      const groupNativeList = FIELD_GROUP_NATIVE_LIST.map((f) => ({
        ...f,
        group: { slug: group.slug },
      }))
      const groupNativeFields = await this.fields.openMany(groupNativeList)
      for (const gnf of groupNativeFields) groupFields.push(gnf)

      for (const exported of group.fields) {
        const sub = await this.createField(
          { ...exported, group: { slug: group.slug } },
          packageSlugs,
          actorUserId,
        )
        groupFields.push(sub)
      }

      const groupSchema = TableSchemas.of(groupFields)

      groups.push({
        slug: group.slug,
        name: group.name,
        fields: groupFields,
        _schema: groupSchema,
      })
    }

    // The package brings the slug of each layout role; the table stores the field
    // id. A role without a matching field (or missing in the package) stays `null`,
    // which is the model default.
    const layoutSlugs = structure.layoutFields || {}
    const layoutField = (role: keyof LayoutFields): string | null => {
      const slugValue = layoutSlugs[role]
      if (!slugValue) return null
      return fieldSlugToId.get(slugValue) || null
    }
    const layoutFields: LayoutFields = {
      title: layoutField('title'),
      description: layoutField('description'),
      cover: layoutField('cover'),
      category: layoutField('category'),
      startDate: layoutField('startDate'),
      endDate: layoutField('endDate'),
      color: layoutField('color'),
      participants: layoutField('participants'),
      reminder: layoutField('reminder'),
    }

    const resolveOrder = (slugs: string[]): string[] =>
      (slugs || [])
        .map((s) => fieldSlugToId.get(s))
        .filter((id): id is string => Boolean(id))

    const _schema = TableSchemas.of(allFields, groups)

    const createPayload: TableModelPayload = {
      _schema,
      name: newName,
      slug: newSlug,
      description: structure.description ?? null,
      type: 'TABLE',
      logo: null,
      fields: fieldsIds,
      style: structure.style,
      // A new table is born in the permission model, never with `permissions:
      // null`: without a binding every action is denied and only the
      // owner saw it.
      permissions: TablePresets.defaultPermissions(null),
      members: [{ user: actorUserId, profile: TABLE_PROFILE.OWNER }],
      owner: actorUserId,
      fieldOrderList: resolveOrder(structure.fieldOrderList),
      fieldOrderForm: resolveOrder(structure.fieldOrderForm),
      fieldOrderFilter: resolveOrder(structure.fieldOrderFilter),
      fieldOrderDetail: resolveOrder(structure.fieldOrderDetail),
      // The package's `methods` is a script executed by the runner on the server. An
      // arbitrary source JSON (upload, or a download from the remote catalog via
      // `repository-install`) does not install code: the table is born without a method and
      // whoever wants one writes it through the UI, under the capability the route requires.
      methods: {
        onLoad: { code: null },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
      groups,
      layoutFields,
      // An old package does not have the key: `undefined` falls back to the schema's `null`
      // default, which is the behaviour from before.
      rowSlugFieldId:
        (structure.rowSlugFieldSlug &&
          fieldSlugToId.get(structure.rowSlugFieldSlug)) ||
        null,
    }

    const created = await this.tables.open(createPayload)

    return {
      tableId: created._id,
      fieldSlugToId,
      fieldsIds,
      allFields,
      groups,
    }
  }

  /**
   * Creates a field. When `relationship` points to a table INSIDE the
   * package being imported, the relationship is left as null (resolved in
   * phase B). For tables OUTSIDE the package, it tries to resolve against the DB -- and only
   * binds if whoever imports can see the table: the field starts populating its
   * rows, and the package chose any table of the environment by slug.
   */
  private async createField(
    exported: ExportedField,
    packageSlugs: Set<string>,
    actorUserId: string,
  ): Promise<Field> {
    let relationship: Field['relationship'] = null

    if (
      exported.type === FIELD_TYPE.RELATIONSHIP &&
      exported.relationship &&
      !packageSlugs.has(exported.relationship.tableSlug)
    ) {
      const relatedTable = await this.tables.activeDetailBySlug(
        exported.relationship.tableSlug,
      )
      const relatedFieldSlug = exported.relationship.fieldSlug
      if (
        relatedTable &&
        (await this.canViewTable(relatedTable, actorUserId))
      ) {
        const relatedField = relatedTable.fields.find(
          (f) => f.slug === relatedFieldSlug,
        )
        if (relatedField) {
          relationship = {
            table: { _id: relatedTable._id, slug: relatedTable.slug },
            field: { _id: relatedField._id, slug: relatedField.slug },
            order: exported.relationship.order,
          }
        }
      }
    }

    const created = await this.fields.open({
      name: exported.name,
      slug: exported.slug,
      type: exported.type,
      required: exported.required,
      multiple: exported.multiple,
      format: exported.format,
      validations: exported.validations ?? [],
      permissions:
        exported.permissions ?? FieldPresets.permissions(true, true, true),
      showInFilter: exported.showInFilter,
      showInParentList: exported.showInParentList,
      visibleInParentList: exported.visibleInParentList,
      widthInForm: exported.widthInForm,
      widthInList: exported.widthInList,
      widthInDetail: exported.widthInDetail,
      defaultValue: exported.defaultValue,
      locked: exported.locked,
      relationship,
      dropdown: exported.dropdown,
      category: exported.category,
      group: exported.group,
    })

    return created
  }
}
