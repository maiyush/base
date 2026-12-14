import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import I18nService from '#services/i18n/i18n.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import ImportExecutorService from '../import-executor.service'
import type { Cookies } from './helpers.import'
import { ImportTestHelpers } from './helpers.import'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = getInstanceByToken(I18nService).translator('pt-BR')

const BASE = '/tools/installation-import'

async function createPlan(
  cookies: Cookies,
  connectionId: string,
  source: string,
  errorThreshold: number,
): Promise<string> {
  const response = await supertest(kernel.server)
    .post(`${BASE}/plans`)
    .set('Cookie', cookies)
    .send({
      sourceConnectionId: connectionId,
      errorThreshold,
      tables: [{ source, scope: 'full' }],
    })

  expect(response.statusCode).toBe(201)
  return response.body._id
}

/**
 * Runs the job **without** going through the queue.
 *
 * The e2e suite starts the kernel, and not `bin/server.ts`, so the BullMQ worker
 * is not running, and depending on Redis to prove the import would add
 * a piece that is not the object of the test. The executor is exactly the same code
 * the worker calls; what stays out is only the transport.
 */
async function runJob(planId: string, userId: string): Promise<string> {
  const job = await stores.importJobs.create({
    planId,
    userId,
    status: 'queued',
  })
  const jobId = String(job._id)

  const executor = getInstanceByToken<ImportExecutorService>(
    ImportExecutorService,
  )
  await executor.run(t, { jobId, planId, userId })

  return jobId
}

async function countRows(collection: string): Promise<number> {
  const connection = Database.dataDb()
  return connection.collection(collection).countDocuments() ?? 0
}

describe('E2E Installation Import: apply', () => {
  beforeEach(async () => {
    await kernel.ready()
    await stores.importConnections.collection().deleteMany({})
    await stores.importPlans.collection().deleteMany({})
    await stores.importJobs.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})

    const connection = Database.dataDb()
    await connection.collection('chamados').deleteMany({})
    await connection.collection('clientes').deleteMany({})
  })

  afterAll(async () => {
    await kernel.close()
  })

  it('creates table, fields and records from the legacy installation', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    const planId = await createPlan(cookies, connectionId, 'chamados', 1000)

    const jobId = await runJob(planId, String(user._id))

    const status = await supertest(kernel.server)
      .get(`${BASE}/jobs/${jobId}`)
      .set('Cookie', cookies)

    expect(status.statusCode).toBe(200)
    expect(status.body.status).toBe('completed')
    expect(status.body.processed).toBe(400)
    expect(status.body.tablesCreated).toContain('chamados')

    const table = await stores.tables.collection().findOne({ slug: 'chamados' })
    expect(table).not.toBeNull()

    const fields = await stores.fields
      .collection()
      .find({ _id: { $in: table?.fields } })
      .toArray()
    const slugs = fields.map((field) => field.slug)
    expect(slugs).toContain('titulo')
    expect(slugs).toContain('prioridade')

    expect(await countRows('chamados')).toBe(400)
  })

  it('stamps _source on every imported record', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    const planId = await createPlan(cookies, connectionId, 'chamados', 1000)

    await runJob(planId, String(user._id))

    const connection = Database.dataDb()
    const row = await connection
      .collection('chamados')
      .findOne({ titulo: 'Chamado 0001' })

    expect(row?._source).toMatchObject({
      connectionId,
      collection: 'chamados',
    })
    expect(row?._source.sourceId).toBeTruthy()
    expect(row?.creator).toBeTruthy()
  })

  it('rerunning the same plan upserts, does not duplicate', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    const planId = await createPlan(cookies, connectionId, 'chamados', 1000)

    const first = await runJob(planId, String(user._id))
    const rowsAfterFirst = await countRows('chamados')
    const tablesAfterFirst = await stores.tables
      .collection()
      .countDocuments({ slug: 'chamados' })
    const fieldsAfterFirst = await stores.fields.collection().countDocuments({})

    const second = await runJob(planId, String(user._id))

    expect(await countRows('chamados')).toBe(rowsAfterFirst)
    expect(
      await stores.tables.collection().countDocuments({ slug: 'chamados' }),
    ).toBe(tablesAfterFirst)
    expect(await stores.fields.collection().countDocuments({})).toBe(
      fieldsAfterFirst,
    )

    // The second run creates nothing, it only syncs.
    const status = await supertest(kernel.server)
      .get(`${BASE}/jobs/${second}`)
      .set('Cookie', cookies)

    expect(status.body.status).toBe('completed')
    expect(status.body.tablesCreated).toEqual([])
    expect(status.body.fieldsCreated).toEqual([])
    expect(first).not.toBe(second)
  })

  it('aborts when exceeding the errorThreshold and says why', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    // `clientes` has 26 ambiguous dates: with a limit of 3 the job does not reach the end.
    const planId = await createPlan(cookies, connectionId, 'clientes', 3)

    const jobId = await runJob(planId, String(user._id))

    const status = await supertest(kernel.server)
      .get(`${BASE}/jobs/${jobId}`)
      .set('Cookie', cookies)

    expect(status.body.status).toBe('failed')
    expect(status.body.errorCount).toBeGreaterThan(3)
    expect(status.body.processed).toBeLessThan(1500)

    const report = await supertest(kernel.server)
      .get(`${BASE}/jobs/${jobId}/report`)
      .set('Cookie', cookies)

    expect(report.statusCode).toBe(200)
    expect(report.body.rows.length).toBeGreaterThan(0)
    expect(report.body.rows.at(-1).message).toContain('limite')
  })

  it('the report names the row and the field that failed', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    const planId = await createPlan(cookies, connectionId, 'clientes', 10_000)

    const jobId = await runJob(planId, String(user._id))

    const report = await supertest(kernel.server)
      .get(`${BASE}/jobs/${jobId}/report`)
      .set('Cookie', cookies)

    const first = report.body.rows[0]
    expect(first.table).toBe('clientes')
    expect(first.field).toBe('nascimento')
    expect(first.sourceId).toBeTruthy()
    expect(first.message).toContain('ambíguo')
  })

  it('nothing is deleted at the target, merge mode', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const connectionId = await ImportTestHelpers.connect(cookies)
    const planId = await createPlan(cookies, connectionId, 'chamados', 1000)

    await runJob(planId, String(user._id))

    // A record created by hand at the target, without `_source`.
    const connection = Database.dataDb()
    await connection
      .collection('chamados')
      .insertOne({ titulo: 'Feito à mão aqui' })

    const before = await countRows('chamados')

    await runJob(planId, String(user._id))

    expect(await countRows('chamados')).toBe(before)
    const manual = await connection
      .collection('chamados')
      .findOne({ titulo: 'Feito à mão aqui' })
    expect(manual).not.toBeNull()
  })

  describe(`POST ${BASE}/plans/:id/apply`, () => {
    it('answers 202 with the job id', async () => {
      const { cookies } = await createAuthenticatedUser()
      const connectionId = await ImportTestHelpers.connect(cookies)
      const planId = await createPlan(cookies, connectionId, 'chamados', 1000)

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans/${planId}/apply`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(202)
      expect(response.body.jobId).toBeTruthy()
      expect(response.body.status).toBe('queued')
    })

    it('404 when the plan does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`${BASE}/plans/507f1f77bcf86cd799439011/apply`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('IMPORT_PLAN_NOT_FOUND')
    })
  })
})
