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

/**
 * The parent options in the API suite (PLG-01): the values of the source's child
 * field, in label order and filtered by the search; empty with the config
 * off; the route's source must be the config's.
 */
describe('E2E Cascade Dropdown Parent Options', () => {
  beforeEach(async () => {
    await resetCascade()
  })

  function list(cookies: string[], url: string): supertest.Test {
    return supertest(kernel.server).get(url).set('Cookie', cookies)
  }

  it('sorts by label, searches and empties with the config off', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    const url = optionsUrl(cascade, 'parent-options')
    await supertest(kernel.server)
      .put(configUrl(cascade))
      .set('Cookie', cookies)
      .send(cascadeConfig(cascade))

    const all = await list(cookies, url)
    const pa = await list(cookies, `${url}?search=pa`)
    const par = await list(cookies, `${url}?search=par`)
    await supertest(kernel.server)
      .put(configUrl(cascade))
      .set('Cookie', cookies)
      .send(cascadeConfig(cascade, { enabled: false }))
    const off = await list(cookies, url)
    const labels = (body: Array<{ label: string }>): string[] =>
      body.map((item) => item.label)

    expect(all.statusCode).toBe(200)
    expect(all.body).toEqual([
      { value: cascade.row.amapa, label: 'Amapa' },
      { value: cascade.row.para, label: 'Para' },
    ])
    expect(labels(pa.body)).toEqual(['Amapa', 'Para'])
    expect(labels(par.body)).toEqual(['Para'])
    expect(off.body).toEqual([])
  })

  it('long search 422, swapped source 400, non-existent source 404, blank 422, visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await supertest(kernel.server)
      .put(configUrl(cascade))
      .set('Cookie', cookies)
      .send(cascadeConfig(cascade))
    const at = (source: string): string =>
      optionsUrl(cascade, 'parent-options', cascade.field.cidade, source)

    const longSearch = await list(
      cookies,
      `${optionsUrl(cascade, 'parent-options')}?search=${'x'.repeat(256)}`,
    )
    const otherSource = await list(cookies, at(cascade.estados.slug))
    const missing = await list(cookies, at('nao-existe-cascata'))
    const blank = await list(cookies, at('%20'))
    const anonymous = await supertest(kernel.server).get(
      optionsUrl(cascade, 'parent-options'),
    )

    expect(
      [longSearch, otherSource, missing, blank, anonymous].map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '422 VALIDATION_ERROR',
      '400 SOURCE_TABLE_MISMATCH',
      '404 TABLE_NOT_FOUND',
      '422 VALIDATION_ERROR',
      '401 AUTHENTICATION_REQUIRED',
    ])
  })
})
