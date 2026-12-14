import { GoogleDriveMappingDefaults, OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { SearchPattern } from '@lowcodejs/shared'
import { TABLE_STYLE, TABLE_TYPE, USER_STATUS } from '@lowcodejs/shared'
import type {
  Field,
  Group,
  GroupConfiguration,
  Storage,
  Table as TableRecord,
  TableMethod,
  TableSchema,
  User,
  TableModelPayload,
  ValueOf,
} from '@lowcodejs/shared'
import type { Document } from 'mongodb'

import { BASE_LOCALE } from '#core/i18n'
import { PgIdentifier } from '#core/pg-identifier'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import { Table } from '#domain/table/table.entity'
import type { TableGroup, TableProps } from '#domain/table/table.entity'
import type {
  TableFieldAttachment,
  TableFieldLayout,
  TableFieldOrderKey,
} from '#domain/table/table.entity'
import { ObjectIds } from '#repositories/shared/object-id'

import type { TableListCriteria, TablePageCriteria } from './table.repository'
import { TableRepository } from './table.repository'
import { MemoryOrder } from '../shared/memory-order'

const FIELD_ORDER_KEYS: ReadonlyArray<TableFieldOrderKey> = [
  'fieldOrderList',
  'fieldOrderForm',
  'fieldOrderFilter',
  'fieldOrderDetail',
]

/** A stored table: the registry, the `_schema` and the ids of its fields. */
type MemoryRow = {
  props: TableProps
  schema: TableSchema
  fields: string[]
}

/**
 * `TableRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference. The references a read loads (fields,
 * owner, logo) come from what the spec gave: `seed` takes a whole table as a
 * read shows it, `addField` and `addUser` a referenced document. An owner the
 * spec never gave loads with only its id.
 */
export class TableMemoryRepository extends TableRepository {
  private readonly rows = new Map<string, MemoryRow>()
  private readonly fieldDocs = new Map<string, Field>()
  private readonly users = new Map<string, User>()
  private readonly logos = new Map<string, Storage>()
  private sequence = 0
  private clock = 0

  /** A table as a read shows it, with its fields, owner and logo. */
  seed(table: TableRecord): void {
    for (const field of table.fields ?? []) this.addField(field)
    for (const group of table.groups ?? [])
      for (const field of group.fields ?? []) this.addField(field)
    if (table.owner) this.addUser(table.owner)
    if (table.logo) this.logos.set(table.logo._id, structuredClone(table.logo))

    this.rows.set(table._id, {
      props: {
        id: table._id,
        name: table.name,
        slug: table.slug,
        description: table.description ?? null,
        logo: table.logo?._id ?? null,
        type: table.type ?? TABLE_TYPE.TABLE,
        style: table.style ?? TABLE_STYLE.LIST,
        owner: table.owner?._id ?? '',
        permissions: table.permissions ?? null,
        members: (table.members ?? []).map((member) => ({ ...member })),
        methods: structuredClone(table.methods),
        fieldOrderList: [...(table.fieldOrderList ?? [])],
        fieldOrderForm: [...(table.fieldOrderForm ?? [])],
        fieldOrderFilter: [...(table.fieldOrderFilter ?? [])],
        fieldOrderDetail: [...(table.fieldOrderDetail ?? [])],
        order: table.order ?? null,
        layoutFields: structuredClone(table.layoutFields),
        googleDriveFields: GoogleDriveMappingDefaults.of(
          table.googleDriveFields,
        ),
        rowSlugFieldId: table.rowSlugFieldId ?? null,
        groups: (table.groups ?? []).map((group) => this.toGroup(group)),
        trashed: table.trashed ?? false,
        trashedAt: table.trashedAt ?? null,
        createdAt: table.createdAt ?? this.tick(),
        updatedAt: table.updatedAt ?? null,
      },
      schema: structuredClone(table._schema ?? {}),
      fields: (table.fields ?? []).map((field) => field._id),
    })
  }

  addField(field: Field): void {
    this.fieldDocs.set(field._id, structuredClone(field))
  }

  addUser(user: User): void {
    this.users.set(user._id, structuredClone(user))
  }

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  // ── Registry (entity) ─────────────────────────────────────

  async findBySlug(slug: string): Promise<Table | null> {
    return this.entity(this.where((row) => row.slug === slug)[0])
  }

  async findActiveBySlug(slug: string): Promise<Table | null> {
    return this.entity(
      this.where((row) => row.slug === slug && !row.trashed)[0],
    )
  }

  async findTrashedBySlug(slug: string): Promise<Table | null> {
    return this.entity(this.where((row) => row.slug === slug && row.trashed)[0])
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<Table[]> {
    return this.where((row) => ids.includes(row.id) && !row.trashed).map(
      (row) => Table.restore(structuredClone(row)),
    )
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<Table[]> {
    return this.where((row) => ids.includes(row.id) && row.trashed).map((row) =>
      Table.restore(structuredClone(row)),
    )
  }

  async slugInUse(slug: string): Promise<boolean> {
    return this.where((row) => row.slug === slug).length > 0
  }

  async activeSlugTaken(slug: string): Promise<boolean> {
    return this.where((row) => row.slug === slug && !row.trashed).length > 0
  }

  async slugsStartingWith(prefix: string): Promise<string[]> {
    return this.where((row) => row.slug.startsWith(prefix)).map(
      (row) => row.slug,
    )
  }

  async physicalNameTaken(slug: string, exceptId?: string): Promise<boolean> {
    const physical = PgIdentifier.fit(slug)
    if (physical === slug) return false
    return (
      this.where(
        (row) =>
          row.id !== exceptId &&
          row.slug !== slug &&
          Buffer.byteLength(row.slug) > PgIdentifier.MAX &&
          PgIdentifier.fit(row.slug) === physical,
      ).length > 0
    )
  }

  async open(opening: TableModelPayload): Promise<TableRecord> {
    if (await this.physicalNameTaken(opening.slug))
      throw new WriteRefusalError({ kind: WRITE_REFUSAL.UNIQUE_VIOLATION })

    const born = Table.create({
      id: this.nextId(),
      name: opening.name,
      slug: opening.slug,
      owner: opening.owner,
      type: opening.type,
      style: opening.style,
      description: opening.description,
      logo: opening.logo,
      permissions: opening.permissions,
    }).snapshot()

    const props: TableProps = {
      ...born,
      members: (opening.members ?? []).map((member) => ({ ...member })),
      methods: opening.methods ?? born.methods,
      fieldOrderList: [...(opening.fieldOrderList ?? [])],
      fieldOrderForm: [...(opening.fieldOrderForm ?? [])],
      fieldOrderFilter: [...(opening.fieldOrderFilter ?? [])],
      fieldOrderDetail: [...(opening.fieldOrderDetail ?? [])],
      order: opening.order ?? null,
      layoutFields: opening.layoutFields ?? born.layoutFields,
      googleDriveFields: opening.googleDriveFields ?? born.googleDriveFields,
      rowSlugFieldId: opening.rowSlugFieldId ?? null,
      groups: (opening.groups ?? []).map((group) => this.toGroup(group)),
      createdAt: this.tick(),
    }
    this.rows.set(props.id, {
      props: structuredClone(props),
      schema: structuredClone(opening._schema ?? {}),
      fields: [...(opening.fields ?? [])],
    })
    return this.view(props.id)
  }

  async save(table: Table): Promise<TableRecord | null> {
    const row = this.rows.get(table.id)
    if (!row) return null
    const state = structuredClone(table.snapshot())
    row.props = {
      ...state,
      groups: row.props.groups,
      createdAt: row.props.createdAt,
      updatedAt: this.tick(),
    }
    if (table.groupsChanged) row.props.groups = state.groups
    return this.view(table.id)
  }

  async trash(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    const rows = this.where((row) => ids.includes(row.id) && !row.trashed)
    for (const props of rows) {
      this.patch(props.id, { trashed: true, trashedAt: at })
    }
    return rows.length
  }

  async restore(ids: ReadonlyArray<string>): Promise<number> {
    const rows = this.where((row) => ids.includes(row.id) && row.trashed)
    for (const props of rows) {
      this.patch(props.id, { trashed: false, trashedAt: null })
    }
    return rows.length
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  // ── Fields, schema and groups ─────────────────────────────

  async attachField(
    tableId: string,
    attachment: TableFieldAttachment,
  ): Promise<TableRecord | null> {
    const row = this.rows.get(tableId)
    if (!row) return null

    row.schema = { ...row.schema, ...structuredClone(attachment.schema) }
    if (attachment.groups)
      row.props.groups = attachment.groups.map((group) => this.toGroup(group))
    if (!row.fields.includes(attachment.fieldId))
      row.fields.push(attachment.fieldId)
    for (const key of FIELD_ORDER_KEYS) {
      const order = row.props[key]
      if (!attachment.positions) {
        if (!order.includes(attachment.fieldId)) order.push(attachment.fieldId)
        continue
      }
      order.splice(attachment.positions[key], 0, attachment.fieldId)
    }
    row.props = { ...row.props, updatedAt: this.tick() }
    return this.view(tableId)
  }

  async detachField(
    tableId: string,
    field: { readonly id: string; readonly slug: string },
  ): Promise<TableRecord | null> {
    const row = this.rows.get(tableId)
    if (!row) return null

    row.fields = row.fields.filter((id) => id !== field.id)
    for (const key of FIELD_ORDER_KEYS)
      row.props[key] = row.props[key].filter((id) => id !== field.id)
    const { [field.slug]: _dropped, ...schema } = row.schema
    row.schema = schema
    row.props = { ...row.props, updatedAt: this.tick() }
    return this.view(tableId)
  }

  async writeFieldLayout(
    tableId: string,
    layout: TableFieldLayout,
  ): Promise<TableRecord | null> {
    const row = this.rows.get(tableId)
    if (!row) return null

    if (layout.schema !== undefined) row.schema = structuredClone(layout.schema)
    if (layout.fields !== undefined) row.fields = [...layout.fields]
    if (layout.groups !== undefined)
      row.props.groups = layout.groups.map((group) => this.toGroup(group))
    for (const key of FIELD_ORDER_KEYS) {
      const order = layout[key]
      if (order !== undefined) row.props[key] = [...order]
    }
    if (layout.owner !== undefined) row.props.owner = layout.owner
    row.props = { ...row.props, updatedAt: this.tick() }
    return this.view(tableId)
  }

  async writeMethodCode(
    tableId: string,
    method: keyof TableMethod,
    code: string | null,
  ): Promise<TableRecord | null> {
    const row = this.rows.get(tableId)
    if (!row) return null
    row.props.methods = { ...row.props.methods, [method]: { code } }
    row.props = { ...row.props, updatedAt: this.tick() }
    return this.view(tableId)
  }

  // ── Reads ─────────────────────────────────────────────────

  async detail(id: string): Promise<TableRecord | null> {
    return this.viewOf(this.where((row) => row.id === id)[0])
  }

  async activeDetail(id: string): Promise<TableRecord | null> {
    return this.viewOf(this.where((row) => row.id === id && !row.trashed)[0])
  }

  async detailBySlug(slug: string): Promise<TableRecord | null> {
    return this.viewOf(this.where((row) => row.slug === slug)[0])
  }

  async activeDetailBySlug(slug: string): Promise<TableRecord | null> {
    return this.viewOf(
      this.where((row) => row.slug === slug && !row.trashed)[0],
    )
  }

  async trashedDetailBySlug(slug: string): Promise<TableRecord | null> {
    return this.viewOf(this.where((row) => row.slug === slug && row.trashed)[0])
  }

  async slugOf(id: string): Promise<string | null> {
    return this.rows.get(id)?.props.slug ?? null
  }

  async listActive(): Promise<TableRecord[]> {
    return this.views(this.where((row) => !row.trashed))
  }

  async listActiveNewestFirst(): Promise<TableRecord[]> {
    return this.views(
      this.sorted(
        this.where((row) => !row.trashed),
        { createdAt: 'desc' },
      ),
    )
  }

  async listOfType(
    type: ValueOf<typeof TABLE_TYPE>,
    trashed: boolean,
  ): Promise<TableRecord[]> {
    return this.views(
      this.where((row) => row.trashed === trashed && row.type === type),
    )
  }

  async listTrashedNewestFirst(
    type: ValueOf<typeof TABLE_TYPE>,
  ): Promise<TableRecord[]> {
    return this.views(
      this.sorted(
        this.where((row) => row.trashed && row.type === type),
        { createdAt: 'desc' },
      ),
    )
  }

  async listActiveHoldingFields(
    fieldIds: ReadonlyArray<string>,
  ): Promise<TableRecord[]> {
    return this.views(
      this.where(
        (row) =>
          !row.trashed &&
          (this.rows.get(row.id)?.fields ?? []).some((id) =>
            fieldIds.includes(id),
          ),
      ),
    )
  }

  async findManyByRefs(refs: ReadonlyArray<string>): Promise<TableRecord[]> {
    const unique = new Set(refs.map(String).filter(Boolean))
    if (unique.size === 0) return []
    return this.views(
      this.where((row) => unique.has(row.slug) || unique.has(row.id)),
    )
  }

  async existingIds(ids: ReadonlyArray<string>): Promise<Set<string>> {
    return new Set(
      ids.filter((id) => OBJECT_ID_REGEX.test(id) && this.rows.has(id)),
    )
  }

  async namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>> {
    const names = new Map<string, string>()
    for (const row of this.where((item) => ids.includes(item.id)))
      names.set(row.id, row.name)
    return names
  }

  async ownsActiveTables(userId: string): Promise<boolean> {
    return this.where((row) => row.owner === userId && !row.trashed).length > 0
  }

  async pageMatching(page: TablePageCriteria): Promise<TableRecord[]> {
    const rows = this.sorted(this.matching(page.criteria), page.sort)
    return this.views(rows.slice(page.skip, page.skip + page.limit))
  }

  async countMatching(criteria: TableListCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async loadInto(holder: Document, key: string): Promise<void> {
    const value: unknown = holder[key]
    if (!Array.isArray(value)) return
    const loaded: unknown[] = []
    for (const item of value) {
      const id = ObjectIds.idOfOrNull(item)
      let table: TableRecord | null = null
      if (id) table = await this.detail(id)
      loaded.push(table ?? item)
    }
    holder[key] = loaded
  }

  // ── Rows and views ────────────────────────────────────────

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private patch(id: string, changes: Partial<TableProps>): void {
    const row = this.rows.get(id)
    if (!row) return
    row.props = { ...row.props, ...changes, updatedAt: this.tick() }
  }

  private where(predicate: (row: TableProps) => boolean): TableProps[] {
    return [...this.rows.values()].map((row) => row.props).filter(predicate)
  }

  private matching(criteria: TableListCriteria): TableProps[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')
    return this.where((row) => {
      if (row.trashed !== criteria.trashed) return false
      if (criteria.type && row.type !== criteria.type) return false
      if (
        criteria.ids &&
        criteria.ids.length > 0 &&
        !criteria.ids.includes(row.id)
      )
        return false
      if (
        criteria.owners &&
        criteria.owners.length > 0 &&
        !criteria.owners.includes(row.owner)
      )
        return false
      if (pattern && !pattern.test(row.name)) return false
      return true
    })
  }

  private sorted(
    rows: TableProps[],
    sort: Readonly<Record<string, 'asc' | 'desc'>>,
  ): TableProps[] {
    return [...rows].sort((a, b) =>
      MemoryOrder.compare(a, b, sort, (row, path) => this.valueAt(row, path)),
    )
  }

  private valueAt(row: TableProps, path: string): string | number {
    const VALUES: Record<string, string | number> = {
      name: row.name,
      slug: row.slug,
      createdAt: row.createdAt?.getTime() ?? 0,
      'owner.name': this.users.get(row.owner)?.name ?? '',
    }
    return VALUES[path] ?? ''
  }

  private entity(props: TableProps | undefined): Table | null {
    if (!props) return null
    return Table.restore(structuredClone(props))
  }

  private async viewOf(
    props: TableProps | undefined,
  ): Promise<TableRecord | null> {
    if (!props) return null
    return this.view(props.id)
  }

  private views(rows: TableProps[]): TableRecord[] {
    const views: TableRecord[] = []
    for (const props of rows) {
      const row = this.rows.get(props.id)
      if (row) views.push(this.build(row))
    }
    return views
  }

  private view(id: string): TableRecord {
    const row = this.rows.get(id)
    if (!row) throw new Error('Table: write without read')
    return this.build(row)
  }

  private build(row: MemoryRow): TableRecord {
    const props = structuredClone(row.props)
    let logo: Storage | null = null
    if (props.logo) logo = structuredClone(this.logos.get(props.logo) ?? null)
    return {
      _id: props.id,
      _schema: structuredClone(row.schema),
      name: props.name,
      description: props.description,
      logo,
      slug: props.slug,
      fields: this.fieldsOf(row.fields),
      type: props.type,
      style: props.style,
      owner: this.ownerOf(props.owner),
      permissions: props.permissions,
      members: props.members.map((member) => ({ ...member })),
      fieldOrderList: props.fieldOrderList,
      fieldOrderForm: props.fieldOrderForm,
      fieldOrderFilter: props.fieldOrderFilter,
      fieldOrderDetail: props.fieldOrderDetail,
      methods: props.methods,
      groups: props.groups.map((group) => ({
        _id: group.id ?? undefined,
        slug: group.slug,
        name: group.name,
        fields: this.fieldsOf(group.fields),
        _schema: group.schema,
      })),
      order: props.order,
      layoutFields: props.layoutFields,
      googleDriveFields: props.googleDriveFields,
      rowSlugFieldId: props.rowSlugFieldId,
      trashed: props.trashed,
      trashedAt: props.trashedAt,
      createdAt: props.createdAt ?? new Date(0),
      updatedAt: props.updatedAt,
    }
  }

  private fieldsOf(ids: ReadonlyArray<string>): Field[] {
    const fields: Field[] = []
    for (const id of ids) {
      const field = this.fieldDocs.get(id)
      if (field) fields.push(structuredClone(field))
    }
    return fields
  }

  /** The owner the spec gave, or a reference that carries only the id. */
  private ownerOf(id: string): User {
    const known = this.users.get(id)
    if (known) return structuredClone(known)
    const at = new Date(0)
    const group: Group = {
      _id: '',
      name: '',
      slug: '',
      description: null,
      permissions: [],
      encompasses: [],
      createdAt: at,
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
    return {
      _id: id,
      name: '',
      email: '',
      password: '',
      status: USER_STATUS.ACTIVE,
      group,
      groups: [],
      notificationsEnabled: false,
      sessionVersion: 0,
      locale: BASE_LOCALE,
      metadata: {},
      createdAt: at,
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
  }

  private toGroup(group: GroupConfiguration): TableGroup {
    const fields: string[] = []
    for (const field of group.fields ?? []) {
      const id = ObjectIds.idOfOrNull(field)
      if (id) fields.push(id)
      if (typeof field === 'object') this.addField(field)
    }
    return {
      id: group._id ?? null,
      slug: group.slug,
      name: group.name,
      fields,
      schema: structuredClone(group._schema ?? {}),
      createdAt: null,
      updatedAt: null,
    }
  }
}
