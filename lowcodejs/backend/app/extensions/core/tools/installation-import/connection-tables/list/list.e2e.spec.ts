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
 * The tables of the source installation, read through the saved connection. The
 * source is the in-memory fake: the legacy Mongo belongs to the `import` project.
 */
describe('E2E Installation Import Connection Table List', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function list(actor: IsolatedWorkspace, id: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${BASE}/connections/${id}/tables`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('lists the summary of each source table', async () => {
    const { alpha } = await createIsolatedPair('import-tables', [
      'USE_INSTALLATION_IMPORT',
    ])
    const source = ImportTestHelpers.useFakeSource()
    source.tables.set('clientes', ImportTestHelpers.sourceTable())
    const connectionId = await ImportTestHelpers.seedConnection(alpha)

    const response = await list(alpha, connectionId)

    expect(response.statusCode).toBe(200)
    expect(response.body.data).toEqual([
      expect.objectContaining({ slug: 'clientes', rowCount: 3 }),
    ])
    expect(response.body.data[0]).not.toHaveProperty('samples')
  })

  it('a source that does not answer is 400', async () => {
    const { alpha } = await createIsolatedPair('import-tables', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().unreachable = true
    const connectionId = await ImportTestHelpers.seedConnection(alpha)

    const response = await list(alpha, connectionId)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '400 IMPORT_INTROSPECTION_FAILED',
    )
  })

  it('non-existent, malformed and of another environment answer the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-tables', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource()
    const foreign = await ImportTestHelpers.seedConnection(beta)

    for (const id of [MISSING, 'nao-e-id', foreign]) {
      const response = await list(alpha, id)
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_CONNECTION_NOT_FOUND',
      )
    }
  })

  it('a blank id is 422', async () => {
    const { alpha } = await createIsolatedPair('import-tables', [
      'USE_INSTALLATION_IMPORT',
    ])

    const response = await list(alpha, '%20')

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
