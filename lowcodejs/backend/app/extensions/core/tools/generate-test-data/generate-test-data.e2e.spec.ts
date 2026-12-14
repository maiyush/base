import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUserInGroup } from '#tests/auth-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'
import { waitGenerationJob } from '#tests/test-data-fixtures'

/**
 * The tool inserts up to 1 M rows into the table the body names, by
 * `_id` and without `TableAccessMiddleware`. It required `MANAGE_TOOLS`, the same
 * capability as the other four: whoever only needed to export a table also got
 * the right to fill other people's tables.
 */
describe('E2E Generate Test Data Controller', () => {
  const BODY = { tableId: '507f1f77bcf86cd799439011', quantity: 1 }

  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  it('refuses whoever has only MANAGE_TOOLS on the three routes', async () => {
    const restrito = await createAuthenticatedUserInGroup({
      groupSlug: 'so-ferramentas',
      groupName: 'Só ferramentas',
      permissionSlugs: ['MANAGE_TOOLS'],
      email: 'so-ferramentas-gtd@lowcodejs.test',
    })

    const gerar = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', restrito.cookies)
      .send(BODY)
    expect(gerar.statusCode).toBe(403)

    const estimar = await supertest(kernel.server)
      .post('/tools/generate-test-data/estimate')
      .set('Cookie', restrito.cookies)
      .send(BODY)
    expect(estimar.statusCode).toBe(403)

    const status = await supertest(kernel.server)
      .get('/tools/generate-test-data/status/qualquer')
      .set('Cookie', restrito.cookies)
    expect(status.statusCode).toBe(403)
  })

  it('accepts whoever has USE_TEST_DATA_GENERATOR', async () => {
    const gerador = await createAuthenticatedUserInGroup({
      groupSlug: 'gerador',
      groupName: 'Gerador',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'gerador@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', gerador.cookies)
      .send(BODY)

    // The permission guard let it through; whatever error comes is from the non-existent
    // table, not from the authorization.
    expect(response.statusCode).not.toBe(403)
  })

  it('a legacy relationship (without mirror) comes out as a list, following the _schema and not multiple', async () => {
    // An old RELATIONSHIP field, without `mirror`/`side`: the schema-builder
    // compiles it as a list (only OWNS_FK is scalar). The mock decided by
    // `multiple` and stored a loose id in a list path — in Mongo it ended up
    // crooked; in Postgres the column is text[] and it did not even go in.
    const gerador = await createAuthenticatedUserInGroup({
      groupSlug: 'gerador-rel',
      groupName: 'Gerador',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'gerador-rel@lowcodejs.test',
    })
    const alvo = await seedTable({
      owner: gerador.user._id,
      slug: 'alvos',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const { table } = await seedTable({
      owner: gerador.user._id,
      slug: 'origens',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Alvo',
          slug: 'alvo',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
          relationship: {
            table: { _id: alvo.table._id, slug: 'alvos' },
            field: { _id: itemAt(alvo.fields, 0)._id, slug: 'nome' },
            order: 'asc',
            visible: true,
          },
        }),
      ],
    })

    const started = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', gerador.cookies)
      .send({ tableId: table._id, quantity: 3 })
    expect(started.statusCode).toBe(202)

    // Generation runs in the background: waits for the job to finish.
    expect(
      (await waitGenerationJob(gerador.cookies, started.body.jobId)).status,
    ).toBe('completed')

    const rows = await (await rowCollection(table)).find({}).toArray()
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(Array.isArray(row.alvo)).toBe(true)
  })

  it('a required field the mock does not fill does not bring down the batch', async () => {
    // The _schema required started to hold in the store; the generator works on a
    // draft of the table, like auto-save, and the batch goes in anyway.
    const gerador = await createAuthenticatedUserInGroup({
      groupSlug: 'gerador-req',
      groupName: 'Gerador',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'gerador-req@lowcodejs.test',
    })
    // Only the first relationship gets a target; the second comes out empty — and an
    // empty required list fails required.
    const alvo = await seedTable({
      owner: gerador.user._id,
      slug: 'alvos-req',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const relationship = {
      table: { _id: alvo.table._id, slug: 'alvos-req' },
      field: { _id: itemAt(alvo.fields, 0)._id, slug: 'nome' },
      order: 'asc' as const,
      visible: true,
    }
    const { table } = await seedTable({
      owner: gerador.user._id,
      slug: 'obrigatorios',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Primeiro',
          slug: 'primeiro',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: true,
          relationship,
        }),
        fieldPayload({
          name: 'Segundo',
          slug: 'segundo',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: true,
          required: true,
          relationship,
        }),
      ],
    })

    const started = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', gerador.cookies)
      .send({ tableId: table._id, quantity: 2 })
    expect(started.statusCode).toBe(202)

    expect(
      (await waitGenerationJob(gerador.cookies, started.body.jobId)).status,
    ).toBe('completed')
    expect(await (await rowCollection(table)).countDocuments({})).toBe(2)
  })

  /**
   * The table comes by `_id` in the body and the route has no `:slug`: the tool's
   * capability was enough to fill anyone's table with rows.
   */
  it('refuses to generate in a table where the actor does not have CREATE_ROW', async () => {
    const owner = await createAuthenticatedUserInGroup({
      groupSlug: 'dono-alheio',
      groupName: 'Dono',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'dono-alheio@lowcodejs.test',
    })
    const intruso = await createAuthenticatedUserInGroup({
      groupSlug: 'intruso',
      groupName: 'Intruso',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'intruso@lowcodejs.test',
    })
    const { table } = await seedTable({
      owner: owner.user._id,
      slug: 'alheia',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })

    const response = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', intruso.cookies)
      .send({ tableId: table._id, quantity: 5 })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
    expect(await (await rowCollection(table)).countDocuments({})).toBe(0)
  })

  /** The `jobId` is not a secret: the progress only answers to whoever fired it. */
  it('status of another user job answers 404', async () => {
    const owner = await createAuthenticatedUserInGroup({
      groupSlug: 'dono-job',
      groupName: 'Dono',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'dono-job@lowcodejs.test',
    })
    const another = await createAuthenticatedUserInGroup({
      groupSlug: 'outro-job',
      groupName: 'Outro',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'outro-job@lowcodejs.test',
    })
    const { table } = await seedTable({
      owner: owner.user._id,
      slug: 'do-dono',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const started = await supertest(kernel.server)
      .post('/tools/generate-test-data')
      .set('Cookie', owner.cookies)
      .send({ tableId: table._id, quantity: 1 })
    expect(started.statusCode).toBe(202)

    const alheio = await supertest(kernel.server)
      .get(`/tools/generate-test-data/status/${started.body.jobId}`)
      .set('Cookie', another.cookies)
    expect(alheio.statusCode).toBe(404)

    const proprio = await supertest(kernel.server)
      .get(`/tools/generate-test-data/status/${started.body.jobId}`)
      .set('Cookie', owner.cookies)
    expect(proprio.statusCode).toBe(200)
  })
})
