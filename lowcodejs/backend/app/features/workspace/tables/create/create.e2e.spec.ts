import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  ensureTestWorkspace,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedSampleTable } from '#tests/table-seed-fixtures'

describe('E2E Table Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('POST /tables', () => {
    it('must create the table successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .send({
          name: 'My Table',
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('My Table')
      expect(response.body.slug).toBeDefined()
    })

    it('quando duas requisicoes simultaneas criam a mesma tabela, so uma cria e as outras recebem 409', async () => {
      const { cookies } = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/tables')
          .set('Cookie', cookies)
          .send({ name: 'Corrida' })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        await stores.tables.collection().countDocuments({ slug: 'corrida' }),
      ).toBe(1)
    })

    it('refuses the slug of a table of another plane in the same data database', async () => {
      // The installation and the workspace that shares its data database
      // (the default one) store the rows in the same collection, named by the
      // slug: the second table with the same slug would read the first one's rows.
      const { cookies } = await createAuthenticatedUser()
      const workspace = await ensureTestWorkspace()
      // The suite's installation database is one per worker, and the test
      // workspace's is `DB_DATA_DATABASE`: here both become the same, as in
      // the default workspace of production.
      await stores.workspaces
        .collection()
        .updateOne(
          { slug: workspace.slug },
          { $set: { dataDatabase: Database.requireDatabase().dataName } },
        )

      const first = await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .set('x-workspace', workspace.slug)
        .send({ name: 'Biblioteca' })
      expect(first.statusCode).toBe(201)

      const second = await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .send({ name: 'Biblioteca' })

      expect(second.statusCode).toBe(409)
      expect(second.body.code).toBe('TABLE_ALREADY_EXISTS')
    })

    it('must deny table creation to REGISTERED (403)', async () => {
      const { cookies } = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        // Registered has no CREATE_TABLE; it only views and creates rows.
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_FIELD,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
        ],
      })

      const response = await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .send({ name: 'Blocked Table' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })
  })
})

describe('E2E Table Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 TABLE_ALREADY_EXISTS for a slug in use and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'My Table' })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('TABLE_ALREADY_EXISTS')
    expect(response.body.errors).toHaveProperty('name')
    expect(await stores.tables.collection().countDocuments({})).toBe(1)
  })

  it('answers 422 VALIDATION_ERROR without a name and writes nothing', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('name')
    expect(await stores.tables.collection().countDocuments({})).toBe(0)
  })

  // A name that normalizes to an empty slug would break every /tables/:slug.
  it('answers 422 INVALID_TABLE_SLUG for a name with no slug and writes nothing', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: '___' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('INVALID_TABLE_SLUG')
    expect(await stores.tables.collection().countDocuments({})).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables')
      .send({ name: 'Anonima' })

    expect(response.statusCode).toBe(401)
  })

  it.each([
    ['nome acima de 40', { name: 'n'.repeat(41) }],
    ['nome com arroba', { name: 'Tabela@' }],
    ['nome com ponto', { name: 'Com.Ponto' }],
    ['estilo desconhecido', { name: 'Linha do tempo', style: 'TIMELINE' }],
  ])('answers 422 VALIDATION_ERROR for %s', async (_label, body) => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send(body)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(await stores.tables.collection().countDocuments({})).toBe(0)
  })

  it('answers 409 TABLE_ALREADY_EXISTS for the slug of a trashed table', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedSampleTable(user._id, { trashed: true })

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'My Table' })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('TABLE_ALREADY_EXISTS')
  })

  it.each(['Paginated', 'Empty Trash'])(
    'refuses the name %s, which collides with a route',
    async (name) => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .send({ name })

      expect([409, 422]).toContain(response.statusCode)
      expect(await stores.tables.collection().countDocuments({})).toBe(0)
    },
  )
})

describe('E2E Table Create shape', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('is born with the native fields, the nome field, the owner and the permissions preset', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const created = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Pedidos de Compra' })

    expect(created.statusCode).toBe(201)
    expect(created.body).toMatchObject({
      slug: 'pedidos-de-compra',
      style: 'LIST',
      type: 'TABLE',
    })
    expect(String(created.body.owner._id)).toBe(user._id)
    expect(
      created.body.members.map((member: { user: string; profile: string }) => ({
        user: String(member.user),
        profile: member.profile,
      })),
    ).toEqual([{ user: user._id, profile: 'OWNER' }])

    const show = await supertest(kernel.server)
      .get('/tables/pedidos-de-compra')
      .set('Cookie', cookies)
    const fields: Array<{
      _id: string
      slug: string
      type: string
      required: boolean
    }> = show.body.fields
    for (const slug of [
      '_id',
      'creator',
      'createdAt',
      'updatedAt',
      'updater',
      'status',
      'trashedAt',
      'nome',
    ])
      expect(fields.map((field) => field.slug)).toContain(slug)
    expect(fields.find((field) => field.slug === 'nome')).toMatchObject({
      type: 'TEXT_SHORT',
      required: true,
    })
    const ids = fields.map((field) => field._id).sort()
    for (const key of [
      'fieldOrderList',
      'fieldOrderForm',
      'fieldOrderFilter',
      'fieldOrderDetail',
    ])
      expect(
        show.body[key].map((id: unknown) => String(id)).sort(),
        key,
      ).toEqual(ids)
    const permissions: Record<string, { kind: string }> = show.body.permissions
    expect(permissions.VIEW_TABLE?.kind).toBe('GROUP')
    expect(permissions.VIEW_ROW?.kind).toBe('GROUP')
    // Downloading CSV is born equal to VIEW_ROW (decision #63).
    expect(permissions.EXPORT_ROW_CSV?.kind).toBe('GROUP')
    for (const [action, binding] of Object.entries(permissions))
      if (!['VIEW_TABLE', 'VIEW_ROW', 'EXPORT_ROW_CSV'].includes(action))
        expect(binding.kind, action).toBe('NOBODY')
  })

  it('normaliza o slug explicito', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Com Slug', slug: 'Meu Slug Custom!' })

    expect(response.statusCode).toBe(201)
    expect(response.body.slug).toBe('meu-slug-custom')
  })

  it.each([
    'LIST',
    'GALLERY',
    'DOCUMENT',
    'CARD',
    'MOSAIC',
    'KANBAN',
    'FORUM',
    'CALENDAR',
    'GANTT',
  ])('accepts and writes the style %s', async (style) => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: `Estilo ${style}`, style })

    expect(response.statusCode).toBe(201)
    const show = await supertest(kernel.server)
      .get(`/tables/${response.body.slug}`)
      .set('Cookie', cookies)
    expect(show.body.style).toBe(style)
  })

  it('whoever has CREATE_TABLE without being MASTER creates and becomes the owner', async () => {
    await createAuthenticatedUser()
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'MANAGER_TABELAS',
      groupName: 'Manager tabelas',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
      ],
    })

    const response = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', manager.cookies)
      .send({ name: 'Do Manager' })

    expect(response.statusCode).toBe(201)
    expect(String(response.body.owner._id)).toBe(manager.user._id)
  })
})
