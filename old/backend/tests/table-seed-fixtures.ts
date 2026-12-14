import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  TABLE_STYLE,
  TABLE_TYPE,
  TablePresets,
  TableSchemas,
  FieldPresets,
} from '@lowcodejs/shared'
import type {
  FieldCreatePayload,
  Field,
  GroupConfiguration,
  Table,
  TablePermissions,
  TableSchema,
  Merge,
  QueryFilter,
  RowWriteDocument,
  TableModelPayload,
  ValueOf,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import type { Document } from 'mongodb'
import supertest from 'supertest'
import { expect } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type {
  RowRepository,
  RowSort,
  RowTable,
} from '#repositories/row/row.repository'
import { kernel } from '#start/kernel'
import type { IsolatedWorkspace } from '#tests/auth-fixtures'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  grantBinding,
} from '#tests/auth-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

/**
 * The registered row repository, from the kernel container, resolved **at
 * call time** and never on import: the spec imports this helper before the
 * kernel registers the dependencies.
 */
export function rowRepository(): RowRepository {
  return getInstanceByToken<RowRepository>(RowMongoRepository)
}

/** The field may be born in the trash — it is what the restore spec needs. */
export type SeedFieldPayload = Merge<
  FieldCreatePayload,
  { trashed?: boolean; trashedAt?: Date | null }
>

/**
 * The minimal field payload: everything off, no format, no group. It was the
 * same block repeated in the row specs.
 */
export function fieldPayload(
  overrides: Partial<SeedFieldPayload> = {},
): SeedFieldPayload {
  return {
    category: [],
    dropdown: [],
    defaultValue: null,
    showInFilter: false,
    permissions: FieldPresets.permissions(true, true, true),
    format: null,
    group: null,
    multiple: false,
    required: false,
    relationship: null,
    name: 'Name',
    slug: 'name',
    type: FIELD_TYPE.TEXT_SHORT,
    widthInForm: null,
    widthInList: null,
    widthInDetail: null,
    ...overrides,
  }
}

type TablePayloadOptions = {
  owner: string
  slug?: string
  name?: string
  description?: string
  /** Overrides the RESTRICTED preset — it is what a public route spec needs. */
  permissions?: TableModelPayload['permissions']
  /** Table guests (`{ user, profile }`), for the profile specs. */
  members?: TableModelPayload['members']
  /** Server script, for the spec that checks who can read it. */
  beforeSaveCode?: string | null
  /**
   * The table view. It matters to whoever tests Kanban: the listing
   * use-case ignores pagination when the style is KANBAN, and a fixture in LIST
   * would exercise the other path without saying so.
   */
  style?: TableModelPayload['style']
  /** `FIELD_GROUP` for a group's inner table. Default: TABLE. */
  type?: TableModelPayload['type']
  /** The already built groups; they go into `_schema` and `table.groups`. */
  groups?: GroupConfiguration[]
  /**
   * Paths added to `_schema` after the build. It is what the trash specs
   * use to declare `trashedAt` — the builder only generates it from a
   * TRASHED_AT native field, which these fixtures do not create.
   */
  schemaExtras?: TableSchema
  /** Shortcut of the trash `schemaExtras`: declares the `trashedAt` path. */
  withTrash?: boolean
}

type SeedTableOptions = Merge<
  TablePayloadOptions,
  {
    /** The table fields, in order. Default: one TEXT_SHORT `name`. */
    fields?: Array<SeedFieldPayload>
    /** Creates the table already in the trash. */
    trashed?: boolean
  }
>

const TRASHED_AT_PATH: TableSchema = {
  trashedAt: { type: 'Date', required: false, default: null },
}

/**
 * The table document `seedTable` writes, from the already persisted
 * fields. Exported for the spec that creates the table on the side (with
 * `stores.tables.create`) and only wants to swap one key.
 *
 * The `_schema` comes from TableSchemaBuilder with the already persisted fields, and not
 * from the payloads: it is the real `_id` the builder needs for the relationship
 * paths.
 */
export function tablePayload(
  options: Merge<TablePayloadOptions, { fields: Field[] }>,
): TableModelPayload {
  const built = TableSchemas.of(options.fields, options.groups)

  return {
    owner: options.owner,
    ...(options.members && { members: options.members }),
    fieldOrderForm: [],
    fieldOrderList: [],
    style: options.style ?? TABLE_STYLE.LIST,
    name: options.name ?? 'Products',
    slug: options.slug ?? 'products',
    fields: options.fields.map((field) => field._id.toString()),
    _schema: {
      ...built,
      ...(options.withTrash && TRASHED_AT_PATH),
      ...options.schemaExtras,
    },
    description: options.description ?? 'Products table',
    logo: null,
    ...(options.permissions && { permissions: options.permissions }),
    ...(options.groups && { groups: options.groups }),
    methods: {
      beforeSave: { code: options.beforeSaveCode ?? null },
      afterSave: { code: null },
      onLoad: { code: null },
    },
    type: options.type ?? TABLE_TYPE.TABLE,
  }
}

/**
 * Creates the fields and the dynamic table almost every row spec needs before
 * hitting the endpoint.
 */
export async function seedTable(options: SeedTableOptions): Promise<{
  table: Table
  fields: Array<Field>
}> {
  const payloads = options.fields ?? [fieldPayload()]
  const fields: Array<Field> = []
  for (const payload of payloads) {
    fields.push(await stores.fields.create(payload))
  }

  const table = await stores.tables.create({
    ...tablePayload({ ...options, fields }),
    ...(options.trashed && { trashed: true, trashedAt: new Date() }),
  })

  return { table, fields }
}

/**
 * The "My Field / My Table / my-table / My description" table of the
 * `features/table` specs. `overrides` swaps what the case needs (name, trash).
 */
export async function seedSampleTable(
  owner: string,
  overrides: Partial<SeedTableOptions> = {},
): Promise<{ table: Table; fields: Array<Field> }> {
  return seedTable({
    owner,
    fields: [fieldPayload({ name: 'My Field', slug: 'my-field' })],
    name: 'My Table',
    slug: 'my-table',
    description: 'My description',
    ...overrides,
  })
}

/**
 * A table with a multiple FIELD_GROUP field: the group's inner table, the
 * `GroupConfiguration` and the parent table with `_schema`/`groups` rebuilt.
 *
 * The group field goes in **after** `fields`, with the group's `slug`/`name`;
 * `group.fieldOverrides` changes the rest of it (the forum hides it in the listing).
 * The returned table is reread after the update.
 */
export async function seedTableWithGroup(
  options: Merge<
    Omit<SeedTableOptions, 'groups'>,
    {
      group: {
        slug: string
        name: string
        fields: Array<SeedFieldPayload>
        fieldOverrides?: Partial<SeedFieldPayload>
      }
    }
  >,
): Promise<{
  table: Table
  fields: Array<Field>
  inner: Array<Field>
  group: GroupConfiguration
}> {
  const inner: Array<Field> = []
  for (const payload of options.group.fields) {
    inner.push(await stores.fields.create(payload))
  }

  const groupTable = await stores.tables.create({
    owner: options.owner,
    name: options.group.name,
    slug: options.group.slug,
    description: '',
    logo: null,
    type: TABLE_TYPE.FIELD_GROUP,
    style: TABLE_STYLE.LIST,
    fields: inner.map((field) => field._id),
    fieldOrderForm: [],
    fieldOrderList: [],
    _schema: TableSchemas.of(inner),
    methods: {
      beforeSave: { code: null },
      afterSave: { code: null },
      onLoad: { code: null },
    },
  })
  const group: GroupConfiguration = {
    _id: groupTable._id.toString(),
    slug: options.group.slug,
    name: options.group.name,
    fields: inner,
    _schema: TableSchemas.of(inner),
  }

  const seeded = await seedTable({
    ...options,
    fields: [
      ...(options.fields ?? [fieldPayload()]),
      fieldPayload({
        name: options.group.name,
        slug: options.group.slug,
        type: FIELD_TYPE.FIELD_GROUP,
        multiple: true,
        group: { _id: groupTable._id.toString(), slug: options.group.slug },
        ...options.group.fieldOverrides,
      }),
    ],
  })
  await stores.tables.collection().updateOne(
    { _id: seeded.table._id },
    {
      $set: {
        _schema: TableSchemas.of(seeded.fields, [group]),
        groups: [group],
      },
    },
  )
  const table = await orFail(stores.tables.read({ _id: seeded.table._id }))

  return { table, fields: seeded.fields, inner, group }
}

/**
 * The same set as the forum template: the use-case resolves each slot by
 * slug and falls back to the first field of the type when one is missing — without `reacoes`, for
 * example, the reactions' `'[]'` would end up in `texto`.
 */
const FORUM_MESSAGE_FIELDS = [
  ['Mensagem Id', 'mensagem-id', FIELD_TYPE.TEXT_SHORT],
  ['Texto', 'texto', FIELD_TYPE.TEXT_LONG],
  ['Autor', 'autor', FIELD_TYPE.USER],
  ['Data', 'data', FIELD_TYPE.DATE],
  ['Anexos', 'anexos', FIELD_TYPE.FILE],
  ['Mencoes', 'mencoes', FIELD_TYPE.USER],
  ['Mencoes emails', 'mencoes-emails', FIELD_TYPE.TEXT_LONG],
  ['Mencoes notificadas', 'mencoes-notificadas', FIELD_TYPE.TEXT_LONG],
  ['Mencoes visualizadas', 'mencoes-visualizadas', FIELD_TYPE.USER],
  ['Resposta', 'resposta', FIELD_TYPE.TEXT_SHORT],
  ['Reacoes', 'reacoes', FIELD_TYPE.TEXT_LONG],
] as const

/**
 * The forum channel of the message and mention specs: the `canais` table in
 * FORUM with the `mensagens` group, and a `Geral` channel created through the route by the
 * MASTER the fixture authenticates.
 */
export async function seedForumTable(
  options: {
    /** With `membros`, the channel is closed: only the creator and members see it. */
    members?: boolean
    /** A channel field hidden in the `detail` context, with the written value. */
    hiddenSecret?: boolean
    /** The group that gets VIEW_TABLE/VIEW_ROW on the forum table. */
    viewerGroupId?: string
    /** What `viewerGroupId` gets instead of VIEW_TABLE/VIEW_ROW. */
    viewerPermissions?: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>
    /** As in the forum template: the `mensagens` group does not show in the listing. */
    messagesHiddenInList?: boolean
  } = {},
): Promise<{
  cookies: string[]
  userId: string
  table: Table
  rowId: string
}> {
  const { cookies, user } = await createAuthenticatedUser()

  const channelFields: Array<SeedFieldPayload> = []
  if (options.members) {
    channelFields.push(
      fieldPayload({
        name: 'Membros',
        slug: 'membros',
        type: FIELD_TYPE.USER,
        multiple: true,
      }),
    )
  }
  if (options.hiddenSecret) {
    channelFields.push(
      fieldPayload({
        name: 'Segredo',
        slug: 'segredo',
        permissions: FieldPresets.permissions(true, true, false),
      }),
    )
  }

  let permissions: TablePermissions | undefined
  if (options.viewerGroupId) {
    permissions = grantBinding(
      { kind: PERMISSION_TARGET.GROUP, group: options.viewerGroupId },
      options.viewerPermissions ?? [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ],
    )
  }

  let fieldOverrides: Partial<SeedFieldPayload> = {}
  if (options.messagesHiddenInList) {
    fieldOverrides = {
      permissions: FieldPresets.permissions(false, false, true),
    }
  }

  const { table } = await seedTableWithGroup({
    owner: user._id,
    slug: 'canais',
    style: TABLE_STYLE.FORUM,
    permissions,
    fields: [fieldPayload({ name: 'Nome', slug: 'nome' }), ...channelFields],
    group: {
      slug: 'mensagens',
      name: 'Mensagens',
      fields: FORUM_MESSAGE_FIELDS.map(([name, slug, type]) =>
        fieldPayload({ name, slug, type }),
      ),
      fieldOverrides,
    },
  })

  const channel = await supertest(kernel.server)
    .post('/tables/canais/rows')
    .set('Cookie', cookies)
    .send({ nome: 'Geral', ...(options.hiddenSecret && { segredo: 'x' }) })
  expect(channel.statusCode).toBe(201)

  return {
    cookies,
    userId: user._id,
    table,
    rowId: String(channel.body._id),
  }
}

/**
 * A row the actor cannot read (`_standards/backend.md` §4.6): the private channel
 * of `seedForumTable`, with `outsider` holding `actions` on the table but outside
 * the channel. Every row route must answer it as a missing row (404
 * ROW_NOT_FOUND), before any 403/409 that would confirm it exists.
 */
export async function seedUnreadableRow(
  actions: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
): Promise<{
  owner: string[]
  outsider: string[]
  table: Table
  rowId: string
}> {
  const permissions = [
    TABLE_PERMISSION.VIEW_TABLE,
    TABLE_PERMISSION.VIEW_ROW,
    ...actions,
  ]
  const outsider = await createAuthenticatedUserInGroup({
    groupSlug: 'fora-do-canal',
    groupName: 'Fora do canal',
    permissionSlugs: permissions,
  })
  const { cookies, table, rowId } = await seedForumTable({
    members: true,
    viewerGroupId: outsider.groupId,
    viewerPermissions: permissions,
  })
  return { owner: cookies, outsider: outsider.cookies, table, rowId }
}

/** The RESTRICTED preset with the requested actions open to everyone (PUBLIC). */
export function publicPermissions(
  ...actions: Array<ValueOf<typeof TABLE_PERMISSION>>
): TablePermissions {
  return {
    ...TablePresets.defaultPermissions(null),
    ...grantBinding({ kind: PERMISSION_TARGET.PUBLIC, group: null }, actions),
  }
}

/**
 * Opens the table actions to the installation group with slug `groupSlug`, over
 * its preset. A missing group becomes a GROUP binding without a group, as in the specs.
 */
export async function grantGroup(
  tableId: string,
  groupSlug: string,
  actions: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
): Promise<void> {
  const group = await TenantScope.runInInstallationScope(() =>
    stores.userGroups.collection().findOne({ slug: groupSlug }),
  )
  const groupId = group?._id.toString() ?? null
  const permissions = {
    ...TablePresets.defaultPermissions(groupId),
    ...grantBinding({ kind: PERMISSION_TARGET.GROUP, group: groupId }, actions),
  }
  await stores.tables
    .collection()
    .updateOne({ _id: tableId }, { $set: { permissions } })
}

/** A relationship end, in the route body format. */
export type RelationshipEndpoint = {
  table: { _id: string; slug: string }
  field: { _id: string; slug: string }
  visible: boolean
  label: string
}

/** The end of a seeded table field, with the slug as the `label`. */
export function relationshipEndpoint(
  seeded: { table: Table; fields: Array<Field> },
  fieldSlug: string,
): RelationshipEndpoint {
  const field = seeded.fields.find((item) => item.slug === fieldSlug)
  if (!field) throw new Error(`campo ${fieldSlug} nao semeado`)
  return {
    table: { _id: String(seeded.table._id), slug: seeded.table.slug },
    field: { _id: String(field._id), slug: fieldSlug },
    visible: true,
    label: fieldSlug,
  }
}

/**
 * A minimal table of another owner with a link field, for the relationship access
 * specs. `permissions: null` (the default) leaves every action without a
 * binding, and the absence of a binding denies; passing an explicit `permissions: undefined`
 * falls into the model preset.
 */
export async function seedEndpointTable(options: {
  name: string
  slug: string
  ownerId: string
  multiple?: boolean
  permissions?: TablePermissions | null
  fieldType?: ValueOf<typeof FIELD_TYPE>
  fieldName?: string
  fieldSlug?: string
}): Promise<RelationshipEndpoint> {
  const field = await stores.fields.create({
    name: options.fieldName ?? 'Vínculo',
    slug: options.fieldSlug ?? `vinculo-${options.slug}`,
    type: options.fieldType ?? FIELD_TYPE.RELATIONSHIP,
    multiple: options.multiple ?? true,
  })

  let permissions = null
  if ('permissions' in options) permissions = options.permissions

  const table = await stores.tables.create({
    name: options.name,
    slug: options.slug,
    type: TABLE_TYPE.TABLE,
    style: TABLE_STYLE.LIST,
    owner: options.ownerId,
    permissions,
    fields: [field._id],
    fieldOrderList: [String(field._id)],
    fieldOrderForm: [String(field._id)],
    // Without `_schema` the table's RowStore is not built, and the spec that writes
    // a row on the side (`rowCollection`) fell into "Table schema not found".
    _schema: TableSchemas.of([field]),
  })

  return {
    table: { _id: String(table._id), slug: table.slug },
    field: { _id: String(field._id), slug: field.slug ?? '' },
    visible: true,
    label: options.name,
  }
}

/**
 * Completes a table created through the route (`createTableViaApi`) with a
 * RELATIONSHIP field `vinculo`, inside the workspace — creating the field through the API would require
 * the whole relationship flow, which is what those specs exercise.
 */
export async function addRelationshipField(
  target: IsolatedWorkspace,
  table: { _id: string; slug: string; name: string },
  options: { multiple: boolean },
): Promise<RelationshipEndpoint> {
  return TenantScope.runWithWorkspaceScope(target.workspace, async () => {
    const field = await stores.fields.create({
      name: 'Vínculo',
      slug: 'vinculo',
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: options.multiple,
    })

    await stores.tables
      .collection()
      .updateOne({ _id: table._id }, { $push: { fields: String(field._id) } })

    return {
      table: { _id: table._id, slug: table.slug },
      field: { _id: String(field._id), slug: 'vinculo' },
      visible: true,
      label: table.name,
    }
  })
}

/**
 * The records of a table read and written outside the API through the raw
 * intents of the `RowRepository` (`findPlain`, `insertManyRaw`, `count`,
 * `deleteOne`), in the database the test installation chose (Mongo or
 * Postgres). The names follow the client the specs already used; the compiled
 * store never leaves the repository. Reads come back as the driver
 * `Document`: the spec checks what was stored, path by path, without narrowing.
 */
export class TableRows {
  constructor(private readonly table: RowTable) {}

  async findOne(filter: QueryFilter): Promise<Document | null> {
    const [row] = await rowRepository().findPlain(this.table, {
      filter,
      limit: 1,
    })
    return row ?? null
  }

  find(
    filter: QueryFilter,
    options: { readonly sort?: RowSort } = {},
  ): { toArray: () => Promise<Document[]> } {
    return {
      toArray: () =>
        rowRepository().findPlain(this.table, { filter, sort: options.sort }),
    }
  }

  async insertOne(row: RowWriteDocument): Promise<{ insertedId: string }> {
    const [insertedId = ''] = await rowRepository().insertManyRaw(this.table, [
      row,
    ])
    return { insertedId }
  }

  async insertMany(rows: RowWriteDocument[]): Promise<string[]> {
    return rowRepository().insertManyRaw(this.table, rows)
  }

  countDocuments(filter: QueryFilter = {}): Promise<number> {
    return rowRepository().count(this.table, filter)
  }

  async deleteMany(filter: QueryFilter): Promise<void> {
    const rows = await this.find(filter).toArray()
    for (const row of rows) await rowRepository().deleteOne(this.table, row._id)
  }
}

/**
 * The records of a table (`TableRows`). Outside a request there is no plane in
 * the context — call it inside `runInInstallationScope`/`runWithWorkspaceScope`,
 * or let the e2e setup's `unfiltered` fallback resolve it, like the system
 * stores.
 */
export async function rowCollection(table: RowTable): Promise<TableRows> {
  await rowRepository().sync(table)
  return new TableRows(table)
}

/**
 * The MASTER's table with the `extra` field and an `itens` group whose
 * `segredo` subfield does not show in the detail. The actor belongs to a regular group with
 * UPDATE_ROW: reacts/rates and sees the row, but not the `segredo`.
 */
export async function seedHiddenGroupSubfield(
  extra: SeedFieldPayload,
): Promise<{
  master: Awaited<ReturnType<typeof createAuthenticatedUser>>
  actor: Awaited<ReturnType<typeof createAuthenticatedUserInGroup>>
}> {
  const master = await createAuthenticatedUser()
  const actor = await createAuthenticatedUserInGroup({
    groupSlug: 'registered',
    groupName: 'Registered',
    permissionSlugs: [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_FIELD,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
    ],
  })
  const registered = await stores.userGroups
    .collection()
    .findOne({ slug: 'registered' })
  const binding = {
    kind: PERMISSION_TARGET.GROUP,
    group: registered?._id.toString() ?? null,
  }

  await seedTableWithGroup({
    owner: master.user._id,
    slug: 'posts',
    permissions: {
      [TABLE_PERMISSION.VIEW_TABLE]: binding,
      [TABLE_PERMISSION.VIEW_ROW]: binding,
      [TABLE_PERMISSION.UPDATE_ROW]: binding,
    },
    fields: [extra],
    group: {
      slug: 'itens',
      name: 'Itens',
      fields: [
        fieldPayload({ name: 'Descrição', slug: 'descricao' }),
        fieldPayload({
          name: 'Segredo',
          slug: 'segredo',
          permissions: FieldPresets.permissions(true, true, false),
        }),
      ],
    },
  })
  return { master, actor }
}

/** What the `field/group` and `row/group` specs get from the fixture. */
export type GroupTableFixture = {
  cookies: string[]
  table: Table
  inner: Array<Field>
}

/**
 * The `<tableSlug>` table with the `titulo` field and the multiple `itens` group, owned
 * by a freshly authenticated MASTER. `inner` are the group's subfields (default:
 * one TEXT_SHORT `descricao`), with the rest of the payload the case needs (e.g.
 * `locked`, which the creation payload does not declare). `permissions` swaps the
 * table's (the 403 cases of whoever only sees). The specs of each `field/group` and
 * `row/group` action started from this same fixture.
 */
export async function seedGroupTable(
  tableSlug: string,
  inner: Array<Merge<Partial<SeedFieldPayload>, { locked?: boolean }>> = [
    { name: 'Descrição', slug: 'descricao' },
  ],
  permissions?: TablePermissions,
): Promise<GroupTableFixture> {
  const { cookies, user } = await createAuthenticatedUser()
  const seeded = await seedTableWithGroup({
    owner: user._id,
    slug: tableSlug,
    ...(permissions && { permissions }),
    fields: [fieldPayload({ name: 'Titulo', slug: 'titulo' })],
    group: {
      slug: 'itens',
      name: 'Itens',
      fields: inner.map((payload) => fieldPayload(payload)),
    },
  })
  return { cookies, table: seeded.table, inner: seeded.inner }
}

/**
 * `seedGroupTable('pedidos')` with `descricao` and `quantidade` in the group and a
 * `Pedido 1` row created through the route: the starting point of the group item
 * routes (`/tables/pedidos/rows/:rowId/groups/itens`). `items` are created through the
 * route, in order; `itemIds` returns their `_id`s. `permissions` swaps the
 * table's (403 of whoever only sees).
 */
export async function seedGroupRow(
  items: Array<{ descricao: string; quantidade?: string }> = [],
  permissions?: TablePermissions,
): Promise<
  Merge<
    GroupTableFixture,
    { rowId: string; base: string; itemIds: Array<string> }
  >
> {
  const fixture = await seedGroupTable(
    'pedidos',
    [
      { name: 'Descrição', slug: 'descricao' },
      { name: 'Quantidade', slug: 'quantidade' },
    ],
    permissions,
  )
  const created = await supertest(kernel.server)
    .post('/tables/pedidos/rows')
    .set('Cookie', fixture.cookies)
    .send({ titulo: 'Pedido 1' })
  expect(created.statusCode).toBe(201)
  const rowId = String(created.body._id)
  const base = `/tables/pedidos/rows/${rowId}/groups/itens`

  const itemIds: Array<string> = []
  for (const item of items) {
    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', fixture.cookies)
      .send(item)
    expect(response.statusCode).toBe(201)
    itemIds.push(String(response.body._id))
  }

  return { ...fixture, rowId, base, itemIds }
}

/**
 * The DOCUMENT table `artigos` with the CATEGORY field `categorias` (tree
 * A > A1, B). `overrides` changes the field (e.g. `locked`); `permissions` swaps
 * the table's (the 403 cases). The add and remove category specs
 * start from it.
 */
export async function seedCategoryTable(
  ownerId: string,
  overrides: Partial<SeedFieldPayload> = {},
  permissions?: TablePermissions,
): Promise<{
  field: Field
  table: Table
}> {
  const { table, fields } = await seedTable({
    owner: ownerId,
    style: TABLE_STYLE.DOCUMENT,
    name: 'Artigos',
    slug: 'artigos',
    description: 'Artigos',
    ...(permissions && { permissions }),
    fields: [
      fieldPayload({
        category: [
          {
            id: 'a',
            label: 'A',
            children: [{ id: 'a1', label: 'A1', children: [] }],
          },
          { id: 'b', label: 'B', children: [] },
        ],
        showInFilter: true,
        locked: false,
        allowCreateRelationshipRecords: false,
        multiple: true,
        name: 'Categorias',
        slug: 'categorias',
        type: FIELD_TYPE.CATEGORY,
        widthInForm: 50,
        widthInList: 10,
        ...overrides,
      }),
    ],
  })

  return { field: itemAt(fields, 0), table }
}

/**
 * The `products` table with a trash and the `titulo` field, owned by a MASTER, with
 * one row per title created through the route. The starting point of the bulk row
 * routes (trash, restore, removal, empty trash). `permissions`
 * swaps the table's (403 of whoever only sees).
 */
export async function seedTrashableRows(
  titles: Array<string> = ['A', 'B', 'C'],
  permissions?: TablePermissions,
): Promise<{ cookies: string[]; table: Table; ids: Array<string> }> {
  const { cookies, user } = await createAuthenticatedUser()
  const { table } = await seedTable({
    owner: user._id,
    fields: [fieldPayload({ name: 'Titulo', slug: 'titulo' })],
    withTrash: true,
    ...(permissions && { permissions }),
  })

  const ids: Array<string> = []
  for (const titulo of titles) {
    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ titulo })
    expect(created.statusCode).toBe(201)
    ids.push(String(created.body._id))
  }

  return { cookies, table, ids }
}

/** The `_id`s of the trashed rows, sorted. */
export async function trashedRowIds(table: Table): Promise<Array<string>> {
  const rows = await (
    await rowCollection(table)
  )
    .find({ trashedAt: { $ne: null } })
    .toArray()
  return rows.map((row) => String(row._id)).sort()
}

/**
 * The `products` table with `nome` and `email`, owned by a MASTER: the target of the CSV
 * import routes (template, upload and status).
 */
export async function seedCsvImportTable(): Promise<{
  cookies: string[]
  table: Table
}> {
  const { cookies, user } = await createAuthenticatedUser()
  const { table } = await seedTable({
    owner: user._id,
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({ name: 'E-mail', slug: 'email' }),
    ],
  })
  return { cookies, table }
}

/** Uploads a CSV through the import route and returns the enqueued `jobId`. */
export async function uploadCsvImport(
  cookies: string[],
  csv = 'nome,email\nAna,ana@x.com\n',
): Promise<string> {
  const response = await supertest(kernel.server)
    .post('/tables/products/rows/imports/csv')
    .set('Cookie', cookies)
    .set('Origin', 'http://localhost:5173')
    .attach('file', Buffer.from(csv), {
      filename: 'rows.csv',
      contentType: 'text/csv',
    })
  expect(response.statusCode).toBe(202)
  return String(response.body.jobId)
}

/**
 * Posts a message in the `rowId` channel of the `canais` forum (from `seedForumTable`)
 * and returns the written `mensagem-id`: the starting point of the edit and
 * delete message specs.
 */
export async function postForumMessage(
  cookies: string[],
  table: Table,
  rowId: string,
  text: string,
): Promise<string> {
  const posted = await supertest(kernel.server)
    .post(`/tables/${table.slug}/rows/${rowId}/forum/messages`)
    .set('Cookie', cookies)
    .send({ text })
  expect(posted.statusCode).toBe(200)
  const stored = await (await rowCollection(table)).findOne({ _id: rowId })
  const messages: Array<Record<string, unknown>> = stored?.mensagens ?? []
  const last = messages.at(-1)
  return String(last?.['mensagem-id'])
}

/**
 * The KANBAN board `quadro` with `titulo` and the `lista` list (A fazer, Fazendo):
 * the minimum the agent credential (`/tables/:slug/ai-access`) accepts.
 */
export async function seedKanbanTable(
  owner: string,
  slug = 'quadro',
): Promise<{ table: Table }> {
  const { table } = await seedTable({
    owner,
    slug,
    style: TABLE_STYLE.KANBAN,
    fields: [
      fieldPayload({ name: 'Título', slug: 'titulo' }),
      fieldPayload({
        name: 'Lista',
        slug: 'lista',
        type: FIELD_TYPE.DROPDOWN,
        dropdown: [
          { id: 'a-fazer', label: 'A fazer', color: '#3b82f6' },
          { id: 'fazendo', label: 'Fazendo', color: '#f59e0b' },
        ],
      }),
    ],
  })
  return { table }
}

/**
 * The `posts` table with a `field` field of the requested type (REACTION or EVALUATION)
 * and a row created through the route by the MASTER: the starting point of the
 * react and rate refusal cases. `permissions` swaps the table's (403).
 */
export async function seedScoredRow(
  type: ValueOf<typeof FIELD_TYPE>,
  permissions?: TablePermissions,
): Promise<{ cookies: string[]; rowId: string }> {
  const { cookies, user } = await createAuthenticatedUser()
  await seedTable({
    owner: user._id,
    slug: 'posts',
    name: 'Posts',
    fields: [fieldPayload({ name: 'Nota', slug: 'nota', type })],
    ...(permissions && { permissions }),
  })
  const created = await supertest(kernel.server)
    .post('/tables/posts/rows')
    .set('Cookie', cookies)
    .send({})
  expect(created.statusCode).toBe(201)
  return { cookies, rowId: String(created.body._id) }
}
