import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CONDITIONAL,
  conditionalRules,
  provisionConditional,
  resetConditional,
} from '#tests/conditional-api-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Store the conditional field rules in the API suite (PLG-02): the stored
 * config comes back with the id and the table, each rule out of place has its
 * code, a body outside the schema is 422, and the route refuses a visitor, a
 * non-existent table and a disabled plugin.
 */
describe('E2E Conditional Fields Config Update', () => {
  beforeEach(async () => {
    await resetConditional()
  })

  function put(cookies: string[], slug: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .put(`${CONDITIONAL}/${slug}/config`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('stores the rules with id and table; repeated rule ids are accepted', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)
    const rules = conditionalRules(conditional)

    const saved = await put(cookies, conditional.table.slug, { rules })
    const duplicated = await put(cookies, conditional.table.slug, {
      rules: [rules[0], { ...rules[0] }],
    })

    expect(saved.statusCode).toBe(200)
    expect(saved.body).toMatchObject({
      _id: expect.any(String),
      tableId: conditional.table._id,
      tableSlug: conditional.table.slug,
    })
    expect(saved.body.rules).toHaveLength(2)
    expect(duplicated.statusCode).toBe(200)
  })

  it('each rule out of place has its code; body outside the schema 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)
    const [base] = conditionalRules(conditional)
    const { cpf, tipo } = conditional.field
    const cases: Array<[unknown, string]> = [
      [
        [{ ...base, sourceFieldId: MISSING_ID }],
        '400 CONDITIONAL_FIELD_SOURCE_NOT_FOUND',
      ],
      [
        [{ ...base, sourceFieldSlug: 'cpf' }],
        '400 CONDITIONAL_FIELD_SOURCE_MISMATCH',
      ],
      [
        [{ ...base, sourceValue: 'xx' }],
        '400 CONDITIONAL_FIELD_SOURCE_VALUE_NOT_FOUND',
      ],
      [
        [{ ...base, showFieldIds: [tipo] }],
        '400 CONDITIONAL_FIELD_SOURCE_AS_TARGET',
      ],
      [
        [{ ...base, showFieldIds: [MISSING_ID] }],
        '400 CONDITIONAL_FIELD_TARGET_NOT_FOUND',
      ],
      [
        [{ ...base, showFieldIds: [cpf], hideFieldIds: [cpf] }],
        '400 CONDITIONAL_FIELD_RULE_CONFLICT',
      ],
      [[{ ...base, id: '' }], '422 VALIDATION_ERROR'],
      ['x', '422 VALIDATION_ERROR'],
    ]

    for (const [rules, expected] of cases) {
      const response = await put(cookies, conditional.table.slug, { rules })
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(rules),
      ).toBe(expected)
    }
  })

  it('visitor 401, non-existent table 404, blank slug 4xx, plugin disabled 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)

    const anonymous = await supertest(kernel.server)
      .put(`${CONDITIONAL}/${conditional.table.slug}/config`)
      .send({ rules: [] })
    const missing = await put(cookies, 'nao-existe-cond', { rules: [] })
    const blank = await put(cookies, '%20', { rules: [] })
    await setExtensionEnabled({
      extensionId: 'conditional-fields',
      enabled: false,
    })
    const disabled = await put(cookies, conditional.table.slug, { rules: [] })

    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(blank.statusCode).toBeGreaterThanOrEqual(400)
    expect(blank.statusCode).toBeLessThan(500)
    expect(`${disabled.statusCode} ${disabled.body.code}`).toBe(
      '404 EXTENSION_NOT_ACTIVE',
    )
  })
})
