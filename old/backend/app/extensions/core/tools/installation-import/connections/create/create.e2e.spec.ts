import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createIsolatedWorkspace } from '#tests/auth-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'
import MongoVersionDetectService from '../../version-detect.service'

const URL = 'mongodb://origem:senha@origem.example:27017/?authSource=admin'

/**
 * Saving a source connection: the detection is the connectivity test, the answer
 * never echoes the credential, and a body outside the schema is refused before
 * any source is reached.
 */
describe('E2E Installation Import Connection Create', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  async function member(): Promise<{ cookies: string[]; slug: string }> {
    const alpha = await createIsolatedWorkspace({
      slug: 'import-conn-create',
      permissionSlugs: ['USE_INSTALLATION_IMPORT'],
    })
    return { cookies: alpha.member.cookies, slug: alpha.workspace.slug }
  }

  function create(
    actor: { cookies: string[]; slug: string },
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`${BASE}/connections`)
      .set('Cookie', actor.cookies)
      .set('x-workspace', actor.slug)
      .send(body)
  }

  it('saves the detected source and answers without the credential', async () => {
    const actor = await member()
    ImportTestHelpers.useFakeDetection()

    const response = await create(actor, {
      name: 'Origem',
      url: URL,
      systemDatabase: 'lowcodejs',
    })

    expect(response.statusCode).toBe(201)
    expect(response.body).toMatchObject({
      name: 'Origem',
      systemDatabase: 'lowcodejs',
      dataDatabase: null,
    })
    expect(JSON.stringify(response.body)).not.toContain('senha')
  })

  it('a source that does not answer is refused and nothing is saved', async () => {
    const actor = await member()
    vi.spyOn(
      getInstanceByToken<MongoVersionDetectService>(MongoVersionDetectService),
      'detect',
    ).mockRejectedValue(new Error('source unreachable'))

    const response = await create(actor, {
      name: 'Origem',
      url: URL,
      systemDatabase: 'lowcodejs',
    })
    const listed = await supertest(kernel.server)
      .get(`${BASE}/connections`)
      .set('Cookie', actor.cookies)
      .set('x-workspace', actor.slug)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '400 IMPORT_CONNECTION_FAILED',
    )
    expect(listed.body.data).toEqual([])
  })

  it('body outside the schema 422', async () => {
    const actor = await member()
    const bodies = [
      { name: 'x', url: 'http://x', systemDatabase: 'a' },
      { name: '', url: URL, systemDatabase: 'a' },
      { name: 'x', url: URL },
    ]

    for (const body of bodies) {
      const response = await create(actor, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
  })
})
