import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedKanbanTable } from '#tests/table-seed-fixtures'

/**
 * The agent credential on the MCP endpoint (`AiAccessMiddleware`): the only point
 * where a raw string becomes `request.user`. Route: `POST /mcp`.
 */
describe('AiAccessMiddleware', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  function toolsList(token: string | null): supertest.Test {
    const request = supertest(kernel.server)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
    if (token) request.set('Authorization', `Bearer ${token}`)
    return request.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  }

  async function credential(): Promise<{
    cookies: string[]
    secret: string
    accessId: string
  }> {
    const { cookies, user } = await createAuthenticatedUser()
    await seedKanbanTable(user._id)
    const created = await supertest(kernel.server)
      .post('/tables/quadro/ai-access')
      .set('Cookie', cookies)
      .send({ label: 'Agente', expiresInDays: 30 })
    expect(created.statusCode).toBe(201)
    return {
      cookies,
      secret: String(created.body.secret),
      accessId: String(created.body._id),
    }
  }

  it('deixa passar a credencial valida', async () => {
    const { secret } = await credential()

    const response = await toolsList(secret)

    expect(response.statusCode).toBe(200)
  })

  it('401 AUTHENTICATION_REQUIRED without the header', async () => {
    const response = await toolsList(null)

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('401 for a secret that does not exist', async () => {
    await credential()

    const response = await toolsList('lcj_segredo-inventado')

    expect(response.statusCode).toBe(401)
  })

  it('401 as soon as the credential is revoked', async () => {
    const { cookies, secret, accessId } = await credential()
    const revoked = await supertest(kernel.server)
      .delete(`/tables/quadro/ai-access/${accessId}`)
      .set('Cookie', cookies)
    expect(revoked.statusCode).toBe(200)

    const response = await toolsList(secret)

    expect(response.statusCode).toBe(401)
  })
})
