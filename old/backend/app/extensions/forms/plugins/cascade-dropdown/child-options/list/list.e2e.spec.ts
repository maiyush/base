import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import type { Cascade } from '#tests/cascade-api-fixtures'
import {
  cascadeConfig,
  configUrl,
  optionsUrl,
  provisionCascade,
  resetCascade,
} from '#tests/cascade-api-fixtures'

/**
 * The child options in the API suite (PLG-01): the rows of the source of the chosen
 * parent, paginated; the saved filter and the search restrict; empty with the
 * config off; the route's source must be the config's.
 */
describe('E2E Cascade Dropdown Child Options List', () => {
  beforeEach(async () => {
    await resetCascade()
  })

  function list(cookies: string[], url: string): supertest.Test {
    return supertest(kernel.server).get(url).set('Cookie', cookies)
  }

  function saveConfig(
    cookies: string[],
    cascade: Cascade,
    over: Record<string, unknown> = {},
  ): supertest.Test {
    return supertest(kernel.server)
      .put(configUrl(cascade))
      .set('Cookie', cookies)
      .send(cascadeConfig(cascade, over))
  }

  it('parent rows, paginated; saved filter, search and disabled config restrict', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    const url = `${optionsUrl(cascade, 'child-options')}?parentValue=${cascade.row.para}`
    await saveConfig(cookies, cascade)

    const page = await list(cookies, `${url}&page=1&perPage=20`)
    const second = await list(cookies, `${url}&page=2&perPage=1`)
    const searched = await list(cookies, `${url}&search=zzz-nada`)
    await saveConfig(cookies, cascade, {
      filters: [
        {
          id: 'f1',
          fieldId: cascade.cidades.nameId,
          fieldSlug: 'nome',
          fieldType: 'TEXT_SHORT',
          operator: 'contains',
          value: 'Bel',
        },
      ],
    })
    const filtered = await list(cookies, url)
    await saveConfig(cookies, cascade, { enabled: false })
    const off = await list(cookies, url)
    const ids = (body: { data: Array<{ _id: string }> }): string[] =>
      body.data.map((row) => row._id).sort()

    expect(page.statusCode).toBe(200)
    expect(ids(page.body)).toEqual(
      [cascade.row.belem, cascade.row.ananindeua].sort(),
    )
    expect(page.body.meta).toMatchObject({
      total: 2,
      page: 1,
      perPage: 20,
      lastPage: 1,
      firstPage: 1,
    })
    expect(second.body.data).toHaveLength(1)
    expect(second.body.meta).toMatchObject({ total: 2, lastPage: 2 })
    expect(searched.body.data).toEqual([])
    expect(ids(filtered.body)).toEqual([cascade.row.belem])
    expect(off.body.data).toEqual([])
  })

  it('without parent or high perPage 422, swapped source 400, non-existent 404, blank 422, visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await saveConfig(cookies, cascade)
    const query = `?parentValue=${cascade.row.para}`
    const at = (source: string): string =>
      `${optionsUrl(cascade, 'child-options', cascade.field.cidade, source)}${query}`

    const responses = [
      await list(cookies, optionsUrl(cascade, 'child-options')),
      await list(
        cookies,
        `${optionsUrl(cascade, 'child-options')}${query}&perPage=101`,
      ),
      await list(cookies, at(cascade.estados.slug)),
      await list(cookies, at('nao-existe-cascata')),
      await list(cookies, at('%20')),
      await supertest(kernel.server).get(
        `${optionsUrl(cascade, 'child-options')}${query}`,
      ),
    ]

    expect(
      responses.map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '422 VALIDATION_ERROR',
      '422 VALIDATION_ERROR',
      '400 SOURCE_TABLE_MISMATCH',
      '404 TABLE_NOT_FOUND',
      '422 VALIDATION_ERROR',
      '401 AUTHENTICATION_REQUIRED',
    ])
  })
})
