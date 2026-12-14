import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TablePresets,
} from '@lowcodejs/shared'
import type { TablePermissions, ValueOf } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { expect } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  type AuthenticatedUser,
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createTableViaApi,
  groupBinding,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import {
  ROW_GUARD_MANIFEST,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  MINIMAL_TABLE_PUT,
  type ProvisionedTable,
  provisionTable,
} from '#tests/table-api-fixtures'
import {
  addRelationshipField,
  fieldPayload,
  relationshipEndpoint,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * N:N relationships of the `relationship/relationships` specs: the N:N
 * link is the only one stored as a document (1:1 and 1:N live in the row FK), and it is
 * on it that list-by-side, unlink, reorder and update operate.
 */

/** What the workspace member needs to create both tables and the link. */
export const PIVOT_CAPABILITIES = [
  TABLE_PERMISSION.CREATE_TABLE,
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
  TABLE_PERMISSION.VIEW_ROW,
  TABLE_PERMISSION.UPDATE_ROW,
]

export type PivotRelationship = {
  workspace: IsolatedWorkspace
  tableSlug: string
  relationshipId: string
  linkId: string
}

/**
 * An N:N relationship (both sides `multiple`) with one link. N:N is the
 * only one that stores the link as a document; 1:1 and 1:N live in the row FK.
 */
export async function seedPivotRelationship(
  workspace: IsolatedWorkspace,
  name: string,
): Promise<PivotRelationship> {
  const first = await createTableViaApi(workspace, `${name} A`)
  const second = await createTableViaApi(workspace, `${name} B`)

  // The fields bound to the tables and the definition created through the route: it is what
  // materializes the pivot (in Postgres, a table with an FK to both sides —
  // a link there requires real records at both ends).
  const endpoint = {
    source: await addRelationshipField(workspace, first, { multiple: true }),
    target: await addRelationshipField(workspace, second, { multiple: true }),
  }

  const definition = await supertest(kernel.server)
    .post(`/tables/${first.slug}/relationships`)
    .set('Cookie', workspace.member.cookies)
    .set('x-workspace', workspace.workspace.slug)
    .send({ name, ...endpoint, onDelete: RELATIONSHIP_ON_DELETE.RESTRICT })
  expect(definition.statusCode).toBe(201)

  return TenantScope.runWithWorkspaceScope(workspace.workspace, async () => {
    const sourceId = new ObjectId()
    const targetId = new ObjectId()
    const sourceTable = await orFail(stores.tables.read({ _id: first._id }))
    const targetTable = await orFail(stores.tables.read({ _id: second._id }))
    await (
      await rowCollection(sourceTable)
    ).insertOne({ _id: sourceId.toString(), nome: 'a' })
    await (
      await rowCollection(targetTable)
    ).insertOne({ _id: targetId.toString(), nome: 'b' })

    const link = await stores.relationshipLinks.add({
      relationshipId: String(definition.body._id),
      sourceId: String(sourceId),
      targetId: String(targetId),
      order: 0,
      metadata: null,
    })

    return {
      workspace,
      tableSlug: first.slug,
      relationshipId: String(definition.body._id),
      linkId: String(link._id),
    }
  })
}

/**
 * Clientes x Tags N:N created through the route by the MASTER, the client `Ana` and two
 * tags (`vip`, `novo`) linked to her through the links route.
 */
export async function seedTaggedClient(): Promise<{
  cookies: string[]
  relationshipId: string
  clienteId: string
  tagIds: string[]
}> {
  const { cookies, user } = await createAuthenticatedUser()
  const customers = await seedTable({
    owner: user._id,
    slug: 'clientes',
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Tags',
        slug: 'tags',
        type: FIELD_TYPE.RELATIONSHIP,
        multiple: true,
      }),
    ],
  })
  const tags = await seedTable({
    owner: user._id,
    slug: 'tags',
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Clientes',
        slug: 'clientes',
        type: FIELD_TYPE.RELATIONSHIP,
        multiple: true,
      }),
    ],
  })
  const created = await supertest(kernel.server)
    .post('/tables/clientes/relationships')
    .set('Cookie', cookies)
    .send({
      name: 'Etiquetas',
      source: relationshipEndpoint(customers, 'tags'),
      target: relationshipEndpoint(tags, 'clientes'),
      onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
    })
  expect(created.statusCode).toBe(201)

  const customer = await supertest(kernel.server)
    .post('/tables/clientes/rows')
    .set('Cookie', cookies)
    .send({ nome: 'Ana' })
  expect(customer.statusCode).toBe(201)
  const tagIds: string[] = []
  for (const nameValue of ['vip', 'novo']) {
    const tag = await supertest(kernel.server)
      .post('/tables/tags/rows')
      .set('Cookie', cookies)
      .send({ nome: nameValue })
    expect(tag.statusCode).toBe(201)
    tagIds.push(String(tag.body._id))
  }
  for (const targetId of tagIds) {
    const linked = await supertest(kernel.server)
      .post(`/tables/clientes/relationships/${created.body._id}/links`)
      .set('Cookie', cookies)
      .send({
        side: 'source',
        recordId: customer.body._id,
        otherId: targetId,
      })
    expect(linked.statusCode).toBe(201)
  }
  return {
    cookies,
    relationshipId: String(created.body._id),
    clienteId: String(customer.body._id),
    tagIds,
  }
}

/**
 * The `_id`s of the links of the `seedTaggedClient` client, read through the listing
 * route: it is by them that the unlink and reorder specs assert what
 * was left after a refusal.
 */
export async function listedTagLinkIds(
  fixture: Pick<
    Awaited<ReturnType<typeof seedTaggedClient>>,
    'cookies' | 'relationshipId' | 'clienteId'
  >,
): Promise<Array<string>> {
  const listed = await supertest(kernel.server)
    .get(`/tables/clientes/relationships/${fixture.relationshipId}/links`)
    .query({
      side: 'source',
      recordId: fixture.clienteId,
      page: 1,
      perPage: 10,
    })
    .set('Cookie', fixture.cookies)
  expect(listed.statusCode).toBe(200)
  return listed.body.data.map((link: { _id: string }) => String(link._id))
}

/**
 * Swaps the permissions of the `seedTaggedClient` `clientes` table for the
 * reader's: the actor of the link 403 cases.
 */
export async function bindTagViewer(
  permissions: TablePermissions,
): Promise<void> {
  await stores.tables
    .collection()
    .updateOne({ slug: 'clientes' }, { $set: { permissions } })
}

export type RelateOptions = {
  name: string
  multiple?: boolean
  mirrorMultiple?: boolean
  onDelete?: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  required?: boolean
  max?: number
  /** The three views of the field; without this, the field route's ones. */
  permissions?: Record<string, unknown>
}

/**
 * A RELATIONSHIP field from `source` to `target` created through the field route, which
 * materializes the definition and the mirror. Returns the field slug and the
 * `relationshipId`.
 */
export async function relateTables(
  cookies: string[],
  source: Pick<ProvisionedTable, 'slug'>,
  target: Pick<ProvisionedTable, '_id' | 'slug' | 'nameId'>,
  options: RelateOptions,
): Promise<{ fieldId: string; fieldSlug: string; relId: string }> {
  const field = await addField(cookies, source.slug, {
    name: options.name,
    type: 'RELATIONSHIP',
    multiple: options.multiple ?? false,
    required: options.required ?? false,
    ...(options.permissions && { permissions: options.permissions }),
    relationship: {
      table: { _id: target._id, slug: target.slug },
      field: { _id: target.nameId, slug: 'nome' },
      order: 'asc',
      onDelete: options.onDelete ?? RELATIONSHIP_ON_DELETE.SET_NULL,
      mirror: { multiple: options.mirrorMultiple ?? true, visible: true },
      ...(options.max !== undefined && { max: options.max }),
    },
  })
  const shown = await supertest(kernel.server)
    .get(`/tables/${source.slug}/fields/${field._id}`)
    .set('Cookie', cookies)
  return {
    fieldId: field._id,
    fieldSlug: field.slug,
    relId: String(shown.body.relationship.relationshipId),
  }
}

export type AuthorsBooks = {
  autores: ProvisionedTable
  livros: ProvisionedTable
  relId: string
  /** Autor de L1. */
  A1: string
  A2: string
  /** A book with `autor: [A1]`. */
  L1: string
  /** A book without an author. */
  L2: string
}

/**
 * Autores (target) x Livros (`autor`, 1:N; the FK lives in Livros): the 1:N environment
 * of the API suite (REL-01).
 */
export async function provisionAuthorsBooks(
  cookies: string[],
  options: Partial<RelateOptions> = {},
): Promise<AuthorsBooks> {
  const autores = await provisionTable(cookies, 'Autores')
  const livros = await provisionTable(cookies, 'Livros')
  const { relId } = await relateTables(cookies, livros, autores, {
    name: 'Autor',
    ...options,
  })
  const A1 = await addRow(cookies, autores.slug, { nome: 'Autor 1' })
  const A2 = await addRow(cookies, autores.slug, { nome: 'Autor 2' })
  const L1 = await addRow(cookies, livros.slug, {
    nome: 'Livro 1',
    autor: [A1],
  })
  const L2 = await addRow(cookies, livros.slug, { nome: 'Livro 2' })
  return { autores, livros, relId, A1, A2, L1, L2 }
}

/**
 * An EDITOR account in Autores that only reads Livros: proves that linking and unlinking
 * check the write on the table that owns the FK, not only the route's.
 */
export async function editorOfAuthorsOnly(
  cookies: string[],
  env: AuthorsBooks,
): Promise<AuthenticatedUser> {
  const editor = await createAuthenticatedUserInGroup({
    groupSlug: 'editor-autores',
    groupName: 'Editor de autores',
    permissionSlugs: [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
    ],
    email: 'editor-autores@lowcodejs.test',
  })
  await stores.tables.collection().updateOne(
    { slug: env.autores.slug },
    {
      $set: {
        members: [{ user: editor.user._id, profile: TABLE_PROFILE.EDITOR }],
      },
    },
  )
  await supertest(kernel.server)
    .put(`/tables/${env.livros.slug}`)
    .set('Cookie', cookies)
    .send({
      name: 'Livros',
      ...MINIMAL_TABLE_PUT,
      permissions: {
        ...TablePresets.defaultPermissions(null),
        ...groupBinding(editor.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
        ]),
      },
    })
    .expect(200)
  return editor
}

export type CoursesStudents = {
  cursos: ProvisionedTable
  alunos: ProvisionedTable
  relId: string
  A1: string
  C1: string
  C2: string
  C3: string
}

/**
 * Alunos x Cursos N:N (`cursos` with a ceiling of 2 on the student side): the N:N environment
 * of the API suite (REL-02).
 */
export async function provisionCoursesStudents(
  cookies: string[],
  suffix = '',
): Promise<CoursesStudents> {
  const cursos = await provisionTable(cookies, `Cursos ${suffix}`.trim())
  const alunos = await provisionTable(cookies, `Alunos ${suffix}`.trim())
  const { relId } = await relateTables(cookies, alunos, cursos, {
    name: 'Cursos',
    multiple: true,
    max: 2,
  })
  const course = (nameItem: string): Promise<string> =>
    addRow(cookies, cursos.slug, { nome: nameItem })
  return {
    cursos,
    alunos,
    relId,
    A1: await addRow(cookies, alunos.slug, { nome: 'Aluno 1' }),
    C1: await course('Curso 1'),
    C2: await course('Curso 2'),
    C3: await course('Curso 3'),
  }
}

export type UnboundPair = {
  alunos: ProvisionedTable
  mentores: ProvisionedTable
  /** A loose RELATIONSHIP field `mentor` in Alunos. */
  mentor: string
  /** A loose RELATIONSHIP field `alunos` (multiple) in Mentores. */
  students: string
}

/**
 * Two tables with one RELATIONSHIP field each, without a definition
 * (`relationship: null`): the starting point of the definition created through the route
 * (REL-03).
 */
export async function provisionUnboundPair(
  cookies: string[],
  prefix: string,
): Promise<UnboundPair> {
  const alunos = await provisionTable(cookies, `${prefix} Alunos`)
  const mentores = await provisionTable(cookies, `${prefix} Mentores`)
  const mentor = await addField(cookies, alunos.slug, {
    name: 'Mentor',
    type: 'RELATIONSHIP',
    relationship: null,
  })
  const students = await addField(cookies, mentores.slug, {
    name: 'Alunos',
    type: 'RELATIONSHIP',
    multiple: true,
    relationship: null,
  })
  return { alunos, mentores, mentor: mentor._id, students: students._id }
}

/** The `POST /relationships` body between the ends of the pair, with `over` on top. */
export function definitionBody(
  pair: UnboundPair,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: 'Alunos ↔ Mentores',
    source: {
      table: { _id: pair.alunos._id, slug: 'x' },
      field: { _id: pair.mentor, slug: 'mentor' },
      visible: true,
      label: 'Mentor',
    },
    target: {
      table: { _id: pair.mentores._id, slug: pair.mentores.slug },
      field: { _id: pair.students, slug: 'alunos' },
      visible: true,
      label: 'Alunos',
    },
    onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
    ...over,
  }
}

/** Creates the pair's definition through the Alunos route and returns the `_id`. */
export async function bindPair(
  cookies: string[],
  pair: UnboundPair,
): Promise<string> {
  const created = await supertest(kernel.server)
    .post(`/tables/${pair.alunos.slug}/relationships`)
    .set('Cookie', cookies)
    .send(definitionBody(pair))
  expect(created.statusCode).toBe(201)
  return String(created.body._id)
}

/** The `relationship` written on the `fieldId` field of the `slug` table. */
export async function relationshipOf(
  cookies: string[],
  slug: string,
  fieldId: string,
): Promise<{
  relationshipId?: string | null
  side?: string | null
  onDelete?: string
}> {
  const shown = await supertest(kernel.server)
    .get(`/tables/${slug}/fields/${fieldId}`)
    .set('Cookie', cookies)
  return shown.body.relationship ?? {}
}

export type ParentChild = {
  pai: ProvisionedTable
  filho: ProvisionedTable
  relId: string
  P: string
  /** Filhos de P. */
  F1: string
  F2: string
}

/**
 * Pai x Filho 1:N (`pai` in Filho, with the requested onDelete) and two children of P:
 * the onDelete environment of the API suite (REL-04).
 */
export async function provisionParentChild(
  cookies: string[],
  onDelete: ValueOf<typeof RELATIONSHIP_ON_DELETE>,
  suffix = '',
): Promise<ParentChild> {
  const pai = await provisionTable(cookies, `Pai ${onDelete} ${suffix}`.trim())
  const filho = await provisionTable(
    cookies,
    `Filho ${onDelete} ${suffix}`.trim(),
  )
  const { relId } = await relateTables(cookies, filho, pai, {
    name: 'Pai',
    onDelete,
  })
  const P = await addRow(cookies, pai.slug, { nome: 'P' })
  return {
    pai,
    filho,
    relId,
    P,
    F1: await addRow(cookies, filho.slug, { nome: 'F1', pai: [P] }),
    F2: await addRow(cookies, filho.slug, { nome: 'F2', pai: [P] }),
  }
}

/** Sends the row to the trash through the route (deleting only works from the trash). */
export async function trashRow(
  cookies: string[],
  slug: string,
  id: string,
): Promise<void> {
  await supertest(kernel.server)
    .patch(`/tables/${slug}/rows/${id}/archive`)
    .set('Cookie', cookies)
    .expect(200)
}

/**
 * Binds the `core:row-access` guard to the table with no matrix: from then on
 * each actor reads only the rows they created, and the others are hidden
 * (`backend.md` §4.6). `cookies` is the table owner's.
 */
export async function hideRowsOfOthers(
  cookies: string[],
  tableId: string,
): Promise<void> {
  const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)
  const bound = await supertest(kernel.server)
    .patch(`/extensions/${extension._id}/bulk-table-settings`)
    .set('Cookie', cookies)
    .send({ tableSettings: { [tableId]: {} } })
  expect(bound.body).toMatchObject({ applied: 1, skipped: 0 })
}

/** Undoes `hideRowsOfOthers`: the reset of the table suite keeps extensions. */
export async function clearRowAccess(): Promise<void> {
  await TenantScope.runUnfilteredAcrossWorkspaces(() =>
    stores.extensionWorkspaceStates.collection().deleteMany({}),
  )
  await stores.extensions.collection().deleteMany({ extensionId: 'row-access' })
}
