import { randomUUID } from 'node:crypto'

import {
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TablePresets,
} from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import supertest from 'supertest'
import { expect } from 'vitest'

import { kernel } from '#start/kernel'
import {
  type AuthenticatedUser,
  createAuthenticatedUserInGroup,
  grantBinding,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * A table created through the route (`POST /tables`), and not seeded: it is born provisioned
 * as in production, with the `nome` field, the native ones, the preset and the data
 * collection. The cases ported from the API suite start from it.
 */

/** What the API returns in place of every password (`row-secrecy.service`). */
export const PASSWORD_MASK = '••••••••'

/** The minimum body `PUT /tables/:slug` requires besides the name. */
export const MINIMAL_TABLE_PUT = {
  description: null,
  logo: null,
  methods: {
    beforeSave: { code: null },
    afterSave: { code: null },
    onLoad: { code: null },
  },
}

export type ProvisionedTable = {
  _id: string
  slug: string
  /** `_id` of the `nome` field every new table brings. */
  nameId: string
  fieldOrderList: string[]
}

/**
 * Creates the `name` table through the route and, with `body`, applies a `PUT` on top
 * (permissions, members, rowSlugFieldId...).
 */
export async function provisionTable(
  cookies: string[],
  name: string,
  body: Record<string, unknown> = {},
): Promise<ProvisionedTable> {
  const created = await supertest(kernel.server)
    .post('/tables')
    .set('Cookie', cookies)
    .send({ name })
  expect(created.statusCode).toBe(201)
  const slug = String(created.body.slug)
  if (Object.keys(body).length > 0)
    await supertest(kernel.server)
      .put(`/tables/${slug}`)
      .set('Cookie', cookies)
      .send({ name, ...MINIMAL_TABLE_PUT, ...body })
      .expect(200)
  const show = await supertest(kernel.server)
    .get(`/tables/${slug}`)
    .set('Cookie', cookies)
  const fields: Array<{ _id: string; slug: string }> = show.body.fields
  return {
    _id: String(created.body._id),
    slug,
    nameId: String(fields.find((field) => field.slug === 'nome')?._id),
    fieldOrderList: show.body.fieldOrderList.map(String),
  }
}

/** Swaps the table scripts through the route; what does not come is left without code. */
export async function setTableScripts(
  cookies: string[],
  table: Pick<ProvisionedTable, 'slug'>,
  name: string,
  scripts: { beforeSave?: string; afterSave?: string; onLoad?: string },
): Promise<void> {
  await supertest(kernel.server)
    .put(`/tables/${table.slug}`)
    .set('Cookie', cookies)
    .send({
      name,
      ...MINIMAL_TABLE_PUT,
      methods: {
        beforeSave: { code: scripts.beforeSave ?? null },
        afterSave: { code: scripts.afterSave ?? null },
        onLoad: { code: scripts.onLoad ?? null },
      },
    })
    .expect(200)
}

/** Creates the row through the route and returns the `_id`. */
export async function addRow(
  cookies: string[],
  slug: string,
  data: Record<string, unknown>,
): Promise<string> {
  const created = await supertest(kernel.server)
    .post(`/tables/${slug}/rows`)
    .set('Cookie', cookies)
    .send(data)
  expect(created.statusCode).toBe(201)
  return String(created.body._id)
}

/** Creates the field through the route, with the three permissions public by default. */
export async function addField(
  cookies: string[],
  slug: string,
  body: Record<string, unknown>,
): Promise<Merge<Record<string, unknown>, { _id: string; slug: string }>> {
  const created = await supertest(kernel.server)
    .post(`/tables/${slug}/fields`)
    .set('Cookie', cookies)
    .send({ permissions: PUBLIC_FIELD_PERMISSIONS, ...body })
  expect(created.statusCode).toBe(201)
  return created.body
}

/** Creates the subfield of the `group` group through the route. */
export async function addGroupField(
  cookies: string[],
  slug: string,
  group: string,
  body: Record<string, unknown>,
): Promise<Merge<Record<string, unknown>, { _id: string; slug: string }>> {
  const created = await supertest(kernel.server)
    .post(`/tables/${slug}/groups/${group}/fields`)
    .set('Cookie', cookies)
    .send({ permissions: PUBLIC_FIELD_PERMISSIONS, ...body })
  expect(created.statusCode).toBe(201)
  return created.body
}

/**
 * A table with the multiple FIELD_GROUP `itens` and three subfields (required
 * descricao, integer qtd, password segredo); `sub` carries the `_id` of each one.
 */
export async function provisionGroupTable(
  cookies: string[],
  name: string,
): Promise<Merge<ProvisionedTable, { sub: ItemsGroup }>> {
  const table = await provisionTable(cookies, name)
  return { ...table, sub: await addItemsGroup(cookies, table.slug) }
}

export type ItemsGroup = { descricao: string; qtd: string; segredo: string }

/** The multiple FIELD_GROUP `itens` with the three subfields, on a ready table. */
export async function addItemsGroup(
  cookies: string[],
  slug: string,
): Promise<ItemsGroup> {
  await addField(cookies, slug, {
    name: 'Itens',
    type: 'FIELD_GROUP',
    multiple: true,
  })
  const description = await addGroupField(cookies, slug, 'itens', {
    name: 'Descricao',
    type: 'TEXT_SHORT',
    required: true,
  })
  const qtd = await addGroupField(cookies, slug, 'itens', {
    name: 'Qtd',
    type: 'TEXT_SHORT',
    format: 'INTEGER',
  })
  const segredo = await addGroupField(cookies, slug, 'itens', {
    name: 'Segredo',
    type: 'TEXT_SHORT',
    format: 'PASSWORD',
  })
  return {
    descricao: String(description._id),
    qtd: String(qtd._id),
    segredo: String(segredo._id),
  }
}

/**
 * The "Todos os Tipos" table: one field of each text format, a unique e-mail,
 * a password, single and multiple dropdowns, a user and the `itens` group with three
 * subfields. It is the API suite's T_ALL, without a relationship or an attachment.
 */
export async function provisionAllTypesTable(
  cookies: string[],
): Promise<ProvisionedTable> {
  const table = await provisionGroupTable(cookies, 'Todos os Tipos')
  for (const spec of [
    { name: 'Texto', type: 'TEXT_SHORT' },
    { name: 'Alfa', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
    { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
    { name: 'Decimal', type: 'TEXT_SHORT', format: 'DECIMAL' },
    { name: 'Url', type: 'TEXT_SHORT', format: 'URL' },
    {
      name: 'Email',
      type: 'TEXT_SHORT',
      format: 'EMAIL',
      validations: [{ rule: 'IS_UNIQUE', config: {} }],
    },
    { name: 'Senha', type: 'TEXT_SHORT', format: 'PASSWORD' },
    { name: 'Telefone', type: 'TEXT_SHORT', format: 'PHONE' },
    { name: 'Cnpj', type: 'TEXT_SHORT', format: 'CNPJ' },
    { name: 'Cpf', type: 'TEXT_SHORT', format: 'CPF' },
    {
      name: 'Cor',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'azul', label: 'Azul' },
        { id: 'verde', label: 'Verde' },
      ],
    },
    {
      name: 'Tags',
      type: 'DROPDOWN',
      multiple: true,
      dropdown: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
    },
    { name: 'Responsavel', type: 'USER' },
    { name: 'Data BR', type: 'DATE', format: 'dd/MM/yyyy' },
  ])
    await addField(cookies, table.slug, spec)
  return table
}

/** A valid row of the "Todos os Tipos" table, with `over` on top. */
export function allTypesRow(
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  const suffix = randomUUID().slice(0, 8)
  return {
    nome: `Linha ${suffix}`,
    texto: 'livre',
    alfa: 'abc123',
    inteiro: '42',
    decimal: '3.14',
    url: 'https://exemplo.com',
    email: `linha-${suffix}@teste.local`,
    senha: 's3gredo',
    telefone: '(91) 99999-0000',
    cnpj: '12.345.678/0001-95',
    cpf: '529.982.247-25',
    cor: ['azul'],
    tags: ['a', 'b'],
    itens: [{ descricao: 'item 1', qtd: '2', segredo: 'x' }],
    ...over,
  }
}

/** The keys the field `PUT` replaces (the whole body, not a patch). */
const FIELD_PUT_KEYS = [
  'name',
  'slug',
  'type',
  'required',
  'multiple',
  'showInFilter',
  'allowCustomDropdownOptions',
  'allowCreateRelationshipRecords',
  'fillWithCurrentUserWhenEmpty',
  'fillWithCurrentUserGroupsWhenEmpty',
  'format',
  'validations',
  'showInParentList',
  'visibleInParentList',
  'permissions',
  'widthInForm',
  'widthInList',
  'widthInDetail',
  'visibleChipsLimit',
  'tip',
  'htmlContent',
  'locked',
  'label',
  'defaultValue',
  'relationship',
  'dropdown',
  'category',
  'group',
]

/**
 * The field `PUT` body built from the read field, with `patch` on top: the
 * PUT is a replacement, and omitting a key sends it back to the default.
 */
export function fieldPutBody(
  field: Record<string, unknown>,
  patch: Record<string, unknown> = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  for (const key of FIELD_PUT_KEYS)
    if (field[key] !== undefined) body[key] = field[key]
  const validations = field.validations
  if (Array.isArray(validations))
    body.validations = validations.map(
      (validation: { rule: string; config?: unknown }) => ({
        rule: validation.rule,
        config: validation.config ?? {},
      }),
    )
  return { ...body, ...patch }
}

/** An account in its own `slug` group with the requested permissions. */
function groupMember(
  slug: string,
  permissionSlugs: string[],
): ReturnType<typeof createAuthenticatedUserInGroup> {
  return createAuthenticatedUserInGroup({
    groupSlug: slug,
    groupName: slug,
    permissionSlugs,
    email: `${slug}@lowcodejs.test`,
  })
}

export type ProfileActors = {
  viewer: AuthenticatedUser
  contributor: AuthenticatedUser
  editor: AuthenticatedUser
}

/**
 * A table with three members, one per profile (VIEWER, CONTRIBUTOR, EDITOR), each
 * one in a group with every row permission: what refuses is the profile, not
 * the group. It is the API suite's "Matriz".
 */
export async function provisionProfileTable(
  cookies: string[],
  name: string,
): Promise<Merge<ProvisionedTable, { actors: ProfileActors }>> {
  const table = await provisionTable(cookies, name)
  const rowPermissions = [
    TABLE_PERMISSION.VIEW_TABLE,
    TABLE_PERMISSION.VIEW_ROW,
    TABLE_PERMISSION.CREATE_ROW,
    TABLE_PERMISSION.UPDATE_ROW,
    TABLE_PERMISSION.REMOVE_ROW,
  ]
  const member = (profile: string): ReturnType<typeof groupMember> =>
    groupMember(`perfil-${profile}`, rowPermissions)
  const actors: ProfileActors = {
    viewer: await member('viewer'),
    contributor: await member('contributor'),
    editor: await member('editor'),
  }
  await stores.tables.collection().updateOne(
    { slug: table.slug },
    {
      $set: {
        members: [
          { user: actors.viewer.user._id, profile: TABLE_PROFILE.VIEWER },
          {
            user: actors.contributor.user._id,
            profile: TABLE_PROFILE.CONTRIBUTOR,
          },
          { user: actors.editor.user._id, profile: TABLE_PROFILE.EDITOR },
        ],
      },
    },
  )
  return { ...table, actors }
}

export type ItemsRow = {
  table: Merge<ProvisionedTable, { actors: ProfileActors }>
  rowId: string
  itemId: string
  /** `/tables/:slug/rows/:rowId/groups/itens` */
  base: string
}

/**
 * The owner's row with one item in `itens`, on a table with the three profiles: the
 * starting point of the API suite's group item cases (ROW-13).
 */
export async function provisionItemsRow(cookies: string[]): Promise<ItemsRow> {
  const table = await provisionProfileTable(cookies, 'Itens Perfis')
  await addItemsGroup(cookies, table.slug)
  const rowId = await addRow(cookies, table.slug, {
    nome: 'com itens',
    itens: [{ descricao: 'do dono', qtd: '1', segredo: 's3gredo' }],
  })
  const row = await supertest(kernel.server)
    .get(`/tables/${table.slug}/rows/${rowId}`)
    .set('Cookie', cookies)
  return {
    table,
    rowId,
    itemId: String(row.body.itens[0]._id),
    base: `/tables/${table.slug}/rows/${rowId}/groups/itens`,
  }
}

export type VisibilityTable = {
  slug: string
  /** The owner's row with `sigilo`, `interno` and `sem-perm` filled. */
  rowId: string
  /** In the group that sees `interno`; does not see `sigilo`. */
  custom: AuthenticatedUser
  /** Outside the `interno` group. */
  stranger: AuthenticatedUser
  /** An ADMIN member of the table: sees everything. */
  admin: AuthenticatedUser
}

/**
 * The API suite's visibility table (FLD-09), open to everyone: `sigilo`
 * is write-only (list and detail NOBODY), only the `custom` group sees `interno`
 * and nobody writes it, `sem-perm` is born without `permissions`, and the `oculto` group is
 * NOBODY in the three views.
 */
export async function provisionVisibilityTable(
  cookies: string[],
): Promise<VisibilityTable> {
  const table = await provisionTable(cookies, 'Visibilidade')
  const rowPermissions = [
    TABLE_PERMISSION.VIEW_TABLE,
    TABLE_PERMISSION.VIEW_FIELD,
    TABLE_PERMISSION.VIEW_ROW,
    TABLE_PERMISSION.CREATE_ROW,
    TABLE_PERMISSION.UPDATE_ROW,
    TABLE_PERMISSION.EXPORT_ROW_CSV,
  ]
  const member = (slug: string): ReturnType<typeof groupMember> =>
    groupMember(`vis-${slug}`, rowPermissions)
  const custom = await member('base')
  const stranger = await member('fora')
  const admin = await member('admin')
  const nobody = { kind: 'NOBODY', group: null }
  const base = { kind: 'GROUP', group: custom.groupId }
  await addField(cookies, table.slug, {
    name: 'Sigilo',
    type: 'TEXT_SHORT',
    permissions: {
      list: nobody,
      form: PUBLIC_FIELD_PERMISSIONS.form,
      detail: nobody,
    },
  })
  await addField(cookies, table.slug, {
    name: 'Interno',
    type: 'TEXT_SHORT',
    permissions: { list: base, form: nobody, detail: base },
  })
  await supertest(kernel.server)
    .post(`/tables/${table.slug}/fields`)
    .set('Cookie', cookies)
    .send({ name: 'Sem Perm', type: 'TEXT_SHORT' })
    .expect(201)
  await addField(cookies, table.slug, { name: 'Curtidas', type: 'REACTION' })
  await addField(cookies, table.slug, { name: 'Nota', type: 'EVALUATION' })
  await addField(cookies, table.slug, {
    name: 'Oculto',
    type: 'FIELD_GROUP',
    multiple: true,
    permissions: NOBODY_FIELD_PERMISSIONS,
  })
  await addGroupField(cookies, table.slug, 'oculto', {
    name: 'Nota Interna',
    type: 'TEXT_SHORT',
  })
  await supertest(kernel.server)
    .put(`/tables/${table.slug}`)
    .set('Cookie', cookies)
    .send({
      name: 'Visibilidade',
      ...MINIMAL_TABLE_PUT,
      permissions: {
        ...TablePresets.defaultPermissions(null),
        ...grantBinding(
          { kind: PERMISSION_TARGET.PUBLIC, group: null },
          rowPermissions,
        ),
      },
    })
    .expect(200)
  await stores.tables.collection().updateOne(
    { slug: table.slug },
    {
      $set: {
        members: [{ user: admin.user._id, profile: TABLE_PROFILE.ADMIN }],
      },
    },
  )
  const rowId = await addRow(cookies, table.slug, {
    nome: 'completa',
    sigilo: 's',
    interno: 'i',
    'sem-perm': 'v',
  })
  return { slug: table.slug, rowId, custom, stranger, admin }
}

/** The three views of the field open to everyone. */
export const PUBLIC_FIELD_PERMISSIONS = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

/** The three views of the field closed to everyone (the table owner still sees). */
export const NOBODY_FIELD_PERMISSIONS = {
  list: { kind: 'NOBODY', group: null },
  form: { kind: 'NOBODY', group: null },
  detail: { kind: 'NOBODY', group: null },
}
