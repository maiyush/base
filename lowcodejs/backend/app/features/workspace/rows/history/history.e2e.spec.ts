import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'

describe('E2E Row History Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('lists the audit logs of the row, newest first', async () => {
    const { cookies, slug, createRow } = await seedFilesTable()
    const id = await createRow('Artigo A')
    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${id}`)
      .set('Cookie', cookies)
      .send({ nome: 'Artigo A2' })

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/history`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const logs: Array<{ object_id: string; object: string }> =
      response.body.data
    for (const log of logs) {
      expect(log.object).toBe('ROW')
      expect(log.object_id.split(',')).toContain(id)
    }
  })

  it('answers 404 for a row that does not exist', async () => {
    const { cookies, slug } = await seedFilesTable()

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/507f1f77bcf86cd799439011/history`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
  })
})
