import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The error history through the route response (LOG-02 of the API suite): the 4xx
 * of whoever is authenticated goes in with the user, the cause and the url; the
 * visitor's does not; and the 422 that names a secret also goes in.
 */
describe('E2E Error Log Hook', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs, stores.settings)
  })

  async function recorded(
    url: string,
  ): Promise<Array<Record<string, unknown>>> {
    return stores.errorLogs.collection().find({ url }).toArray()
  }

  it('the 404 and the 403 of whoever is authenticated go in; the visitor one does not', async () => {
    await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'registrado-erro',
      groupName: 'Registrado',
      permissionSlugs: [],
      email: 'registrado-erro@lowcodejs.test',
    })

    await supertest(kernel.server)
      .get('/tables/nao-existe-erro')
      .set('Cookie', member.cookies)
      .expect(404)
    await supertest(kernel.server)
      .get('/users/paginated')
      .set('Cookie', member.cookies)
      .expect(403)
    await supertest(kernel.server).get('/tables/anon-nao-existe')

    await vi.waitFor(async () => {
      const [missing] = await recorded('/tables/nao-existe-erro')
      expect(missing).toMatchObject({
        statusCode: 404,
        cause: 'TABLE_NOT_FOUND',
        method: 'GET',
      })
      expect(String(missing?.user)).toBe(member.user._id)
      expect(await recorded('/users/paginated')).toHaveLength(1)
    })
    expect(await recorded('/tables/anon-nao-existe')).toEqual([])
  })

  it('the 422 that names a secret also goes in', async () => {
    const { cookies } = await createAuthenticatedUser()
    await supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send({ MCP_SERVER_URL: 'https://mcp.exemplo', MCP_SERVER_TOKEN: 'tok' })
      .expect(200)

    await supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send({ MCP_SERVER_URL: 'https://mcp2.exemplo' })
      .expect(422)

    await vi.waitFor(async () => {
      const [entry] = await recorded('/setting')
      expect(entry?.cause).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')
    })
  })
})
