import { TABLE_PERMISSION, TABLE_STYLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedKanbanTable, seedTable } from '#tests/table-seed-fixtures'

describe('E2E AI Access Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  describe('POST /tables/:slug/ai-access', () => {
    it('generates the credential and returns the secret only once', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', cookies)
        .send({ label: 'Claude no board', expiresInDays: 30 })

      expect(response.statusCode).toBe(201)
      expect(response.body.secret.startsWith('lcj_')).toBe(true)
      // The database keeps the hash, never the secret.
      const stored = await stores.aiAccesses
        .collection()
        .findOne({ _id: response.body._id })
      expect(JSON.stringify(stored)).not.toContain(response.body.secret)
    })

    it('422 AI_ACCESS_TABLE_NOT_KANBAN: the whole catalog talks about a board', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: user._id,
        slug: 'lista-simples',
        style: TABLE_STYLE.LIST,
      })

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/ai-access`)
        .set('Cookie', cookies)
        .send({ label: 'Nao deveria', expiresInDays: 30 })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('AI_ACCESS_TABLE_NOT_KANBAN')
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/nao-existe/ai-access')
        .set('Cookie', cookies)
        .send({ label: 'x', expiresInDays: 30 })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', outsider.cookies)
        .send({ label: 'x', expiresInDays: 30 })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer without UPDATE_ROW and writes nothing', async () => {
      const { user } = await createAuthenticatedUser()
      const viewer = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR',
        groupName: 'Leitor',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
      })
      const { table } = await seedKanbanTable(user._id)
      await stores.tables.collection().updateOne(
        { _id: table._id },
        {
          $set: {
            permissions: groupBinding(viewer.groupId, [
              TABLE_PERMISSION.VIEW_TABLE,
            ]),
          },
        },
      )

      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', viewer.cookies)
        .send({ label: 'x', expiresInDays: 30 })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
      expect(await stores.aiAccesses.collection().countDocuments({})).toBe(0)
    })

    it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', cookies)
        .send({ label: 'Longa demais', expiresInDays: 366 })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('expiresInDays')
      expect(await stores.aiAccesses.collection().countDocuments({})).toBe(0)
    })

    // The middleware finds trashed tables too (restore needs it); a key for
    // a trashed board would be born dead, since MCP reads only active tables.
    it('answers 404 TABLE_NOT_FOUND for a board in the trash and writes nothing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedKanbanTable(user._id)
      await stores.tables
        .collection()
        .updateOne(
          { _id: table._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', cookies)
        .send({ label: 'x', expiresInDays: 30 })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
      expect(await stores.aiAccesses.collection().countDocuments({})).toBe(0)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .send({ label: 'x', expiresInDays: 30 })

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The credential in the API suite (AI-01): the response has the closed shape, the
 * 43-character `lcj_` secret, the prefix and the requested validity; a body
 * outside the rule is 422.
 */
describe('E2E AI Access Create shape', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  function create(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post('/tables/quadro/ai-access')
      .set('Cookie', cookies)
      .send(body)
  }

  it('shape, secret, prefix and 30-day validity', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedKanbanTable(user._id)

    const response = await create(cookies, {
      label: 'agente',
      expiresInDays: 30,
    })
    const days =
      (new Date(response.body.expiresAt).getTime() - Date.now()) / 86_400_000

    expect(Object.keys(response.body).sort()).toEqual([
      '_id',
      'expiresAt',
      'label',
      'mcpUrl',
      'name',
      'secret',
      'tokenPrefix',
      'workspace',
    ])
    expect(response.body.secret).toMatch(/^lcj_[A-Za-z0-9_-]{43}$/)
    expect(response.body.mcpUrl).toMatch(/\/mcp$/)
    expect(response.body.name).toBe('quadro')
    expect(response.body.tokenPrefix).toBe(response.body.secret.slice(0, 10))
    expect(Math.round(days)).toBe(30)
  })

  it('validity 0, 366 or decimal, empty, missing or long label: 422', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedKanbanTable(user._id)
    const invalid = [
      { label: 'x', expiresInDays: 0 },
      { label: 'x', expiresInDays: 366 },
      { label: 'x', expiresInDays: 1.5 },
      { label: '' },
      {},
      { label: 'l'.repeat(81) },
    ]

    for (const body of invalid) {
      const response = await create(cookies, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
  })
})
