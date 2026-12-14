import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import type { SourceField } from '../ir.types'
import {
  BASE,
  SOURCE_DB,
  SOURCE_URL,
  ImportTestHelpers,
} from './helpers.import'

describe('E2E Installation Import: introspection of a legacy installation', () => {
  beforeEach(async () => {
    await kernel.ready()
    await stores.importConnections.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  afterAll(async () => {
    await kernel.close()
  })

  describe(`POST ${BASE}/connections`, () => {
    it('detects the capability vector of a pre-everything installation', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`${BASE}/connections`)
        .set('Cookie', cookies)
        .send({
          name: 'Instalação legada',
          url: SOURCE_URL,
          systemDatabase: SOURCE_DB,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.capabilities).toEqual({
        hasWorkspaces: false,
        hasSeparateDataDatabase: false,
        hasNewPermissions: false,
        hasRelationshipDefinitions: false,
        // e299df38: a source with the data tables in Postgres is refused; the
        // legacy (Mongo) installation does not have them.
        hasPostgresData: false,
        migrationMarkers: [],
      })
    })

    it('reconnecting the same source updates instead of duplicating', async () => {
      const { cookies } = await createAuthenticatedUser()

      const first = await ImportTestHelpers.connect(cookies)
      const second = await ImportTestHelpers.connect(cookies)

      expect(second).toBe(first)
      expect(
        await stores.importConnections.collection().countDocuments({}),
      ).toBe(1)
    })

    it('rejects a URL that is not a MongoDB connection string', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`${BASE}/connections`)
        .set('Cookie', cookies)
        .send({
          name: 'Inválida',
          url: 'file:///etc/passwd',
          systemDatabase: 'qualquer',
        })

      // The validator refuses before the use-case: a scheme outside `mongodb://`
      // is 422 VALIDATION_ERROR, no longer the source reader's 400.
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('returns a clear error when it cannot connect', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`${BASE}/connections`)
        .set('Cookie', cookies)
        .send({
          name: 'Servidor morto',
          url: 'mongodb://127.0.0.1:27099/?serverSelectionTimeoutMS=1000',
          systemDatabase: 'qualquer',
        })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('IMPORT_CONNECTION_FAILED')
    })

    it('requires authentication', async () => {
      const response = await supertest(kernel.server)
        .post(`${BASE}/connections`)
        .send({ name: 'x', url: SOURCE_URL, systemDatabase: SOURCE_DB })

      expect(response.statusCode).toBe(401)
    })
  })

  describe(`GET ${BASE}/connections/:id/tables`, () => {
    it('lists the tables with the real count of fields and records', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(3)

      const bySlug = new Map<string, { fieldCount: number; rowCount: number }>(
        response.body.data.map(
          (table: { slug: string; fieldCount: number; rowCount: number }) => [
            table.slug,
            { fieldCount: table.fieldCount, rowCount: table.rowCount },
          ],
        ),
      )

      expect(bySlug.get('clientes')).toEqual({ fieldCount: 8, rowCount: 1500 })
      expect(bySlug.get('pedidos')).toEqual({ fieldCount: 5, rowCount: 1200 })
      expect(bySlug.get('chamados')).toEqual({ fieldCount: 4, rowCount: 400 })
    })

    it('404 when the connection does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/507f1f77bcf86cd799439011/tables`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('IMPORT_CONNECTION_NOT_FOUND')
    })
  })

  describe(`GET ${BASE}/connections/:id/tables/:table`, () => {
    it('normalizes the fields to the IR, preserving the source order', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/clientes?sampleSize=3`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)

      const slugs = response.body.fields.map((field: SourceField) => field.slug)
      expect(slugs).toEqual([
        'identificador',
        'nome_completo',
        'email_contato',
        'situacao',
        'nascimento',
        'observacoes',
        'anexos',
        'criado_em',
      ])
    })

    it('marks with a reason the fields that cannot be imported', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const customers = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/clientes`)
        .set('Cookie', cookies)

      const orders = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/pedidos`)
        .set('Cookie', cookies)

      const reasonOf = (
        body: { fields: SourceField[] },
        slug: string,
      ): string | null => {
        const field = body.fields.find((entry) => entry.slug === slug)
        return field?.unsupported ?? null
      }

      expect(reasonOf(customers.body, 'anexos')).toBe('FILE_OUT_OF_SCOPE')
      expect(reasonOf(customers.body, 'identificador')).toBe('NATIVE_FIELD')
      expect(reasonOf(customers.body, 'criado_em')).toBe('NATIVE_FIELD')
      expect(reasonOf(orders.body, 'cliente')).toBe('RELATIONSHIP_OUT_OF_SCOPE')

      // A regular field stays importable.
      expect(reasonOf(customers.body, 'nome_completo')).toBeNull()
    })

    it('extracts the dropdown options with the source ids', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/clientes`)
        .set('Cookie', cookies)

      const situation = response.body.fields.find(
        (field: SourceField) => field.slug === 'situacao',
      )

      expect(situation.options).toEqual([
        { id: 'lg-4b1e7a20', label: 'Ativo' },
        { id: 'lg-9c33fd81', label: 'Inativo' },
        { id: 'lg-01af62c4', label: 'Suspenso' },
      ])
    })

    it('returns a sample with the real values, dirt included', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/clientes?sampleSize=1`)
        .set('Cookie', cookies)

      const sampleOf = (slug: string): unknown[] => {
        const sample = response.body.samples.find(
          (entry: { slug: string }) => entry.slug === slug,
        )
        return sample.values
      }

      // The record at index 0 piles up the defects of all modules.
      expect(sampleOf('nome_completo')).toEqual([null])
      expect(sampleOf('situacao')).toEqual([['lg-opcao-que-sumiu']])
      expect(sampleOf('nascimento')).toEqual(['03/04/2021'])
    })

    it('404 when the table does not exist at the source', async () => {
      const { cookies } = await createAuthenticatedUser()
      const id = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .get(`${BASE}/connections/${id}/tables/tabela-que-nao-existe`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('IMPORT_SOURCE_TABLE_NOT_FOUND')
    })
  })
})
