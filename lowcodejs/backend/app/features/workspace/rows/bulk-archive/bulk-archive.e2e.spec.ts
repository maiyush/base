import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createOutsider, createTableViewer } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { seedTrashableRows, trashedRowIds } from '#tests/table-seed-fixtures'

describe('E2E Row Bulk Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/bulk-archive', () => {
    it('sends the ids to the trash and the listing stops showing them', async () => {
      const { cookies, table, ids } = await seedTrashableRows()
      const picked = [itemAt(ids, 0), itemAt(ids, 1)]

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: picked })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(2)
      expect(await trashedRowIds(table)).toEqual(picked.sort())

      const listed = await supertest(kernel.server)
        .get('/tables/products/rows/paginated?page=1&perPage=10')
        .set('Cookie', cookies)
      expect(listed.body.meta.total).toBe(1)
    })

    it('an id that does not exist counts zero', async () => {
      const { cookies } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: ['507f1f77bcf86cd799439011'] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)
    })

    it('422 for a body without ids', async () => {
      const { cookies } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(422)
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies, ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/nao-existe/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { ids } = await seedTrashableRows()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', outsider.cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .send({ ids })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Bulk Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { table, ids } = await seedTrashableRows(
      ['A', 'B'],
      viewer.permissions,
    )

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-archive')
      .set('Cookie', viewer.cookies)
      .send({ ids })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedRowIds(table)).toEqual([])
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await seedTrashableRows()

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
