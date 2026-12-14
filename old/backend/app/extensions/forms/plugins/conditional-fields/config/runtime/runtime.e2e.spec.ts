import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CONDITIONAL,
  provisionConditional,
  resetConditional,
} from '#tests/conditional-api-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'

/**
 * The rules runtime in the API suite (PLG-02): only `rules`, `tableId` and
 * `tableSlug`; a table without a public CREATE_ROW refuses the visitor; the visitor
 * does not tell a non-existent slug from a private table; a blank slug is never
 * 500; and with the plugin off the route answers 404.
 */
describe('E2E Conditional Fields Runtime Route', () => {
  beforeEach(async () => {
    await resetConditional()
  })

  function runtime(slug: string, cookies: string[] = []): supertest.Test {
    return supertest(kernel.server)
      .get(`${CONDITIONAL}/${slug}/runtime`)
      .set('Cookie', cookies)
  }

  it('the owner gets only the three keys; private table and non-existent slug give 401 to the visitor', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)
    const { slug } = conditional.table

    const owner = await runtime(slug, cookies)
    const anonymous = await runtime(slug)
    const missing = await runtime('nao-existe-cond')
    const blank = [await runtime('%20'), await runtime('%20', cookies)]

    expect(owner.statusCode).toBe(200)
    expect(Object.keys(owner.body).sort()).toEqual([
      'rules',
      'tableId',
      'tableSlug',
    ])
    expect(owner.body.rules).toEqual([])
    for (const response of [anonymous, missing]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '401 AUTHENTICATION_REQUIRED',
      )
    }
    for (const response of blank) {
      expect(response.statusCode).toBeGreaterThanOrEqual(400)
      expect(response.statusCode).toBeLessThan(500)
    }
  })

  it('plugin desligado: 404 EXTENSION_NOT_ACTIVE', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)
    await setExtensionEnabled({
      extensionId: 'conditional-fields',
      enabled: false,
    })

    const response = await runtime(conditional.table.slug, cookies)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '404 EXTENSION_NOT_ACTIVE',
    )
  })
})
