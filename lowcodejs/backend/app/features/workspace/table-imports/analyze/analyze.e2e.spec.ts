import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { analyze, CLIENTS_CSV, upload } from '#tests/table-import-api-fixtures'

describe('E2E Table File Import Analyze Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  describe('POST /tables/imports/:importId/analyze', () => {
    it('infers the type of each column and suggests the table name', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(cookies).expect(201)

      const response = await analyze(cookies, uploaded.body.importId, 0)

      expect(response.statusCode).toBe(200)
      // `fictional-creature.csv` -> `Fictional creature`.
      expect(response.body.suggestedName).toBe('Fictional creature')
      expect(response.body.columnCount).toBe(4)
      expect(response.body.dataRowCount).toBe(66)

      const byName: Record<string, string> = {}
      for (const column of response.body.columns) {
        byName[column.name] = column.suggestedType
      }

      expect(byName.label).toBe(FIELD_TYPE.TEXT_SHORT)
      expect(byName.description).toBe(FIELD_TYPE.TEXT_SHORT)
      // 15 distinct values in 66 rows: it is a Selection, not free text.
      expect(byName['instance of']).toBe(FIELD_TYPE.DROPDOWN)
    })

    it('refuses a header row past the end of the file', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(
        cookies,
        Buffer.from('a,b\n1,2\n'),
        'curto.csv',
      ).expect(201)

      const response = await analyze(cookies, uploaded.body.importId, 5)

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FILE_IMPORT_HEADER_OUT_OF_RANGE')
    })

    it('stores the chosen header row in the session', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(
        cookies,
        Buffer.from('titulo,\nnome,idade\nana,30\n'),
        'x.csv',
      ).expect(201)

      const response = await analyze(cookies, uploaded.body.importId, 1).expect(
        200,
      )

      // Everything above the chosen row is discarded.
      expect(
        response.body.columns.map((c: { name: string }) => c.name),
      ).toEqual(['nome', 'idade'])
      expect(response.body.dataRowCount).toBe(1)

      const stored = await stores.tableImports
        .collection()
        .findOne({ _id: uploaded.body.importId })
      expect(stored?.headerRowIndex).toBe(1)
    })

    it('returns 404 for a non-existent session', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await analyze(cookies, '68000000000000000000000a', 0)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_IMPORT_NOT_FOUND')
    })

    it('returns 404 for the session of another user', async () => {
      const owner = await createAuthenticatedUser()

      const uploaded = await upload(owner.cookies).expect(201)

      const intruso = await createAuthenticatedUser({
        email: 'intruso@intruso.com',
      })

      const response = await analyze(intruso.cookies, uploaded.body.importId, 0)

      expect(response.statusCode).toBe(404)
    })

    it('403 for whoever does not have CREATE_TABLE', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/tables/imports/507f1f77bcf86cd799439011/analyze')
        .set('Cookie', outsider.cookies)
        .send({ headerRowIndex: 0 })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/imports/507f1f77bcf86cd799439011/analyze')
        .send({ headerRowIndex: 0 })

      expect(response.statusCode).toBe(401)
    })

    it('counts columns and rows and returns the names and distinct values', async () => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await upload(
        cookies,
        CLIENTS_CSV,
        'clientes.csv',
      ).expect(201)

      const response = await analyze(cookies, uploaded.body.importId, 0)

      expect(response.statusCode).toBe(200)
      expect(response.body.columnCount).toBe(3)
      expect(response.body.dataRowCount).toBe(5)
      expect(
        response.body.columns.map((column: { name: string }) => column.name),
      ).toEqual(['nome', 'email', 'cidade'])
      expect(response.body.columns[0]).toHaveProperty('suggestedType')
      expect(response.body.columns[2]).toHaveProperty('distinctValues')
    })

    it.each([
      ['cabecalho acima do teto', { headerRowIndex: 8 }],
      ['separador em caractere', { delimiter: ',' }],
    ])('422 VALIDATION_ERROR for %s', async (_label, body) => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await upload(
        cookies,
        CLIENTS_CSV,
        'clientes.csv',
      ).expect(201)

      const response = await supertest(kernel.server)
        .post(`/tables/imports/${uploaded.body.importId}/analyze`)
        .set('Cookie', cookies)
        .send(body)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/imports/nao-e-id/analyze')
        .set('Cookie', cookies)
        .send({ headerRowIndex: 0 })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('410 FILE_IMPORT_FILE_EXPIRED when the session file was already discarded', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const session = await stores.tableImports.collection().insertOne({
        file: { name: 'planilha.csv', size: 10, extension: 'csv' },
        owner: user._id,
        totalRows: 1,
      })

      const response = await analyze(cookies, String(session.insertedId), 0)

      expect(response.statusCode).toBe(410)
      expect(response.body.code).toBe('FILE_IMPORT_FILE_EXPIRED')
    })
  })
})
