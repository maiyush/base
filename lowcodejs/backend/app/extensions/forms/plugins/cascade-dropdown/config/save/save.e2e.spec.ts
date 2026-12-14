import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import {
  cascadeConfig,
  configUrl,
  provisionCascade,
  resetCascade,
} from '#tests/cascade-api-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import { MINIMAL_TABLE_PUT, provisionTable } from '#tests/table-api-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Store the cascading dropdown config in the API suite (PLG-01): the
 * server normalizes the config, each field outside the rule has its code, a
 * body outside the schema is 422, and the renamed or trashed table behaves
 * as the use-case says.
 */
describe('E2E Cascade Dropdown Config Save', () => {
  beforeEach(async () => {
    await resetCascade()
  })

  function save(
    cookies: string[],
    url: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server).put(url).set('Cookie', cookies).send(body)
  }

  it('stores with default widths and filters; parent and child by slug are rewritten with the real id', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)

    const saved = await save(
      cookies,
      configUrl(cascade),
      cascadeConfig(cascade),
    )
    const bySlug = await save(
      cookies,
      configUrl(cascade),
      cascadeConfig(cascade, {
        parentFieldId: 'x-nao-existe',
        childFieldId: 'y-nao-existe',
      }),
    )

    expect(saved.statusCode).toBe(200)
    expect(saved.body).toMatchObject({
      targetTableSlug: cascade.cadastro.slug,
      targetFieldId: cascade.field.cidade,
      targetFieldSlug: 'cidade',
      sourceTableSlug: cascade.cidades.slug,
      parentFieldId: cascade.field.parentEstado,
      childFieldId: cascade.field.childEstado,
      enabled: true,
      parentWidth: 30,
      childWidth: 70,
      filters: [],
    })
    expect(bySlug.statusCode).toBe(200)
    expect(bySlug.body).toMatchObject({
      parentFieldId: cascade.field.parentEstado,
      childFieldId: cascade.field.childEstado,
    })
  })

  it('each field outside the rule has its code', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    const config = (over: Record<string, unknown>): Record<string, unknown> =>
      cascadeConfig(cascade, over)
    const filter = (
      over: Record<string, unknown>,
    ): Record<string, unknown> => ({
      id: 'f',
      fieldId: cascade.cidades.nameId,
      fieldSlug: 'nome',
      fieldType: 'TEXT_SHORT',
      operator: 'equals',
      value: 'x',
      ...over,
    })
    const cases: Array<[string, Record<string, unknown>, string]> = [
      [cascade.cadastro.nameId, config({}), '400 FIELD_MUST_BE_RELATIONSHIP'],
      [MISSING_ID, config({}), '404 FIELD_NOT_FOUND'],
      [
        cascade.field.cidade,
        config({ sourceTableSlug: cascade.estados.slug }),
        '400 SOURCE_TABLE_MISMATCH',
      ],
      [
        cascade.field.cidade,
        config({ parentFieldId: MISSING_ID, parentFieldSlug: 'nao-existe' }),
        '400 INVALID_PARENT_FIELD',
      ],
      [
        cascade.field.cidade,
        config({
          parentFieldId: cascade.cadastro.nameId,
          parentFieldSlug: 'nome',
        }),
        '400 UNSUPPORTED_PARENT_FIELD_TYPE',
      ],
      [
        cascade.field.cidade,
        config({ childFieldId: MISSING_ID, childFieldSlug: 'nao-existe' }),
        '400 INVALID_CHILD_FIELD',
      ],
      [
        cascade.field.cidade,
        config({
          childFieldId: cascade.cidades.nameId,
          childFieldSlug: 'nome',
        }),
        '400 UNSUPPORTED_CHILD_FIELD_TYPE',
      ],
      // Parent in Cidades, child in Estados: they do not point to the same table.
      [
        cascade.field.cidade,
        config({
          parentFieldId: cascade.field.cidadeDois,
          parentFieldSlug: 'cidade-dois',
        }),
        '400 CASCADE_RELATIONSHIP_MISMATCH',
      ],
      [
        cascade.field.cidade,
        config({
          filters: [filter({ fieldId: MISSING_ID, fieldSlug: 'nao-existe' })],
        }),
        '400 INVALID_FILTER_FIELD',
      ],
      [
        cascade.field.cidade,
        config({
          filters: [
            filter({
              fieldId: cascade.field.foto,
              fieldSlug: 'foto',
              fieldType: 'FILE',
            }),
          ],
        }),
        '400 UNSUPPORTED_FILTER_FIELD_TYPE',
      ],
    ]

    for (const [field, body, expected] of cases) {
      const response = await save(cookies, configUrl(cascade, field), body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe(expected)
    }
  })

  it('body outside the schema 422; blank table 422; non-existent or hidden 404; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'cascata-comum',
      groupName: 'Comum',
      permissionSlugs: [],
      email: 'cascata-comum@lowcodejs.test',
    })
    const filter = {
      id: 'f',
      fieldId: cascade.cidades.nameId,
      fieldSlug: 'nome',
      fieldType: 'TEXT_SHORT',
      operator: 'equals',
      value: 'x',
    }
    const invalid = [
      cascadeConfig(cascade, {
        filters: Array.from({ length: 51 }, (_, index) => ({
          ...filter,
          id: `f${index}`,
        })),
      }),
      cascadeConfig(cascade, {
        filters: [
          {
            ...filter,
            values: Array.from({ length: 201 }, (_, index) => `v${index}`),
          },
        ],
      }),
      cascadeConfig(cascade, { filters: [{ ...filter, operator: 'regex' }] }),
      cascadeConfig(cascade, { parentWidth: 0 }),
      { sourceTableSlug: cascade.cidades.slug },
    ]

    for (const body of invalid) {
      const response = await save(cookies, configUrl(cascade), body)
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
    const blank = await save(
      cookies,
      configUrl(cascade, cascade.field.cidade, '%20'),
      cascadeConfig(cascade),
    )
    const missing = await save(
      cookies,
      configUrl(cascade, cascade.field.cidade, 'nao-existe-cascata'),
      cascadeConfig(cascade),
    )
    const forbidden = await save(
      common.cookies,
      configUrl(cascade),
      cascadeConfig(cascade),
    )
    const anonymous = await supertest(kernel.server)
      .put(configUrl(cascade))
      .send(cascadeConfig(cascade))

    expect(`${blank.statusCode} ${blank.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    // A table the account does not see answers as non-existent (TABLE_HIDDEN).
    expect(`${forbidden.statusCode} ${forbidden.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
  })

  it('sourceTableId of another table is rewritten with the source id', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)

    const response = await save(
      cookies,
      configUrl(cascade),
      cascadeConfig(cascade, { sourceTableId: cascade.estados._id }),
    )

    expect(response.statusCode).toBe(200)
    expect(response.body.sourceTableId).toBe(cascade.cidades._id)
  })

  it('renaming the target table does not orphan the config', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    await save(cookies, configUrl(cascade), cascadeConfig(cascade))

    const renamed = await supertest(kernel.server)
      .put(`/tables/${cascade.cadastro.slug}`)
      .set('Cookie', cookies)
      .send({ ...MINIMAL_TABLE_PUT, name: 'Cadastro Renomeado' })
    const shown = await supertest(kernel.server)
      .get(configUrl(cascade, cascade.field.cidade, renamed.body.slug))
      .set('Cookie', cookies)

    expect(renamed.statusCode).toBe(200)
    expect(shown.statusCode).toBe(200)
    expect(shown.body).toMatchObject({ targetFieldId: cascade.field.cidade })
  })

  it('source in the trash 404 SOURCE_TABLE_NOT_FOUND and the config becomes empty; target in the trash 404 TABLE_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cascade = await provisionCascade(cookies)
    const fonte = await provisionTable(cookies, 'Fonte Lixeira')
    const alvo = await provisionTable(cookies, 'Alvo Lixeira')
    const fonteEstado = await relateTables(cookies, fonte, cascade.estados, {
      name: 'Estado',
    })
    const ref = await relateTables(cookies, alvo, fonte, { name: 'Ref' })
    const alvoEstado = await relateTables(cookies, alvo, cascade.estados, {
      name: 'Estado',
    })
    const body = {
      sourceTableId: fonte._id,
      sourceTableSlug: fonte.slug,
      parentFieldId: alvoEstado.fieldId,
      parentFieldSlug: 'estado',
      childFieldId: fonteEstado.fieldId,
      childFieldSlug: 'estado',
    }
    const url = configUrl(cascade, ref.fieldId, alvo.slug)
    const trash = (slug: string): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/${slug}/archive`)
        .set('Cookie', cookies)

    const saved = await save(cookies, url, body)
    await trash(fonte.slug)
    const sourceTrashed = await save(cookies, url, body)
    const incoherent = await supertest(kernel.server)
      .get(url)
      .set('Cookie', cookies)
    await trash(alvo.slug)
    const targetTrashed = await save(cookies, url, body)

    expect(saved.statusCode).toBe(200)
    expect(`${sourceTrashed.statusCode} ${sourceTrashed.body.code}`).toBe(
      '404 SOURCE_TABLE_NOT_FOUND',
    )
    expect(incoherent.body ?? null).toBeNull()
    expect(`${targetTrashed.statusCode} ${targetTrashed.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
  })
})
