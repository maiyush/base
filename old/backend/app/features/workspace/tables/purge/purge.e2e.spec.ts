import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * `PATCH /tables/bulk-unarchive` and `DELETE /tables/purge` had no
 * spec. Emptying goes through `TableLifecycle.drop` (collection in Mongo,
 * table in Postgres) and deletes the fields; the bulk restore skips a slug already
 * in use by an active table and returns `skipped`.
 */
describe('E2E Table Bulk Restore / Empty Trash Controllers', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('bulk-restore brings back and skips a taken slug; empty-trash deletes what was left', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const trashedA = await seedTable({
      owner: user._id,
      slug: 'a',
      name: 'A',
      trashed: true,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const trashedB = await seedTable({
      owner: user._id,
      slug: 'b',
      name: 'B',
      trashed: true,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    // Active with the same slug as B: B cannot come back.
    await seedTable({
      owner: user._id,
      slug: 'b',
      name: 'B ativa',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })

    const restored = await supertest(kernel.server)
      .patch('/tables/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [trashedA.table._id, trashedB.table._id] })
    expect(restored.statusCode).toBe(200)
    expect(restored.body.modified).toBe(1)
    expect(restored.body.skipped).toEqual(['b'])
    expect(
      (await stores.tables.collection().findOne({ _id: trashedA.table._id }))
        ?.trashed,
    ).toBe(false)

    const emptied = await supertest(kernel.server)
      .delete('/tables/purge')
      .set('Cookie', cookies)
    expect(emptied.statusCode).toBe(200)
    expect(emptied.body.deleted).toBe(1)
    expect(
      await stores.tables.collection().findOne({ _id: trashedB.table._id }),
    ).toBeNull()
    expect(
      await stores.fields
        .collection()
        .countDocuments({ _id: itemAt(trashedB.fields, 0)._id }),
    ).toBe(0)
    expect(await stores.tables.collection().countDocuments({})).toBe(2)
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server).delete('/tables/purge')
    expect(response.statusCode).toBe(401)
  })

  it('each one empties only their own trash; an owner without privilege uses the batch', async () => {
    const master = await createAuthenticatedUser()
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'MANAGER_LOTE',
      groupName: 'Manager lote',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.REMOVE_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ],
    })
    const own = await seedTable({
      owner: master.user._id,
      slug: 'do-master',
      name: 'Do master',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const managers = await seedTable({
      owner: manager.user._id,
      slug: 'do-manager',
      name: 'Do manager',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })

    const masterBatch = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', master.cookies)
      .send({ ids: [own.table._id, managers.table._id] })
    const managerBatch = await supertest(kernel.server)
      .patch('/tables/bulk-archive')
      .set('Cookie', manager.cookies)
      .send({ ids: [managers.table._id] })
    const emptied = await supertest(kernel.server)
      .delete('/tables/purge')
      .set('Cookie', master.cookies)

    expect(masterBatch.body.modified).toBe(1)
    expect(managerBatch.statusCode).toBe(200)
    expect(managerBatch.body.modified).toBe(1)
    expect(emptied.statusCode).toBe(200)
    expect(emptied.body.deleted).toBe(1)
    expect(
      await stores.tables.collection().findOne({ _id: managers.table._id }),
    ).not.toBeNull()
    const managerEmptied = await supertest(kernel.server)
      .delete('/tables/purge')
      .set('Cookie', manager.cookies)
    expect(managerEmptied.statusCode).toBe(200)
    expect(managerEmptied.body.deleted).toBe(1)
  })

  it('whoever has no table in the trash empties zero', async () => {
    await createAuthenticatedUser()
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR_LIXEIRA',
      groupName: 'Leitor lixeira',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
    })

    const response = await supertest(kernel.server)
      .delete('/tables/purge')
      .set('Cookie', reader.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.deleted).toBe(0)
  })
})
