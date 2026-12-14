import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createIsolatedPair,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'

const MISSING = '507f1f77bcf86cd799439011'

/**
 * Building a plan from the saved connection: each requested source table is
 * described (the fake source) and paired with a target in the actor's environment.
 */
describe('E2E Installation Import Plan Create', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function create(
    actor: IsolatedWorkspace,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`${BASE}/plans`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
      .send(body)
  }

  it('creates the plan targeting the actor environment; a source table it does not have is 404', async () => {
    const { alpha } = await createIsolatedPair('import-plan-create', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().tables.set(
      'clientes',
      ImportTestHelpers.sourceTable(),
    )
    const sourceConnectionId = await ImportTestHelpers.seedConnection(alpha)

    const created = await create(alpha, {
      sourceConnectionId,
      tables: [{ source: 'clientes', scope: 'table' }],
    })
    const gone = await create(alpha, {
      sourceConnectionId,
      tables: [{ source: 'pedidos', scope: 'table' }],
    })

    expect(created.statusCode).toBe(201)
    expect(created.body).toMatchObject({
      sourceConnectionId,
      targetWorkspace: alpha.workspace._id,
      errorThreshold: 50,
    })
    expect(created.body.tables).toEqual([
      expect.objectContaining({
        source: expect.objectContaining({ slug: 'clientes' }),
        scope: 'table',
      }),
    ])
    expect(`${gone.statusCode} ${gone.body.code}`).toBe(
      '404 IMPORT_SOURCE_TABLE_NOT_FOUND',
    )
    expect(
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.importPlans.collection().countDocuments({}),
      ),
    ).toBe(1)
  })

  it('a connection non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-plan-create', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().tables.set(
      'clientes',
      ImportTestHelpers.sourceTable(),
    )
    const foreign = await ImportTestHelpers.seedConnection(beta)

    for (const sourceConnectionId of [MISSING, foreign]) {
      const response = await create(alpha, {
        sourceConnectionId,
        tables: [{ source: 'clientes', scope: 'full' }],
      })
      expect(
        `${response.statusCode} ${response.body.code}`,
        sourceConnectionId,
      ).toBe('404 IMPORT_CONNECTION_NOT_FOUND')
    }
  })

  it('body outside the schema 422', async () => {
    const { alpha } = await createIsolatedPair('import-plan-create', [
      'USE_INSTALLATION_IMPORT',
    ])
    const body = {
      sourceConnectionId: MISSING,
      tables: [{ source: 'x', scope: 'full' }],
    }
    const bodies = [
      {},
      { ...body, tables: [] },
      { ...body, errorThreshold: 1.5 },
      { ...body, tables: [{ source: 'x', scope: 'tudo' }] },
      { sourceConnectionId: MISSING },
    ]

    for (const invalid of bodies) {
      const response = await create(alpha, invalid)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(invalid),
      ).toBe('422 VALIDATION_ERROR')
    }
  })
})
