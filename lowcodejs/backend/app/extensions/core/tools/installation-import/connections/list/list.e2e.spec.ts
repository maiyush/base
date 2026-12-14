import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createIsolatedPair, expectCapabilityGate } from '#tests/auth-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'

/**
 * Listing the saved source connections: only the actor's own, in the request's
 * environment, and never with the URL that carries the source credential.
 */
describe('E2E Installation Import Connection List', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  expectCapabilityGate({
    allowed: ['USE_INSTALLATION_IMPORT'],
    request: (cookies) =>
      supertest(kernel.server)
        .get(`${BASE}/connections`)
        .set('Cookie', cookies),
  })

  it('lists the own connection without the URL; another environment sees none', async () => {
    const { alpha, beta } = await createIsolatedPair('import-conn-list', [
      'USE_INSTALLATION_IMPORT',
    ])
    await ImportTestHelpers.seedConnection(alpha)

    const own = await supertest(kernel.server)
      .get(`${BASE}/connections`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    const other = await supertest(kernel.server)
      .get(`${BASE}/connections`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(own.statusCode).toBe(200)
    expect(own.body.data).toEqual([
      expect.objectContaining({ name: 'Legado', systemDatabase: 'lowcodejs' }),
    ])
    expect(JSON.stringify(own.body)).not.toContain('senha')
    expect(other.statusCode).toBe(200)
    expect(other.body.data).toEqual([])
  })
})
