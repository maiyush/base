import { USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Bulk Restore Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('PATCH /tables/bulk-unarchive', () => {
    it('takes out of the trash the tables of their own owner', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: user._id,
        name: 'Minha Tabela',
        slug: 'minha-tabela',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .patch('/tables/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [table._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.trashed).toBe(false)
    })

    // The route has no `:slug` and the guard loads no table: without the owner in the
    // predicate, the body ids restored someone else's whole trash.
    it('does not restore a table of another owner', async () => {
      const { cookies } = await createAuthenticatedUser()
      const other = await stores.users.create({
        name: 'Outro',
        email: `outro-${Date.now()}@example.com`,
        password: 'irrelevant',
        status: USER_STATUS.ACTIVE,
      })
      const { table } = await seedTable({
        owner: other._id.toString(),
        name: 'Tabela Deles',
        slug: 'tabela-deles',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .patch('/tables/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [table._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.trashed).toBe(true)
    })

    // The slug is the dynamic collection key: restoring an already active slug
    // would duplicate the records.
    it('skips the table whose slug collides with an active one and returns the slug in skipped', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: user._id,
        name: 'Antiga',
        slug: 'clientes',
        trashed: true,
      })
      await seedTable({ owner: user._id, name: 'Nova', slug: 'clientes' })

      const response = await supertest(kernel.server)
        .patch('/tables/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [table._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)
      expect(response.body.skipped).toEqual(['clientes'])
    })

    it('422 for a body without ids', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/tables/bulk-unarchive')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(422)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch('/tables/bulk-unarchive')
        .send({ ids: ['507f1f77bcf86cd799439011'] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Table Bulk Restore refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('counts 0 for an active table or a missing id and touches nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      name: 'Ativa',
      slug: 'ativa',
    })

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [table._id.toString(), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
