import { TABLE_IMPORT_DELIMITER } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { CLIENTS_CSV, upload } from '#tests/table-import-api-fixtures'

describe('E2E Table File Import Upload Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  describe('POST /tables/imports/file', () => {
    it('creates the session and returns the first raw rows', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies)

      expect(response.statusCode).toBe(201)
      expect(response.body.importId).toBeTruthy()
      expect(response.body.file.extension).toBe('csv')
      // A token, and not the character: the separator travels as `COMMA` because JSON
      // eats `"\t"` and `"\n"` at the edge, and "line break" would arrive as
      // `null` in the use case - a column without a separator, silently.
      expect(response.body.delimiter).toBe(TABLE_IMPORT_DELIMITER.COMMA)
      // CSV has no sheets; the step 2 selector disappears on its own because of this.
      expect(response.body.sheets).toEqual([])
      expect(response.body.rawRows[0]).toEqual([
        'label',
        'description',
        'instance of',
        'present in work',
      ])

      const stored = await stores.tableImports
        .collection()
        .findOne({ _id: response.body.importId })
      expect(stored).not.toBeNull()
    })

    it('refuses a legacy .xls with its own code', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(
        cookies,
        Buffer.from('qualquer coisa'),
        'planilha.xls',
      )

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('LEGACY_XLS_NOT_SUPPORTED')
    })

    it('refuses an unknown extension', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies, Buffer.from('a,b'), 'dados.txt')

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_FILE_EXTENSION')
    })

    it('refuses an empty file', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies, Buffer.alloc(0), 'vazio.csv')

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('EMPTY_FILE')
    })

    it('rejects a second file in the same request with 413', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies).attach(
        'extra',
        Buffer.from('a,b\n1,2'),
        'extra.csv',
      )

      expect(response.statusCode).toBe(413)
      expect(response.body.code).toBe('MULTIPART_FILES_LIMIT')
      const count = await stores.tableImports.collection().countDocuments()
      expect(count).toBe(0)
    })

    it('returns 401 without authentication', async () => {
      const response = await upload(null)

      expect(response.statusCode).toBe(401)
    })

    it('403 for whoever does not have CREATE_TABLE', async () => {
      const outsider = await createOutsider()

      const response = await upload(outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('reads the semicolon, the total and the first raw row of the CSV', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies, CLIENTS_CSV, 'clientes.csv')

      expect(response.statusCode).toBe(201)
      expect(response.body).toMatchObject({
        file: { name: 'clientes.csv', extension: 'csv' },
        delimiter: TABLE_IMPORT_DELIMITER.SEMICOLON,
        sheets: [],
      })
      expect(response.body.totalRows).toBeGreaterThanOrEqual(5)
      expect(response.body.rawRows[0]).toEqual(['nome', 'email', 'cidade'])
    })

    it.each([
      ['sem extensao', 'semextensao', CLIENTS_CSV, 'INVALID_FILE_EXTENSION'],
      [
        'sem separador',
        'uma.csv',
        Buffer.from('nome\nana\nbia\n'),
        'DELIMITER_NOT_DETECTED',
      ],
      [
        'acima do teto',
        'grande.csv',
        Buffer.alloc(26 * 1024 * 1024, 'a;b\n'),
        'FILE_TOO_LARGE',
      ],
    ])('refuses file %s with 400', async (_label, name, file, code) => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies, file, name)

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe(code)
    })

    it('a multipart without a file answers 400 FILE_IMPORT_FILE_MISSING', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/imports/file')
        .set('Cookie', cookies)
        .field('campo', 'texto')

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FILE_IMPORT_FILE_MISSING')
    })

    // The API suite expected the raw code from @fastify/multipart; the error
    // handler translates it into the house envelope.
    it('corpo JSON responde 400 INVALID_PARAMETERS', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/imports/file')
        .set('Cookie', cookies)
        .send({ file: 'x' })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_PARAMETERS')
    })

    it('a foreign origin gets 403 FORBIDDEN', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await upload(cookies).set(
        'Origin',
        'https://malicioso.exemplo',
      )

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORBIDDEN')
    })
  })
})
