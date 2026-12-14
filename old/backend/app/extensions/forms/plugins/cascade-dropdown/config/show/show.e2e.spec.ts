import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  cascadeConfig,
  configUrl,
  optionsUrl,
  provisionCascade,
  resetCascade,
} from '#tests/cascade-api-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'

/**
 * Read the cascading dropdown config in the API suite (PLG-01): what was
 * stored comes back, a field without config is `null`, a disabled config keeps
 * being returned, the field's trash deletes the config, and with the plugin
 * off the four routes answer 404 after the session and
 * table guards.
 */
describe('E2E Cascade Dropdown Config Show', () => {
  beforeEach(async () => {
    await resetCascade()
  })

  function show(cookies: string[], url: string): supertest.Test {
    return supertest(kernel.server).get(url).set('Cookie', cookies)
  }

  function save(
    cookies: string[],
    url: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server).put(url).set('Cookie', cookies).send(body)
  }

  it('reads the stored one, the disabled one and null without config; blank slug or field 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await save(cookies, configUrl(cascade), cascadeConfig(cascade))

    const saved = await show(cookies, configUrl(cascade))
    const none = await show(
      cookies,
      configUrl(cascade, cascade.field.cidadeDois),
    )
    await save(
      cookies,
      configUrl(cascade),
      cascadeConfig(cascade, { enabled: false }),
    )
    const off = await show(cookies, configUrl(cascade))
    const blankSlug = await show(
      cookies,
      configUrl(cascade, cascade.field.cidade, '%20'),
    )
    const blankField = await show(cookies, configUrl(cascade, '%20'))
    const missing = await show(
      cookies,
      configUrl(cascade, cascade.field.cidade, 'nao-existe-cascata'),
    )
    const anonymous = await supertest(kernel.server).get(configUrl(cascade))

    expect(saved.statusCode).toBe(200)
    expect(saved.body).toMatchObject({
      targetFieldId: cascade.field.cidade,
      sourceTableSlug: cascade.cidades.slug,
    })
    expect(none.statusCode).toBe(200)
    expect(none.body ?? null).toBeNull()
    expect(off.body.enabled).toBe(false)
    for (const response of [blankSlug, blankField]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
  })

  it('archiving the target field deletes the config and unarchiving does not bring it back', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await save(cookies, configUrl(cascade), cascadeConfig(cascade))
    const field = `/tables/${cascade.cadastro.slug}/fields/${cascade.field.cidade}`

    const archived = await supertest(kernel.server)
      .patch(`${field}/archive`)
      .set('Cookie', cookies)
    const afterArchive = await show(cookies, configUrl(cascade))
    const unarchived = await supertest(kernel.server)
      .patch(`${field}/unarchive`)
      .set('Cookie', cookies)
    const afterUnarchive = await show(cookies, configUrl(cascade))

    expect(archived.statusCode).toBe(200)
    expect(afterArchive.body ?? null).toBeNull()
    expect(unarchived.statusCode).toBe(200)
    expect(afterUnarchive.body ?? null).toBeNull()
  })

  it('plugin disabled: 404 on the four routes, after session and table', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await setExtensionEnabled({
      extensionId: 'cascade-dropdown',
      enabled: false,
    })
    const parentValue = `?parentValue=${cascade.row.para}`

    const responses = [
      await show(cookies, configUrl(cascade)),
      await save(cookies, configUrl(cascade), cascadeConfig(cascade)),
      await show(cookies, optionsUrl(cascade, 'parent-options')),
      await show(
        cookies,
        `${optionsUrl(cascade, 'child-options')}${parentValue}`,
      ),
    ]
    const anonymous = await supertest(kernel.server).get(configUrl(cascade))
    const missing = await show(
      cookies,
      configUrl(cascade, cascade.field.cidade, 'nao-existe-cascata'),
    )

    for (const response of responses) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 EXTENSION_NOT_ACTIVE',
      )
    }
    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
  })
})
