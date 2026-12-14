import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createIsolatedPair,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'

const MISSING = '507f1f77bcf86cd799439011'

/**
 * One source table, with fields and samples, read through the saved connection. The
 * source is the in-memory fake: the legacy Mongo belongs to the `import` project.
 */
describe('E2E Installation Import Connection Table Show', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function show(actor: IsolatedWorkspace, path: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${BASE}/connections/${path}`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('describes the source table; one the source does not have is 404', async () => {
    const { alpha } = await createIsolatedPair('import-table', [
      'USE_INSTALLATION_IMPORT',
    ])
    const source = ImportTestHelpers.useFakeSource()
    source.tables.set('clientes', ImportTestHelpers.sourceTable())
    const connectionId = await ImportTestHelpers.seedConnection(alpha)

    const found = await show(alpha, `${connectionId}/tables/clientes`)
    const gone = await show(alpha, `${connectionId}/tables/pedidos`)

    expect(found.statusCode).toBe(200)
    expect(found.body).toMatchObject({
      slug: 'clientes',
      fields: [],
      samples: [],
    })
    expect(`${gone.statusCode} ${gone.body.code}`).toBe(
      '404 IMPORT_SOURCE_TABLE_NOT_FOUND',
    )
  })

  it('a connection non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-table', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().tables.set(
      'clientes',
      ImportTestHelpers.sourceTable(),
    )
    const foreign = await ImportTestHelpers.seedConnection(beta)

    for (const id of [MISSING, foreign]) {
      const response = await show(alpha, `${id}/tables/clientes`)
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_CONNECTION_NOT_FOUND',
      )
    }
  })

  it('a blank id and a sample size out of range are 422', async () => {
    const { alpha } = await createIsolatedPair('import-table', [
      'USE_INSTALLATION_IMPORT',
    ])

    for (const path of [
      '%20/tables/clientes',
      `${MISSING}/tables/clientes?sampleSize=999`,
    ]) {
      const response = await show(alpha, path)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
