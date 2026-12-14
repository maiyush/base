import {
  FieldOrder,
  GoogleDriveMappingDefaults,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
  TableOwnership,
  TablePresets,
  TableSchemas,
  TableSlug,
  UNSAFE_COLLECTION_NAME_REGEX,
  UNSAFE_PATH_REGEX,
} from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  GoogleDriveFields,
  LayoutFields,
  Table as TableRecord,
  TableModelPayload,
  TableProvisionRefusal,
  TableMethod,
  TablePermissions,
  TableSchema,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  TableAccessError,
  TablePurgeError,
  TableRenameError,
  TableRestoreError,
  TableTrashError,
} from './table.errors'

/** The display orders a field enters, by stored key. */
export type TableFieldOrderKey =
  'fieldOrderList' | 'fieldOrderForm' | 'fieldOrderFilter' | 'fieldOrderDetail'

/**
 * A field joining the table, written with item operators so two fields
 * created at once do not erase each other: the id enters `fields` and the
 * four orders (at the end, or at `positions`), and only the `_schema` keys
 * the field adds or changes are set.
 */
export type TableFieldAttachment = {
  readonly fieldId: string
  /** `_schema` keys that change, by key. */
  readonly schema: TableSchema
  /** The table's groups, when the field is a group. */
  readonly groups?: ReadonlyArray<GroupConfiguration>
  /** Where the field enters each order; at the end when absent. */
  readonly positions?: Readonly<Record<TableFieldOrderKey, number>>
}

/**
 * The fields, `_schema`, groups and display orders of the table as a field
 * change leaves them; only the keys given are written. `owner` rewrites the
 * owner reference as the field writes always did.
 */
export type TableFieldLayout = {
  readonly schema?: TableSchema
  readonly fields?: ReadonlyArray<string>
  readonly groups?: ReadonlyArray<GroupConfiguration>
  readonly fieldOrderList?: ReadonlyArray<string>
  readonly fieldOrderForm?: ReadonlyArray<string>
  readonly fieldOrderFilter?: ReadonlyArray<string>
  readonly fieldOrderDetail?: ReadonlyArray<string>
  readonly owner?: string
}

export type TableType = ValueOf<typeof TABLE_TYPE>
export type TableStyle = ValueOf<typeof TABLE_STYLE>
export type TableProfile = ValueOf<typeof TABLE_PROFILE>

export type TableMember = {
  readonly user: string
  readonly profile: TableProfile
}

export type TableSortOrder = {
  readonly field: string
  readonly direction: 'asc' | 'desc'
}

/**
 * A field group of the table as stored: the group's fields are ids. `id` and
 * the stamps are the stored subdocument's own; `null` lets the write give
 * them.
 */
export type TableGroup = {
  readonly id: string | null
  readonly slug: string
  readonly name: string
  readonly fields: ReadonlyArray<string>
  readonly schema: TableSchema
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** A group as the edit screen sends it: only the order of its fields counts. */
export type TableGroupOrder = {
  readonly slug: string
  readonly fields: ReadonlyArray<string>
}

export type TableProps = {
  readonly id: string
  name: string
  slug: string
  description: string | null
  logo: string | null
  readonly type: TableType
  style: TableStyle
  owner: string
  permissions: TablePermissions | null
  members: TableMember[]
  methods: TableMethod
  fieldOrderList: string[]
  fieldOrderForm: string[]
  fieldOrderFilter: string[]
  fieldOrderDetail: string[]
  order: TableSortOrder | null
  layoutFields: LayoutFields
  googleDriveFields: GoogleDriveFields
  rowSlugFieldId: string | null
  groups: TableGroup[]
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new table is born with; the rest takes the stored defaults. */
export type TableCreateInput = {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly owner: string
  readonly type?: TableType
  readonly style?: TableStyle
  readonly description?: string | null
  readonly logo?: string | null
  readonly permissions?: TablePermissions | null
}

/** Fields an edit replaces when they come, with no rule over them. */
export type TableEdit = {
  readonly description?: string | null
  readonly logo?: string | null
  readonly style?: TableStyle
  readonly fieldOrderList?: ReadonlyArray<string>
  readonly fieldOrderForm?: ReadonlyArray<string>
  readonly fieldOrderFilter?: ReadonlyArray<string>
  readonly fieldOrderDetail?: ReadonlyArray<string>
  readonly order?: TableSortOrder | null
  readonly layoutFields?: LayoutFields
  readonly googleDriveFields?: GoogleDriveFields
  readonly rowSlugFieldId?: string | null
}

/** Who owns, who is a member and who opens the table, as an edit asks. */
export type TableAccessChange = {
  /** The current owner or a privileged actor: only they hand access over. */
  readonly actorCanAssign: boolean
  readonly owner?: string
  readonly members?: ReadonlyArray<TableMember>
  readonly permissions?: TablePermissions
  readonly methods: TableMethod
}

const EMPTY_LAYOUT_FIELDS: LayoutFields = {
  title: null,
  description: null,
  cover: null,
  category: null,
  startDate: null,
  endDate: null,
  color: null,
  participants: null,
  reminder: null,
}

/**
 * A table of the low-code: the registry of a data collection (name, slug,
 * layout, access) — not its rows. The rules that protect the registry live
 * here; persistence is the `TableRepository`, and the fields, `_schema` and
 * the data collection are orchestrated by the use-cases, with the layout
 * rules below (`fieldAttachment`, `opening`...).
 */
export class Table {
  private groupsReordered = false

  private constructor(private readonly props: TableProps) {}

  static create(input: TableCreateInput): Table {
    return new Table({
      id: input.id,
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
      logo: input.logo ?? null,
      type: input.type ?? TABLE_TYPE.TABLE,
      style: input.style ?? TABLE_STYLE.LIST,
      owner: input.owner,
      permissions: input.permissions ?? null,
      // The owner is born the only member, with the OWNER profile.
      members: [{ user: input.owner, profile: TABLE_PROFILE.OWNER }],
      methods: {
        onLoad: { code: null },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
      fieldOrderList: [],
      fieldOrderForm: [],
      fieldOrderFilter: [],
      fieldOrderDetail: [],
      order: null,
      layoutFields: { ...EMPTY_LAYOUT_FIELDS },
      googleDriveFields: GoogleDriveMappingDefaults.of(),
      rowSlugFieldId: null,
      groups: [],
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: TableProps): Table {
    return new Table({ ...props })
  }

  /**
   * The scripts with the code blank, for whoever may not update the table:
   * `methods.*.code` runs on the server. Blank, not absent: the client builds
   * the `PUT` body from what it read, and the update validator requires it.
   */
  static blankMethods(methods: TableMethod): TableMethod {
    return {
      beforeSave: { ...methods.beforeSave, code: '' },
      afterSave: { ...methods.afterSave, code: '' },
      onLoad: { ...methods.onLoad, code: '' },
    }
  }

  /**
   * Why a new table cannot be provisioned with this slug and these fields, or `null`.
   *
   * The table slug becomes the **collection name** (`RowStore`, collection
   * `table.slug`) and each field slug becomes a schema **path**: neither may carry
   * `.` nor `$`. Each caller resolves the slugs in its own way (`schema-import` reads
   * the field slug from an uploaded JSON, the file import passes the column name),
   * so the guard stays at the door instead of trusting three distant invariants.
   */
  static provisionRefusal(input: {
    readonly slug: string
    readonly fields: ReadonlyArray<{ readonly slug?: string | null }>
  }): TableProvisionRefusal | null {
    if (!input.slug || UNSAFE_COLLECTION_NAME_REGEX.test(input.slug)) {
      return { code: 'UNSAFE_TABLE_SLUG' }
    }

    const slugError = TableSlug.error(input.slug, { checkReserved: true })
    if (slugError) return { code: 'INVALID_TABLE_SLUG', reason: slugError }

    for (const payload of input.fields) {
      const slug = payload.slug ?? ''
      if (!slug || UNSAFE_PATH_REGEX.test(slug)) {
        return { code: 'UNSAFE_FIELD_SLUG' }
      }
    }
    return null
  }

  /**
   * The document of a new table, already in the permissions model: RESTRICTED
   * preset (`registeredGroup` sees it) and the owner as `OWNER` member, never
   * `permissions: null`. `natives` and `fields` are the opened fields: `fields` and
   * `_schema` keep the natives first, and the display orders put the user fields
   * before the natives (`FieldOrder`).
   */
  static opening(input: {
    readonly name: string
    readonly slug: string
    readonly ownerId: string
    readonly style?: TableStyle
    /** Table logo, when the creation route receives one. */
    readonly logo?: string | null
    readonly natives: ReadonlyArray<Field>
    readonly fields: ReadonlyArray<Field>
    readonly registeredGroup: string | null
  }): TableModelPayload {
    const fields = [...input.natives, ...input.fields]
    const displayOrder = [...input.fields, ...input.natives].map(
      (field) => field._id,
    )
    return {
      _schema: TableSchemas.of(fields),
      name: input.name,
      slug: input.slug,
      type: TABLE_TYPE.TABLE,
      owner: input.ownerId,
      permissions: TablePresets.defaultPermissions(input.registeredGroup),
      members: [{ user: input.ownerId, profile: TABLE_PROFILE.OWNER }],
      style: input.style ?? TABLE_STYLE.LIST,
      ...(input.logo !== undefined && { logo: input.logo }),
      fields: fields.map((field) => field._id),
      fieldOrderList: displayOrder,
      fieldOrderForm: displayOrder,
      fieldOrderFilter: displayOrder,
      fieldOrderDetail: displayOrder,
    }
  }

  /**
   * What the table records when it **gains** `field` (`TableRepository.attachField`):
   * the id goes into `fields` and into the four display orders, and only the
   * `_schema` keys the field adds or changes are written.
   *
   * Per-item operators, not the whole array: the `table` the caller has at hand may
   * be stale, and two fields created at the same time rewrote `fields` and the
   * `fieldOrder*` each with its own copy -- the second erased the first. The
   * `_schema` likewise: only the keys the new field adds or changes, not the blob.
   */
  static fieldAttachment(
    table: TableRecord,
    field: Field,
    options: {
      /**
       * In the four orders the field goes in before the natives, not at the end: the
       * "Criador" column came before the newly created "Nome". The position comes
       * from the orders of the `table` at hand.
       */
      readonly insertBeforeNatives?: boolean
      /** The table groups with the new group (FIELD_GROUP field). */
      readonly groups?: GroupConfiguration[]
    } = {},
  ): TableFieldAttachment {
    const fields = [...(table.fields ?? []), field]
    const groups = options.groups ?? table.groups ?? []
    const schema = TableSchemas.of(fields, groups)

    const changed: TableSchema = {}
    for (const [key, value] of Object.entries(schema)) {
      if (JSON.stringify(table._schema?.[key]) === JSON.stringify(value)) {
        continue
      }
      changed[key] = value
    }

    if (!options.insertBeforeNatives) {
      return { fieldId: field._id, schema: changed, groups: options.groups }
    }

    const nativeIds = new Set(
      (table.fields ?? [])
        .filter((existing) => existing.native)
        .map((existing) => existing._id),
    )
    const positionIn = (order: string[] | undefined): number =>
      FieldOrder.insertBeforeNatives(order ?? [], field._id, (fieldId) =>
        nativeIds.has(fieldId),
      ).indexOf(field._id)

    return {
      fieldId: field._id,
      schema: changed,
      groups: options.groups,
      positions: {
        fieldOrderList: positionIn(table.fieldOrderList),
        fieldOrderForm: positionIn(table.fieldOrderForm),
        fieldOrderFilter: positionIn(table.fieldOrderFilter),
        fieldOrderDetail: positionIn(table.fieldOrderDetail),
      },
    }
  }

  /**
   * What gives a detached field back to `table` as it was read before the
   * detach (`TableRepository.detachField`): the id at the place it had in each
   * of the four orders, and its `_schema` key. The undo of a delete that failed
   * after the detach.
   */
  static fieldReattachment(
    table: TableRecord,
    field: { readonly id: string; readonly slug: string },
  ): TableFieldAttachment {
    const positionIn = (order: string[] | undefined): number => {
      const index = (order ?? []).indexOf(field.id)
      if (index === -1) return (order ?? []).length
      return index
    }
    const schema: TableSchema = {}
    const stored = table._schema?.[field.slug]
    if (stored !== undefined) schema[field.slug] = stored
    return {
      fieldId: field.id,
      schema,
      positions: {
        fieldOrderList: positionIn(table.fieldOrderList),
        fieldOrderForm: positionIn(table.fieldOrderForm),
        fieldOrderFilter: positionIn(table.fieldOrderFilter),
        fieldOrderDetail: positionIn(table.fieldOrderDetail),
      },
    }
  }

  /**
   * The table with `field` in place of the field with the same `_id`: `fields`,
   * rebuilt `_schema` and `groups` (the table ones, or those passed when the
   * field became FIELD_GROUP).
   */
  static fieldReplacement(
    table: TableRecord,
    field: Field,
    options: { readonly groups?: GroupConfiguration[] } = {},
  ): TableFieldLayout {
    const fields = table.fields.map((existing) => {
      if (existing._id === field._id) return field
      return existing
    })
    const groups = options.groups ?? table.groups ?? []
    return {
      schema: TableSchemas.of(fields, groups),
      fields: fields.map((existing) => existing._id),
      groups,
      owner: table.owner._id,
    }
  }

  /**
   * The fields of the `groupSlug` group rewritten (`rewrite` receives the current
   * ones), with the group `_schema` and that of the parent table rebuilt: the
   * changed field changes both.
   */
  static groupFieldsRewrite(
    table: TableRecord,
    groupSlug: string,
    rewrite: (fields: Field[]) => Field[],
  ): TableFieldLayout {
    const groups = table.groups.map((group) => {
      if (group.slug !== groupSlug) return group
      const fields = rewrite(group.fields || [])
      return { ...group, fields, _schema: TableSchemas.of(fields) }
    })
    return {
      schema: TableSchemas.of(table.fields, groups),
      groups,
      owner: table.owner._id,
    }
  }

  /**
   * The table is the same, but one of its fields changed configuration from outside
   * (relationship bound/unbound to a definition): the `_schema` of the fields as
   * they are in the database. Reassembling the store after it is what creates or
   * drops the Postgres FK.
   */
  static schemaRefresh(table: TableRecord): TableFieldLayout {
    return {
      schema: {
        ...table._schema,
        ...TableSchemas.of(table.fields ?? [], table.groups),
      },
    }
  }

  /** The owner field, or a member with the OWNER profile. */
  isOwnedBy(userId: string | null | undefined): boolean {
    return TableOwnership.isOwnedBy(
      { owner: { _id: this.props.owner }, members: this.props.members },
      userId,
    )
  }

  /**
   * Owner, members, permissions and scripts, as an edit asks. Only the
   * current owner or a privileged actor (`actorCanAssign`) changes the owner,
   * a member's profile, who opens the table or the scripts that run on the
   * server; the others keep what is stored, and a new member they add enters
   * with the least access. A new owner is the only OWNER of the membership
   * and the old one leaves it; the OWNER profile belongs to the owner alone,
   * so any other member marked so enters as ADMIN.
   */
  assignAccess(change: TableAccessChange): Either<TableAccessError, Table> {
    const current = this.props.owner
    const isOwnerChange = change.owner !== undefined && change.owner !== current

    if (isOwnerChange && !change.actorCanAssign)
      return left({ code: 'TABLE_OWNER_CHANGE_FORBIDDEN' })

    let members: TableMember[] = [...(change.members ?? this.props.members)]
    if (change.members && !change.actorCanAssign) {
      const held = new Map(
        this.props.members.map((member) => [member.user, member.profile]),
      )
      members = change.members.map((member) => ({
        user: member.user,
        profile: held.get(member.user) ?? TABLE_PROFILE.VIEWER,
      }))
    }

    if (isOwnerChange && change.owner) {
      const newOwner = change.owner
      members = [
        { user: newOwner, profile: TABLE_PROFILE.OWNER },
        ...members.filter(
          (member) =>
            String(member.user) !== newOwner &&
            String(member.user) !== current &&
            member.profile !== TABLE_PROFILE.OWNER,
        ),
      ]
    }

    const finalOwner = change.owner ?? current
    this.props.members = members.map((member) => {
      if (
        member.profile === TABLE_PROFILE.OWNER &&
        String(member.user) !== finalOwner
      )
        return { user: member.user, profile: TABLE_PROFILE.ADMIN }
      return member
    })
    this.props.owner = finalOwner

    if (change.actorCanAssign) this.props.methods = change.methods
    if (change.permissions && change.actorCanAssign)
      this.props.permissions = change.permissions

    return right(this)
  }

  /**
   * Binds actions of the table to a target (group, public, nobody), keeping
   * the bindings of the other actions.
   */
  bind(permissions: TablePermissions): void {
    this.props.permissions = {
      ...(this.props.permissions ?? {}),
      ...permissions,
    }
  }

  /**
   * The slug names the data collection (and the Postgres table): another
   * table that holds it, in the trash too, makes the rename collide.
   * `slugTaken` only matters when the slug changes.
   */
  rename(
    name: string,
    slug: string,
    context: { readonly slugTaken: boolean },
  ): Either<TableRenameError, Table> {
    if (slug !== this.props.slug && context.slugTaken)
      return left({ code: 'TABLE_SLUG_TAKEN' })

    this.props.name = name
    this.props.slug = slug
    return right(this)
  }

  edit(changes: TableEdit): void {
    if (changes.description !== undefined)
      this.props.description = changes.description
    if (changes.logo !== undefined) this.props.logo = changes.logo
    if (changes.style) this.props.style = changes.style
    if (changes.fieldOrderList)
      this.props.fieldOrderList = [...changes.fieldOrderList]
    if (changes.fieldOrderForm)
      this.props.fieldOrderForm = [...changes.fieldOrderForm]
    if (changes.fieldOrderFilter)
      this.props.fieldOrderFilter = [...changes.fieldOrderFilter]
    if (changes.fieldOrderDetail)
      this.props.fieldOrderDetail = [...changes.fieldOrderDetail]
    if (changes.order !== undefined) this.props.order = changes.order
    if (changes.layoutFields) this.props.layoutFields = changes.layoutFields
    // Replaced whole, like `layoutFields`: the screen sends the six keys (`null` = not mapped).
    if (changes.googleDriveFields)
      this.props.googleDriveFields = { ...changes.googleDriveFields }
    if (changes.rowSlugFieldId !== undefined)
      this.props.rowSlugFieldId = changes.rowSlugFieldId
  }

  /**
   * The only thing an edit changes in the groups is the **order** of a
   * group's fields. Slug, name, `_schema` and which fields a group has stay
   * as stored: a requested order that is not a permutation of the stored
   * fields, or a group that is not stored, changes nothing.
   */
  reorderGroupFields(requested: ReadonlyArray<TableGroupOrder>): void {
    this.props.groups = this.props.groups.map((group) => {
      const wanted = requested.find((item) => item.slug === group.slug)
      if (!wanted) return group

      const stored = new Set(group.fields)
      const samePermutation =
        wanted.fields.length === stored.size &&
        wanted.fields.every((id) => stored.has(id))
      if (!samePermutation) return group

      return { ...group, fields: [...wanted.fields] }
    })
    this.groupsReordered = true
  }

  sendToTrash(at: Date): Either<TableTrashError, Table> {
    if (this.props.trashed) return left({ code: 'TABLE_ALREADY_TRASHED' })

    this.props.trashed = true
    this.props.trashedAt = at
    return right(this)
  }

  /**
   * Back from the trash only when no live table holds the slug: the data
   * collection is keyed by it, and both tables would share the rows.
   */
  restoreFromTrash(context: {
    readonly slugActive: boolean
  }): Either<TableRestoreError, Table> {
    if (!this.props.trashed) return left({ code: 'TABLE_NOT_TRASHED' })
    if (context.slugActive) return left({ code: 'TABLE_SLUG_ACTIVE' })

    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /** A live table goes away with its rows in one click: the trash comes first. */
  ensurePurgeable(): Either<TablePurgeError, Table> {
    if (!this.props.trashed) return left({ code: 'TABLE_NOT_IN_TRASH' })
    return right(this)
  }

  get id(): string {
    return this.props.id
  }

  get name(): string {
    return this.props.name
  }

  get slug(): string {
    return this.props.slug
  }

  get type(): TableType {
    return this.props.type
  }

  get owner(): string {
    return this.props.owner
  }

  get trashed(): boolean {
    return this.props.trashed
  }

  /** Did an edit touch the groups? Only then the write rewrites them. */
  get groupsChanged(): boolean {
    return this.groupsReordered
  }

  snapshot(): Readonly<TableProps> {
    return { ...this.props }
  }
}
