import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { BPM, createProcess, flowXml, resetBpm } from '#tests/bpm-fixtures'

/**
 * List processes in the API suite (TOOL-04): the search filters by title, the
 * process of another account does not show up (S-94) and a query outside the schema is
 * 422.
 */
describe('E2E BPM Modeler List', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function list(cookies: string[], query = ''): supertest.Test {
    return supertest(kernel.server).get(`${BPM}${query}`).set('Cookie', cookies)
  }

  it('the search filters; the process of another account does not show up; query outside the schema 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createAuthenticatedUserInGroup({
      groupSlug: 'outro-modelador',
      groupName: 'Modelador',
      permissionSlugs: ['USE_BPM_MODELER'],
      email: 'outro-modelador@lowcodejs.test',
    })
    const purchases = await createProcess(cookies, 'Compras', flowXml('A'))
    await createProcess(cookies, 'Vendas', flowXml('B'))

    const searched = await list(cookies, '?search=Compras')
    const foreign = await list(other.cookies, '?perPage=100')
    const invalid = [
      await list(cookies, '?perPage=101'),
      await list(cookies, '?order-title=x'),
    ]

    expect(searched.body.meta.total).toBe(1)
    expect(searched.body.data[0]).toMatchObject({ _id: purchases, xml: '' })
    expect(foreign.body.data).toEqual([])
    for (const response of invalid) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
