import { TABLE_PERMISSION, USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Bulk Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('PATCH /tables/bulk-archive', () => {
    // C15: without a predicate, the body ids went straight to `updateMany` and the
    // route threw **every** table of the plane into the trash.
    it('does not send a table of another owner to the trash', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const other = await stores.users.create({
        name: 'Outro',
        email: `outro-${Date.now()}@example.com`,
        password: 'irrelevant',
        status: USER_STATUS.ACTIVE,
      })

      const mine = await seedTable({
        owner: user._id,
        name: 'Minha Tabela',
        slug: 'minha-tabela',
      })
      const theirs = await seedTable({
        owner: other._id.toString(),
        name: 'Tabela Deles',
        slug: 'tabela-deles',
      })

      const response = await supertest(kernel.server)
        .patch('/tables/bulk-archive')
        .set('Cookie', cookies)
        .send({
          ids: [mine.table._id.toString(), theirs.table._id.toString()],
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)

      const theirsAfter = await stores.tables
        .collection()
        .findOne({ _id: theirs.table._id })
      expect(theirsAfter?.trashed).toBe(false)

      const mineAfter = await stores.tables
        .collection()
        .findOne({ _id: mine.table._id })
      expect(mineAfter?.trashed).toBe(true)
    })
  })
})

describe('E2E Table Bulk Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('counts 0 for a table already in the trash or missing and touches nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      name: 'Na Lixeira',
      slug: 'na-lixeira',
      trashed: true,
    })

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [table._id.toString(), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.trashed).toBe(true)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .send({ ids: ['507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(401)
  })

  it('answers 422 VALIDATION_ERROR without ids', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  // The batch route has no table guard: whoever is not the owner changes nothing.
  it('a regular account with a foreign or non-existent id gets 200 and zero', async () => {
    await createAuthenticatedUser()
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR_LOTE',
      groupName: 'Leitor lote',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
    })

    const response = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', reader.cookies)
      .send({ ids: ['ffffffffffffffffffffffff'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
  })
})
