import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import type { DryRunFieldResult } from '../dry-run.service'
import type { FieldSuggestion, PlanFieldMapping } from '../plan.types'
import { ImportTestHelpers } from './helpers.import'

const BASE = '/tools/installation-import'

/**
 * Target table with the platform's **new** names, diverging on
 * purpose from the source's: `nome` vs `nome_completo`, `email` vs
 * `email_contato`. It is the scenario auto-match exists to solve.
 */
async function createTargetTable(ownerId: string): Promise<string> {
  const fields = await stores.fields.createMany([
    { name: 'Nome', slug: 'nome', type: 'TEXT_SHORT', required: true },
    { name: 'E-mail', slug: 'email', type: 'TEXT_SHORT', format: 'EMAIL' },
    {
      name: 'Situação',
      slug: 'situacao',
      type: 'DROPDOWN',
      // Same labels as the source, different ids; `valueMaps` has to
      // pair by label, never by identifier.
      dropdown: [
        { id: 'novo-ativo', label: 'Ativo' },
        { id: 'novo-inativo', label: 'Inativo' },
      ],
    },
  ])

  const table = await stores.tables.create({
    name: 'Clientes',
    slug: 'clientes',
    type: 'TABLE',
    style: 'LIST',
    owner: ownerId,
    fields: fields.map((field) => field._id),
    _schema: {},
  })

  return String(table._id)
}

describe('E2E Installation Import: plan, auto-match and dry-run', () => {
  beforeEach(async () => {
    await kernel.ready()
    await stores.importConnections.collection().deleteMany({})
    await stores.importPlans.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  afterAll(async () => {
    await kernel.close()
  })

  describe(`POST ${BASE}/plans`, () => {
    it('pairs a field with a diverging name and reports the confidence', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      expect(response.statusCode).toBe(201)

      const suggestions: FieldSuggestion[] = response.body.suggestions.clientes
      const bySource = new Map(suggestions.map((s) => [s.source, s]))

      const name = bySource.get('nome_completo')
      expect(name?.target).toBe('nome')
      expect(name?.strategy).toBe('similarity')
      // It paired, but it is not an identical slug; the screen needs to show that.
      expect(name?.confidence).toBeGreaterThan(0.6)
      expect(name?.confidence).toBeLessThan(1)

      expect(bySource.get('email_contato')?.target).toBe('email')
      expect(bySource.get('situacao')?.strategy).toBe('exact-slug')
      expect(bySource.get('situacao')?.confidence).toBe(1)
    })

    it('pairs the selection values by label, not by id', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      const valueMap = response.body.tables[0].valueMaps.situacao

      expect(valueMap['lg-4b1e7a20']).toBe('novo-ativo')
      expect(valueMap['lg-9c33fd81']).toBe('novo-inativo')
      // "Suspenso" does not exist at the target: it stays null and the user decides.
      expect(valueMap['lg-01af62c4']).toBeNull()
    })

    it('excludes the fields that cannot be imported, with the reason', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      const mappings: PlanFieldMapping[] = response.body.tables[0].fields
      const actionOf = (slug: string): string | undefined =>
        mappings.find((mapping) => mapping.source === slug)?.action

      expect(actionOf('anexos')).toBe('ignore')
      expect(actionOf('identificador')).toBe('ignore')

      const suggestions: FieldSuggestion[] = response.body.suggestions.clientes
      const attachments = suggestions.find((s) => s.source === 'anexos')
      expect(attachments?.compat).toBe('error')
      expect(attachments?.reason).toContain('arquivo')
    })

    it('creates a field at the target for what has no pair', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      const mappings: PlanFieldMapping[] = response.body.tables[0].fields
      const nascimento = mappings.find((m) => m.source === 'nascimento')

      expect(nascimento?.action).toBe('create')
    })

    it('without a target table, the plan is born creating the table', async () => {
      const { cookies } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'chamados', scope: 'full' }],
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.tables[0].target).toEqual({
        create: true,
        name: 'Chamados',
      })
    })

    it('404 when the source table does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'nao-existe', scope: 'full' }],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('IMPORT_SOURCE_TABLE_NOT_FOUND')
    })
  })

  describe(`POST ${BASE}/plans/:id/dry-run`, () => {
    it('shows the original and transformed value, without storing anything', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const plan = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans/${plan.body._id}/dry-run`)
        .set('Cookie', cookies)
        .send({ limit: 3 })

      expect(response.statusCode).toBe(200)
      expect(response.body.issues).toEqual([])

      const table = response.body.tables[0]
      expect(table.totalRows).toBe(1500)
      expect(table.sampled).toBe(3)

      // The seed's record at index 0 carries all the dirt.
      const fields: DryRunFieldResult[] = table.rows[0].fields
      const byTarget = new Map(fields.map((field) => [field.target, field]))

      // An object in a text field becomes JSON, with a warning.
      const notes = byTarget.get('observacoes')
      expect(notes?.status).toBe('warning')
      expect(notes?.transformed).toContain('Observação')

      // An ambiguous date is refused instead of guessed.
      const nascimento = byTarget.get('nascimento')
      expect(nascimento?.original).toBe('03/04/2021')
      expect(nascimento?.status).toBe('error')
      expect(nascimento?.reason).toContain('ambíguo')
    })

    it('stores nothing at the target', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const targetTableId = await createTargetTable(String(user._id))

      const plan = await supertest(kernel.server)
        .post(`${BASE}/plans`)
        .set('Cookie', cookies)
        .send({
          sourceConnectionId: connectionId,
          tables: [{ source: 'clientes', targetTableId, scope: 'full' }],
        })

      const fieldsBefore = await stores.fields.collection().countDocuments({})

      await supertest(kernel.server)
        .post(`${BASE}/plans/${plan.body._id}/dry-run`)
        .set('Cookie', cookies)
        .send({ limit: 50 })

      expect(await stores.fields.collection().countDocuments({})).toBe(
        fieldsBefore,
      )
      expect(await stores.tables.collection().countDocuments({})).toBe(1)
    })

    it('404 when the plan does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans/507f1f77bcf86cd799439011/dry-run`)
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('IMPORT_PLAN_NOT_FOUND')
    })
  })
})
