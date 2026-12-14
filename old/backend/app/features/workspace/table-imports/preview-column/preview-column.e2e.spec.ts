import { FIELD_TYPE, TABLE_IMPORT_DELIMITER } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { analyze, CLIENTS_CSV, upload } from '#tests/table-import-api-fixtures'

describe('E2E Table File Import Preview Column Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  describe('POST /tables/imports/:importId/columns/:columnIndex/preview', () => {
    it('regroups the options with the chosen separator', async () => {
      const { cookies } = await createAuthenticatedUser()

      // Two columns separated by `;`, with the comma **inside** the cell:
      // a single-column CSV has no delimiter to detect.
      const uploaded = await upload(
        cookies,
        Buffer.from('nome;tags\nana;"a, b"\nbia;"b, c"\n'),
        'tags.csv',
      ).expect(201)

      await analyze(cookies, uploaded.body.importId, 0).expect(200)

      const response = await supertest(kernel.server)
        .post(`/tables/imports/${uploaded.body.importId}/columns/1/preview`)
        .set('Cookie', cookies)
        .send({
          type: FIELD_TYPE.DROPDOWN,
          delimiter: TABLE_IMPORT_DELIMITER.COMMA,
        })

      expect(response.statusCode).toBe(200)
      // Without the separator there would be two options ("a, b" and "b, c"); with it, three.
      expect(response.body.column.distinctCount).toBe(3)
    })

    it('returns 404 for a non-existent column', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(
        cookies,
        Buffer.from('a,b\n1,2\n'),
        'curto.csv',
      ).expect(201)

      await analyze(cookies, uploaded.body.importId, 0).expect(200)

      const response = await supertest(kernel.server)
        .post(`/tables/imports/${uploaded.body.importId}/columns/9/preview`)
        .set('Cookie', cookies)
        .send({ type: FIELD_TYPE.TEXT_SHORT })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_IMPORT_COLUMN_NOT_FOUND')
    })

    it('403 for whoever does not have CREATE_TABLE', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/tables/imports/507f1f77bcf86cd799439011/columns/0/preview')
        .set('Cookie', outsider.cookies)
        .send({ delimiter: ',' })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/imports/507f1f77bcf86cd799439011/columns/0/preview')
        .send({ delimiter: ',' })

      expect(response.statusCode).toBe(401)
    })

    it('returns the requested column in the chosen type', async () => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await upload(
        cookies,
        CLIENTS_CSV,
        'clientes.csv',
      ).expect(201)
      await analyze(cookies, uploaded.body.importId, 0).expect(200)

      const response = await supertest(kernel.server)
        .post(`/tables/imports/${uploaded.body.importId}/columns/2/preview`)
        .set('Cookie', cookies)
        .send({ type: FIELD_TYPE.DROPDOWN })

      expect(response.statusCode).toBe(200)
      expect(response.body.column.index).toBe(2)
    })

    it.each([
      ['tipo nativo', 'IMPORT/columns/0', { type: 'CREATOR' }],
      ['indice que nao e numero', 'IMPORT/columns/abc', { type: 'TEXT_SHORT' }],
      ['id malformado', 'nao-e-id/columns/0', { type: 'TEXT_SHORT' }],
    ])('422 VALIDATION_ERROR for %s', async (_label, path, body) => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await upload(
        cookies,
        CLIENTS_CSV,
        'clientes.csv',
      ).expect(201)

      const response = await supertest(kernel.server)
        .post(
          `/tables/imports/${path.replace('IMPORT', uploaded.body.importId)}/preview`,
        )
        .set('Cookie', cookies)
        .send(body)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })
})
