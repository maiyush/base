import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createOutsider, createTableViewer } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { seedTrashableRows, trashedRowIds } from '#tests/table-seed-fixtures'

describe('E2E Row Bulk Restore Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/bulk-unarchive', () => {
    it('takes out of the trash only the requested ids', async () => {
      const { cookies, table, ids } = await seedTrashableRows()
      const trashed = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [itemAt(ids, 0), itemAt(ids, 1)] })
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [itemAt(ids, 0)] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
      expect(await trashedRowIds(table)).toEqual([itemAt(ids, 1)])
    })

    it('a row outside the trash counts zero', async () => {
      const { cookies, ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)
    })

    it('422 for a body without ids', async () => {
      const { cookies } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-unarchive')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(422)
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies, ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/nao-existe/rows/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { ids } = await seedTrashableRows()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-unarchive')
        .set('Cookie', outsider.cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-unarchive')
        .send({ ids })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Bulk Restore refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { cookies, table, ids } = await seedTrashableRows(
      ['A', 'B'],
      viewer.permissions,
    )
    const trashed = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids })
    expect(trashed.statusCode).toBe(200)

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-unarchive')
      .set('Cookie', viewer.cookies)
      .send({ ids })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedRowIds(table)).toEqual([...ids].sort())
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await seedTrashableRows()

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
