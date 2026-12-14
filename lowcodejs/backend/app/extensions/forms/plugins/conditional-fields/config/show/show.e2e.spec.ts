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

/**
 * Read the conditional field rules in the API suite (PLG-02): without config, the
 * empty shape; with config, the rules as they were stored; the table's trash
 * does not delete the config, the permanent deletion does; and the route refuses
 * a visitor, a non-existent table and a disabled plugin.
 */
describe('E2E Conditional Fields Config Show', () => {
  beforeEach(async () => {
    await resetConditional()
  })

  function show(cookies: string[], slug: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${CONDITIONAL}/${slug}/config`)
      .set('Cookie', cookies)
  }

  it('empty without config; with config, the rules in the stored order', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)
    const { slug } = conditional.table

    const empty = await show(cookies, slug)
    await supertest(kernel.server)
      .put(`${CONDITIONAL}/${slug}/config`)
      .set('Cookie', cookies)
      .send({ rules: conditionalRules(conditional) })
    const saved = await show(cookies, slug)

    expect(empty.statusCode).toBe(200)
    expect(empty.body).toEqual({
      tableId: conditional.table._id,
      tableSlug: slug,
      rules: [],
    })
    expect(saved.body.rules[1].showFieldIds).toEqual([conditional.field.obs])
  })

  it('the table trash keeps the config; the permanent deletion deletes it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies, 'Cond Del')
    const { slug } = conditional.table
    await supertest(kernel.server)
      .put(`${CONDITIONAL}/${slug}/config`)
      .set('Cookie', cookies)
      .send({ rules: conditionalRules(conditional) })

    await supertest(kernel.server)
      .patch(`/tables/${slug}/archive`)
      .set('Cookie', cookies)
    const trashed = await show(cookies, slug)
    const removed = await supertest(kernel.server)
      .delete(`/tables/${slug}`)
      .set('Cookie', cookies)
    const again = await provisionConditional(cookies, 'Cond Del')
    const recreated = await show(cookies, again.table.slug)

    expect(trashed.body.rules).toHaveLength(2)
    expect(removed.statusCode).toBe(204)
    expect(again.table.slug).toBe(slug)
    expect(recreated.body.rules).toEqual([])
  })

  it('visitor 401, non-existent table 404, blank slug 4xx, plugin disabled 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const conditional = await provisionConditional(cookies)

    const anonymous = await supertest(kernel.server).get(
      `${CONDITIONAL}/${conditional.table.slug}/config`,
    )
    const missing = await show(cookies, 'nao-existe-cond')
    const blank = await show(cookies, '%20')
    await setExtensionEnabled({
      extensionId: 'conditional-fields',
      enabled: false,
    })
    const disabled = await show(cookies, conditional.table.slug)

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
