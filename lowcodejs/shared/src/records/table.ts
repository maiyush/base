/**
 * Table: schema, field group, layout, per-action permission and member profile.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { PermissionBinding, User } from './auth.js'
import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Field } from './field.js'
import { RELATIONSHIP_STORAGE, RelationshipStorage } from './relationship.js'
import type { Storage } from './storage.js'
import type { ROW_FIELD_ARITY } from '../dynamic/field.js'
import { PERMISSION_TARGET } from '../enums/auth.js'
import { FIELD_FORMAT } from '../enums/field-format.js'
import { FIELD_TYPE } from '../enums/field-type.js'
import { SCHEMA_TYPE, TABLE_PERMISSION, TABLE_PROFILE } from '../enums/table.js'
import type { TABLE_TYPE, TABLE_STYLE } from '../enums/table.js'
// Built-in table templates (`clone-table` tool), as the Setting lists them in
// `MODEL_CLONE_TABLES`. The ids are not ObjectIds: whoever consumes
// `MODEL_CLONE_TABLES` must tell them apart from real references.
export const BUILTIN_TABLE_TEMPLATES: ReadonlyArray<{
  readonly _id: string
  readonly name: string
  readonly slug: string
  readonly description: string
}> = [
  {
    _id: 'KANBAN_TEMPLATE',
    name: 'Kanban',
    slug: 'kanban-tarefas',
    description: 'Modelo predefinido de tarefas em Kanban',
  },
  {
    _id: 'CARDS_TEMPLATE',
    name: 'Cards',
    slug: 'cards',
    description: 'Modelo predefinido para Cards',
  },
  {
    _id: 'MOSAIC_TEMPLATE',
    name: 'Mosaico',
    slug: 'mosaico',
    description: 'Modelo predefinido para Mosaico',
  },
  {
    _id: 'DOCUMENT_TEMPLATE',
    name: 'Documento',
    slug: 'documento',
    description: 'Modelo predefinido para documento por índice',
  },
  {
    _id: 'FORUM_TEMPLATE',
    name: 'Fórum',
    slug: 'chat-forum',
    description: 'Modelo predefinido para canais e mensagens em fórum',
  },
  {
    _id: 'CALENDAR_TEMPLATE',
    name: 'Calendário',
    slug: 'calendario',
    description: 'Modelo predefinido para agenda/calendário',
  },
  {
    _id: 'DOCUMENTS_TEMPLATE',
    name: 'Documentos',
    slug: 'documentos',
    description: 'Modelo predefinido para gestão de arquivos em pastas',
  },
  {
    _id: 'GOOGLE_DRIVE_TEMPLATE',
    name: 'Google Drive',
    slug: 'google-drive',
    description: 'Modelo predefinido para arquivos do Google Drive',
  },
]

export const BUILTIN_TABLE_TEMPLATE_IDS: ReadonlySet<string> = new Set(
  BUILTIN_TABLE_TEMPLATES.map((template) => template._id),
)

export type Schema = {
  type: ValueOf<typeof SCHEMA_TYPE>
  required?: boolean
  ref?: string
  default?: string | number | boolean | null
}

export type EmbeddedSchema = {
  type: 'Embedded'
  schema: TableSchema
  required: boolean
}

export type TableSchema = Record<string, Schema | Schema[] | EmbeddedSchema[]>

export type GroupConfiguration = {
  _id?: string
  slug: string
  name: string
  fields: Field[]
  _schema: TableSchema
}

/**
 * The table field that receives each piece of Drive metadata when a file is inserted from
 * Google Drive. `null` = that metadata is ignored. The target types are checked by the
 * backend (`GOOGLE_DRIVE_FIELD_TYPES`): name/owner text, mimeType text or dropdown,
 * modifiedTime date, link text with the URL format, thumbnail file.
 */
export type GoogleDriveFields = {
  name: string | null
  mimeType: string | null
  owner: string | null
  modifiedTime: string | null
  link: string | null
  thumbnail: string | null
}

export type TableMethod = {
  onLoad: { code: string | null }
  beforeSave: { code: string | null }
  afterSave: { code: string | null }
}

export type LayoutFields = {
  title: string | null
  description: string | null
  cover: string | null
  category: string | null
  startDate: string | null
  endDate: string | null
  color: string | null
  participants: string | null
  reminder: string | null
}

export type Table = Merge<
  Base,
  {
    _schema: TableSchema
    name: string
    description: string | null
    logo: Storage | null
    slug: string
    fields: Field[]
    type: ValueOf<typeof TABLE_TYPE>
    style: ValueOf<typeof TABLE_STYLE>
    owner: User
    // Each action points to a binding (Group|Public|Nobody). null only in
    // documents not yet backfilled (migration 09).
    permissions: TablePermissions | null
    // Table guests with their profile (owner/admin/editor/contributor/viewer).
    members: TableMember[]
    fieldOrderList: string[]
    fieldOrderForm: string[]
    fieldOrderFilter: string[]
    fieldOrderDetail: string[]
    methods: TableMethod
    groups: GroupConfiguration[]
    order: { field: string; direction: 'asc' | 'desc' } | null
    layoutFields: LayoutFields
    googleDriveFields: GoogleDriveFields
    rowSlugFieldId: string | null
  }
>

// The table's 10 actions bindable by binding (Create/Remove TABLE stay
// group capabilities, not per table).
// Action -> binding map. Partial: documents not yet backfilled (migration
// 09) may lack the map.
export type TablePermissions = Partial<
  Record<ValueOf<typeof TABLE_PERMISSION>, PermissionBinding>
>

export class TablePresets {
  /**
   * Default permissions of a new table (equivalent to the RESTRICTED preset:
   * logged-in users (the Registered group) can see the table and the rows; the other
   * actions stay restricted to the owner and guests). Mirrors migration
   * 09's backfill so no table is born with `permissions: null`.
   */
  static defaultPermissions(
    registeredGroupId: string | null,
  ): TablePermissions {
    const nobody: PermissionBinding = {
      kind: PERMISSION_TARGET.NOBODY,
      group: null,
    }
    let loggedView = nobody
    if (registeredGroupId) {
      loggedView = { kind: PERMISSION_TARGET.GROUP, group: registeredGroupId }
    }

    return {
      [TABLE_PERMISSION.VIEW_TABLE]: { ...loggedView },
      [TABLE_PERMISSION.UPDATE_TABLE]: { ...nobody },
      [TABLE_PERMISSION.CREATE_FIELD]: { ...nobody },
      [TABLE_PERMISSION.UPDATE_FIELD]: { ...nobody },
      [TABLE_PERMISSION.REMOVE_FIELD]: { ...nobody },
      [TABLE_PERMISSION.VIEW_FIELD]: { ...nobody },
      [TABLE_PERMISSION.CREATE_ROW]: { ...nobody },
      [TABLE_PERMISSION.UPDATE_ROW]: { ...nobody },
      [TABLE_PERMISSION.REMOVE_ROW]: { ...nobody },
      [TABLE_PERMISSION.VIEW_ROW]: { ...loggedView },
      // The same as VIEW_ROW / CREATE_ROW: a new table does not lose the CSV
      // those two actions already gave.
      [TABLE_PERMISSION.EXPORT_ROW_CSV]: { ...loggedView },
      [TABLE_PERMISSION.IMPORT_ROW_CSV]: { ...nobody },
    }
  }
}

export type TableMember = {
  user: string
  profile: ValueOf<typeof TABLE_PROFILE>
}

// A profile's access level to an action: allows, denies or allows only for its
// own records (only yours).
export const PROFILE_ACCESS = {
  ALLOW: 'ALLOW',
  DENY: 'DENY',
  OWN: 'OWN',
} as const

// Fixed profiles x actions matrix, according to the spec (tab 060226-Oficial).
// Note: View field shows up as "no" for editor/contributor/viewer,
// kept faithful to the document (it controls the field management screen, not the row
// value). VIEWER follows the literal spreadsheet: creates/edits/removes rows
// (CREATE/UPDATE/REMOVE_ROW = ALLOW), ending up functionally equal to EDITOR.
type ProfileAccessRow = Record<
  ValueOf<typeof TABLE_PERMISSION>,
  ValueOf<typeof PROFILE_ACCESS>
>

class ProfileAccessRows {
  // The same answer for the 14 actions; each profile starts from here and swaps only
  // what differs. The key order is the original matrix's.
  static every(access: ValueOf<typeof PROFILE_ACCESS>): ProfileAccessRow {
    return {
      [TABLE_PERMISSION.CREATE_TABLE]: access,
      [TABLE_PERMISSION.REMOVE_TABLE]: access,
      [TABLE_PERMISSION.VIEW_TABLE]: access,
      [TABLE_PERMISSION.UPDATE_TABLE]: access,
      [TABLE_PERMISSION.CREATE_FIELD]: access,
      [TABLE_PERMISSION.UPDATE_FIELD]: access,
      [TABLE_PERMISSION.REMOVE_FIELD]: access,
      [TABLE_PERMISSION.VIEW_FIELD]: access,
      [TABLE_PERMISSION.CREATE_ROW]: access,
      [TABLE_PERMISSION.UPDATE_ROW]: access,
      [TABLE_PERMISSION.REMOVE_ROW]: access,
      [TABLE_PERMISSION.VIEW_ROW]: access,
      [TABLE_PERMISSION.EXPORT_ROW_CSV]: access,
      [TABLE_PERMISSION.IMPORT_ROW_CSV]: access,
    }
  }
}

export const TABLE_PROFILE_MATRIX: Record<
  ValueOf<typeof TABLE_PROFILE>,
  ProfileAccessRow
> = {
  [TABLE_PROFILE.OWNER]: ProfileAccessRows.every(PROFILE_ACCESS.ALLOW),
  [TABLE_PROFILE.ADMIN]: {
    ...ProfileAccessRows.every(PROFILE_ACCESS.ALLOW),
    [TABLE_PERMISSION.CREATE_TABLE]: PROFILE_ACCESS.DENY,
    [TABLE_PERMISSION.REMOVE_TABLE]: PROFILE_ACCESS.DENY,
    [TABLE_PERMISSION.UPDATE_TABLE]: PROFILE_ACCESS.DENY,
  },
  [TABLE_PROFILE.EDITOR]: {
    ...ProfileAccessRows.every(PROFILE_ACCESS.DENY),
    [TABLE_PERMISSION.VIEW_TABLE]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.CREATE_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.UPDATE_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.REMOVE_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.VIEW_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: PROFILE_ACCESS.ALLOW,
  },
  [TABLE_PROFILE.CONTRIBUTOR]: {
    ...ProfileAccessRows.every(PROFILE_ACCESS.DENY),
    [TABLE_PERMISSION.VIEW_TABLE]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.CREATE_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.UPDATE_ROW]: PROFILE_ACCESS.OWN,
    [TABLE_PERMISSION.REMOVE_ROW]: PROFILE_ACCESS.OWN,
    [TABLE_PERMISSION.VIEW_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: PROFILE_ACCESS.ALLOW,
  },
  // VIEWER reads, and that is all. The three writes were ALLOW, which gave the lowest
  // privilege profile the same write as CONTRIBUTOR -- and more, because CONTRIBUTOR
  // has UPDATE/REMOVE in OWN and VIEWER had them in ALLOW, reaching other people's rows.
  [TABLE_PROFILE.VIEWER]: {
    ...ProfileAccessRows.every(PROFILE_ACCESS.DENY),
    [TABLE_PERMISSION.VIEW_TABLE]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.VIEW_ROW]: PROFILE_ACCESS.ALLOW,
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: PROFILE_ACCESS.ALLOW,
  },
}

/**
 * The table creation payload: data + the refs by id. `logo` and `fields` are
 * ids and `owner` is the required id, so it does not come from `Table`.
 */
export type TableModelPayload = Merge<
  Pick<Table, 'name' | 'slug'>,
  Merge<
    Partial<
      Pick<
        Table,
        | '_schema'
        | 'description'
        | 'type'
        | 'style'
        | 'permissions'
        | 'members'
        | 'fieldOrderList'
        | 'fieldOrderForm'
        | 'fieldOrderFilter'
        | 'fieldOrderDetail'
        | 'methods'
        | 'groups'
        | 'order'
        | 'layoutFields'
        | 'googleDriveFields'
        | 'rowSlugFieldId'
      >
    >,
    {
      logo?: string | null
      fields?: string[]
      owner: string
    }
  >
>

/** Filter of the table listing. */
export type TableQueryPayload = {
  page?: number
  perPage?: number
  search?: string
  name?: string
  type?: ValueOf<typeof TABLE_TYPE>
  owner?: string[]
  _ids?: string[]
  trashed?: boolean
  sort?: Record<string, 'asc' | 'desc'>
}

/**
 * A title candidate field, in the minimal shape the choice needs.
 *
 * It is not `Field` on purpose: the relationship migration resolves the same
 * label over the driver's raw document (`database/migrations/_shared.relationship-migration.ts`),
 * outside the DI container, and there the `_id` is an `ObjectId`. It converts at the edge and
 * calls this same `TitleFields.pick`.
 */
export type TitleFieldCandidate = {
  _id: string
  slug: string
  type?: string
  native?: boolean
  trashed?: boolean
  format?: string | null
}

/** The field that labels a record, and the one that feeds its slug. */
export class TitleFields {
  /**
   * The field that labels a record of the table.
   *
   * A pure computation, and not a facade method, for two reasons. The first is that
   * every consumer already gets the table ready -- there is no foreign entity to
   * **read**, only a computation over data at hand, which does not ask for a facade. The second is the
   * migration cited above, which runs as a script and does not reach the container.
   *
   * It was born absorbing four copies: the private `pickLabelField` of
   * `relationship-materialization`, the `f.slug === layoutFields.title` of
   * `row-member-notification` (which never matched -- `layoutFields.title` keeps an
   * **id**, not a slug), the hardcoded `TITLE_SLUG = 'titulo'` of
   * `kanban-comment-mention` and the migration's `resolveSourceLabelField`.
   *
   * `layoutFields.title` is null on most tables -- the `clone-table`
   * templates do not set it and the schema default is null --, so the first
   * step failing is the **common** case, not the exception.
   */
  static pick<TCandidate extends TitleFieldCandidate>(input: {
    layoutFieldsTitle?: string | null
    rowSlugFieldId?: string | null
    fields: TCandidate[]
  }): TCandidate | null {
    const alive = TitleFields.candidates(input.fields)

    const configured =
      TitleFields.byId(alive, input.layoutFieldsTitle) ??
      TitleFields.byId(alive, input.rowSlugFieldId)
    if (configured) return configured

    const textField = alive.find(
      (field) => field.native !== true && field.type === FIELD_TYPE.TEXT_SHORT,
    )
    if (textField) return textField

    const anyField = alive.find((field) => field.native !== true)
    if (anyField) return anyField

    return null
  }

  /** The field that labels a record, read from the table itself. */
  static of(table: {
    layoutFields?: Pick<LayoutFields, 'title'> | null
    rowSlugFieldId?: string | null
    fields?: Field[] | null
  }): Field | null {
    return TitleFields.pick({
      layoutFieldsTitle: table.layoutFields?.title,
      rowSlugFieldId: table.rowSlugFieldId,
      fields: table.fields ?? [],
    })
  }

  /**
   * The field that feeds the record's `sharedRowSlug`.
   *
   * **The reverse order of `pick`, on purpose.** Here the explicit `rowSlugFieldId`
   * wins: it is the specific slug configuration, and letting the title
   * go first would rewrite the link of whoever already configured both -- a link
   * that may be circulating out there.
   *
   * **There is no implicit step.** Without `rowSlugFieldId` and without
   * `layoutFields.title` there is no slug, as it always was. Falling back to "first
   * short text" would give a friendly link for free, but would make **every** create pay
   * for `listSlugs()` -- which is a `distinct` over the whole collection -- on the
   * hottest write path of the application. The card asks for the field
   * *defined* as the title; not defined, nothing.
   */
  static rowSlugField<TCandidate extends TitleFieldCandidate>(input: {
    layoutFieldsTitle?: string | null
    rowSlugFieldId?: string | null
    fields: TCandidate[]
  }): TCandidate | null {
    const alive = TitleFields.candidates(input.fields)

    return (
      TitleFields.byId(alive, input.rowSlugFieldId) ??
      TitleFields.byId(alive, input.layoutFieldsTitle) ??
      null
    )
  }

  // A password is never a title nor a slug: the written value is the hash, and the public
  // preview handed it to anonymous users.
  private static candidates<TCandidate extends TitleFieldCandidate>(
    fields: TCandidate[],
  ): TCandidate[] {
    return fields.filter(
      (field) =>
        field.trashed !== true && field.format !== FIELD_FORMAT.PASSWORD,
    )
  }

  private static byId<TCandidate extends TitleFieldCandidate>(
    alive: TCandidate[],
    id: string | null | undefined,
  ): TCandidate | undefined {
    if (!id) return undefined
    return alive.find((field) => field._id === id)
  }
}

/** The fields of a table, with those of its groups. */
export class TableFields {
  /**
   * The table's fields and those of its groups, in a single list. The filter
   * (trash, native, type) belongs to each caller.
   */
  static all(
    table: {
      fields?: Field[] | null
      groups?: Array<{ fields?: Field[] | null }> | null
    },
    predicate: (field: Field) => boolean = (): boolean => true,
  ): Field[] {
    const groupFields = (table.groups ?? []).flatMap(
      (group) => group.fields ?? [],
    )
    return [...(table.fields ?? []), ...groupFields].filter(predicate)
  }

  /**
   * Each subfield of each FIELD_GROUP of `fields` whose group exists in
   * `groups`, in field order. A missing group is left out.
   */
  static groupSubfields(
    fields: Field[] | null | undefined,
    groups: GroupConfiguration[],
  ): Array<{ field: Field; groupField: Field }> {
    const pairs: Array<{ field: Field; groupField: Field }> = []
    for (const field of fields ?? []) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const group = groups.find((item) => item.slug === field.group?.slug)
      for (const groupField of group?.fields ?? []) {
        pairs.push({ field, groupField })
      }
    }
    return pairs
  }
}

/** Who owns a table. */
export class TableOwnership {
  /**
   * The table owner's id, as text. `owner` arrives hydrated (`User`) in the
   * entity and as an id in the raw document; the object's `toString()` would give
   * "[object Object]". Without an owner, `''`.
   */
  static ownerId(table: { owner?: Pick<User, '_id'> | null }): string {
    // `unknown` because the type only describes the hydrated case: in the raw document the
    // `owner` is the id itself (`ObjectId`), which becomes text through `toString()`.
    const id: unknown = table.owner?._id ?? table.owner ?? ''
    return String(id)
  }

  /** Owner by the `owner` field or by an OWNER membership. */
  static isOwnedBy(
    table: {
      owner?: Pick<User, '_id'> | null
      members?: TableMember[] | null
    },
    userId: string | null | undefined,
  ): boolean {
    if (!userId) return false
    if (TableOwnership.ownerId(table) === userId) return true

    const member = table.members?.find((m) => m.user?.toString() === userId)
    return member?.profile === TABLE_PROFILE.OWNER
  }
}

/**
 * Why `provision` refused: the slug of the table or of a field is empty or has
 * `.`/`$` (it becomes a collection name and a schema path), or the table slug was
 * refused by `SlugService`/reserved (`reason` is its sentence).
 */
export type TableProvisionRefusal =
  | { readonly code: 'UNSAFE_TABLE_SLUG' }
  | { readonly code: 'UNSAFE_FIELD_SLUG' }
  | { readonly code: 'INVALID_TABLE_SLUG'; readonly reason: string }

// One entry per `RowFieldArity`: a new arity without a shape here breaks the
// `SchemaFragmentFor` index.
type SchemaFragmentByArity = {
  single: Record<string, Schema>
  list: Record<string, Schema[]>
  embedded: Record<string, EmbeddedSchema[]>
  // The arity of the RELATIONSHIP path comes from the storage role, at runtime.
  relationship: Record<string, Schema | Schema[]>
  none: TableSchema
}

/**
 * The shape of a field type's schema fragment, **derived** from
 * `ROW_FIELD_ARITY` -- the same table `RowPayloadFieldValueMap` comes from.
 *
 * It is what ties both ends: switching `list()` for `single()` in a `BY_TYPE`
 * entry below stops compiling, instead of silently diverging from the
 * payload the client builds.
 */
type SchemaFragmentFor<K extends ValueOf<typeof FIELD_TYPE>> =
  SchemaFragmentByArity[(typeof ROW_FIELD_ARITY)[K]]

/**
 * A table's `_schema`, computed from the fields: the blob the row driver
 * compiles and the import/export reads. A pure computation over data at hand
 * (it was `SchemaBuilderService`): repository and service need it, and a
 * repository does not import a service.
 */
export class TableSchemas {
  private static readonly FIELD_TYPE_MAPPER: Readonly<
    Record<ValueOf<typeof FIELD_TYPE>, ValueOf<typeof SCHEMA_TYPE>>
  > = {
    [FIELD_TYPE.TEXT_SHORT]: SCHEMA_TYPE.STRING,
    [FIELD_TYPE.TEXT_LONG]: SCHEMA_TYPE.STRING,
    [FIELD_TYPE.DROPDOWN]: SCHEMA_TYPE.STRING,
    [FIELD_TYPE.FILE]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.DATE]: SCHEMA_TYPE.DATE,
    [FIELD_TYPE.RELATIONSHIP]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.FIELD_GROUP]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.EVALUATION]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.REACTION]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.CATEGORY]: SCHEMA_TYPE.STRING,
    [FIELD_TYPE.USER]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.USER_GROUP]: SCHEMA_TYPE.OBJECT_ID,

    // NATIVE
    [FIELD_TYPE.IDENTIFIER]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.CREATOR]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.CREATED_AT]: SCHEMA_TYPE.DATE,
    [FIELD_TYPE.UPDATED_AT]: SCHEMA_TYPE.DATE,
    [FIELD_TYPE.UPDATER]: SCHEMA_TYPE.OBJECT_ID,
    [FIELD_TYPE.TRASHED_AT]: SCHEMA_TYPE.DATE,
    [FIELD_TYPE.STATUS]: SCHEMA_TYPE.STRING,

    // HTML_CONTENT is display-only; it does not write data to the row
    [FIELD_TYPE.HTML_CONTENT]: SCHEMA_TYPE.STRING,
  }

  /** The types that do not become a path: the driver stamps them or writes nothing. */
  private static readonly SKIPPED: ReadonlySet<string> = new Set([
    FIELD_TYPE.IDENTIFIER,
    FIELD_TYPE.CREATED_AT,
    FIELD_TYPE.UPDATED_AT,
    FIELD_TYPE.HTML_CONTENT,
  ])

  /**
   * A copy of the table with ALL fields `required: false`: the
   * auto-save draft, which persists partial filling without the validator's
   * requiredness. The original table keeps generating the schema with the real `required`.
   * The `updatedAt` at epoch zero is the sentinel `RowRepository` recognizes:
   * the draft has its own entry in the stores cache.
   */
  static draft<
    T extends {
      updatedAt?: Date | string | null
      _schema: TableSchema
      groups?: GroupConfiguration[]
    },
  >(table: T): T {
    return {
      ...table,
      updatedAt: new Date(0),
      _schema: TableSchemas.relaxed(table._schema),
      groups: table.groups?.map((group) => ({
        ...group,
        fields: (group.fields ?? []).map((field) => ({
          ...field,
          required: false,
        })),
        _schema: TableSchemas.relaxed(group._schema),
      })),
    }
  }

  private static isEmbedded(
    entry: Schema | EmbeddedSchema,
  ): entry is EmbeddedSchema {
    return entry.type === 'Embedded'
  }

  /** A copy of the schema (and of the embedded ones) with every `required` set to `false`. */
  private static relaxed(schema: TableSchema): TableSchema {
    const copy: TableSchema = {}
    for (const [key, value] of Object.entries(schema ?? {})) {
      if (!Array.isArray(value)) {
        copy[key] = { ...value, required: false }
        continue
      }
      const entries: Array<Schema | EmbeddedSchema> = value
      const embedded = entries.filter((entry) => TableSchemas.isEmbedded(entry))
      if (embedded.length > 0) {
        copy[key] = embedded.map((entry) => ({
          ...entry,
          required: false,
          schema: TableSchemas.relaxed(entry.schema),
        }))
        continue
      }
      copy[key] = entries
        .filter((entry): entry is Schema => !TableSchemas.isEmbedded(entry))
        .map((entry) => ({ ...entry, required: false }))
    }
    return copy
  }

  static of(fields: Field[], groups?: GroupConfiguration[]): TableSchema {
    const schema: TableSchema = {}

    for (const field of fields) {
      if (TableSchemas.SKIPPED.has(field.type)) continue
      // `Object.assign` let two fields with the same slug collide
      // silently, and the last one won -- a schema path simply vanished.
      if (field.slug in schema) {
        throw new Error(
          `Slug de campo duplicado na tabela: "${field.slug}". Dois campos nao podem gravar no mesmo path.`,
        )
      }
      Object.assign(schema, TableSchemas.fragment(field, groups))
    }

    return schema
  }

  // Schema of the RELATIONSHIP path per role. OWNS_FK writes a single FK in its own row
  // (native populate). REVERSE/PIVOT (and the legacy fallback) declare a transient
  // array: empty on disk, filled only by the hydrate on read. The role is
  // derived from the `field.relationship` itself (without a DB lookup).
  private static relationship(field: Field): Record<string, Schema | Schema[]> {
    const type = TableSchemas.FIELD_TYPE_MAPPER[field.type]
    const ref = field.relationship?.table?._id?.toString()
    const role = RelationshipStorage.roleOfField(field)

    if (role === RELATIONSHIP_STORAGE.OWNS_FK) {
      return { [field.slug]: { type, required: false, ref } }
    }

    return { [field.slug]: [{ type, required: false, ref }] }
  }

  /** The embedded of the field's group: the group's `_schema`, `{}` without a group. */
  private static embedded(
    field: Field,
    groups?: GroupConfiguration[],
  ): Record<string, EmbeddedSchema[]> {
    const groupSlug = field.group?.slug
    const group = groups?.find((g) => g.slug === groupSlug)
    return {
      [field.slug]: [
        {
          type: 'Embedded',
          schema: group?._schema || {},
          required: Boolean(field.required),
        },
      ],
    }
  }

  /**
   * `_schema` fragment per field type, as thunks: only the current field type's
   * one runs. Total over `FIELD_TYPE`: a new type in the enum breaks the
   * compilation here instead of silently falling into a fallback.
   */
  private static fragment(
    field: Field,
    groups?: GroupConfiguration[],
  ): TableSchema {
    const type = TableSchemas.FIELD_TYPE_MAPPER[field.type]
    const required = Boolean(field.required)

    const single = (extra: Partial<Schema> = {}): Record<string, Schema> => ({
      [field.slug]: { type, required, ...extra },
    })
    const list = (extra: Partial<Schema> = {}): Record<string, Schema[]> => ({
      [field.slug]: [{ type, required, ...extra }],
    })
    /** REACTION/EVALUATION have their own endpoint: the `required` does not belong to the payload. */
    const optionalList = (ref: string): Record<string, Schema[]> => ({
      [field.slug]: [{ type, required: false, ref }],
    })

    const BY_TYPE: {
      [K in ValueOf<typeof FIELD_TYPE>]: () => SchemaFragmentFor<K>
    } = {
      [FIELD_TYPE.TEXT_SHORT]: () => single(),
      [FIELD_TYPE.TEXT_LONG]: () => single(),
      [FIELD_TYPE.DATE]: () => single(),
      [FIELD_TYPE.DROPDOWN]: () => list(),
      [FIELD_TYPE.CATEGORY]: () => list(),
      [FIELD_TYPE.FILE]: () => list({ ref: 'Storage' }),
      [FIELD_TYPE.USER]: () => list({ ref: 'User' }),
      [FIELD_TYPE.USER_GROUP]: () => list({ ref: 'UserGroup' }),

      [FIELD_TYPE.EVALUATION]: () => optionalList('Evaluation'),
      [FIELD_TYPE.REACTION]: () => optionalList('Reaction'),

      // RELATIONSHIP does not use `required` in the schema: the per-endpoint requiredness
      // is enforced in the use-case through RowPayloadValidator. The path shape depends
      // on the storage role (single FK for OWNS_FK; transient array for REVERSE/PIVOT).
      [FIELD_TYPE.RELATIONSHIP]: () => TableSchemas.relationship(field),
      [FIELD_TYPE.FIELD_GROUP]: () => TableSchemas.embedded(field, groups),

      // NATIVE
      [FIELD_TYPE.CREATOR]: () => single({ ref: 'User' }),
      [FIELD_TYPE.UPDATER]: () => single({ ref: 'User' }),
      [FIELD_TYPE.STATUS]: () => single({ default: 'published' }),
      [FIELD_TYPE.TRASHED_AT]: () => single({ default: null }),

      // `of` skips the four below; the entries exist so the map is total.
      [FIELD_TYPE.IDENTIFIER]: () => single(),
      [FIELD_TYPE.CREATED_AT]: () => single(),
      [FIELD_TYPE.UPDATED_AT]: () => single(),
      [FIELD_TYPE.HTML_CONTENT]: () => ({}),
    }

    // `field.type` comes from the database: the map is total over the enum, the data is not.
    const fragment = BY_TYPE[field.type]
    if (!fragment)
      throw new Error(
        `Campo "${field.slug}": tipo desconhecido "${field.type}".`,
      )

    return fragment()
  }
}

/**
 * Where the native fields (Creator, Created at, Modified at...) go in the
 * table's display orders (`fieldOrderList/Form/Filter/Detail`): **after**
 * the user's fields. The table was born with the native ones in front, and each new
 * field went in at the end, after them. A pure rule: the migration that fixes the
 * existing tables (75) runs outside the container.
 */
export class FieldOrder {
  /**
   * `id` goes in right after the user's last field -- before the native ones that
   * come next. Without a user field, it goes in front. Already present, the order
   * stays as is.
   */
  static insertBeforeNatives(
    order: string[],
    id: string,
    isNative: (fieldId: string) => boolean,
  ): string[] {
    if (order.includes(id)) return order

    let lastUser = -1
    order.forEach((fieldId, index) => {
      if (!isNative(fieldId)) lastUser = index
    })

    const next = [...order]
    next.splice(lastUser + 1, 0, id)
    return next
  }

  /**
   * The native fields to the end, **only** when the order is still the factory one: every
   * native field before every user field. An order someone arranged by hand
   * (a native one in the middle) stays as is: returns `null`.
   */
  static nativesLast(
    order: string[],
    isNative: (fieldId: string) => boolean,
  ): string[] | null {
    const natives = order.filter((fieldId) => isNative(fieldId))
    const users = order.filter((fieldId) => !isNative(fieldId))
    if (natives.length === 0 || users.length === 0) return null

    const lastNative = order.findLastIndex((fieldId) => isNative(fieldId))
    const firstUser = order.findIndex((fieldId) => !isNative(fieldId))
    if (lastNative > firstUser) return null

    return [...users, ...natives]
  }
}
