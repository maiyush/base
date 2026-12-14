import { FIELD_FORMAT, FIELD_TYPE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addGroupField,
  addRow,
  fieldPutBody,
  provisionGroupTable,
} from '#tests/table-api-fixtures'
import { fieldPayload, seedGroupTable } from '#tests/table-seed-fixtures'

describe('E2E Group Field Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('renaming a group field takes the items data along', async () => {
    // The rename only changed the schema: the value stayed under the old key —
    // invisible in Mongo, an empty new column in Postgres. The root field already
    // renamed the data; the group one did not.
    const { cookies, table, inner } = await seedGroupTable('renomeados')

    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ titulo: 'Um', itens: [{ descricao: 'guardado' }] })
    expect(created.statusCode).toBe(201)

    const renamed = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({ ...fieldPayload({ name: 'Detalhe', slug: 'detalhe' }) })
    expect(renamed.statusCode).toBe(200)
    expect(renamed.body.slug).toBe('detalhe')

    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(shown.body.itens[0].detalhe).toBe('guardado')
    expect(shown.body.itens[0]).not.toHaveProperty('descricao')
  })

  it('a format incompatible with the stored items answers 409 before storing', async () => {
    // The root field goes through FieldDataCheck; the group one did not. In
    // Postgres the child table column would refuse the ALTER COLUMN TYPE on the
    // next open(), and the whole table stayed locked by the already
    // persisted edit.
    const { cookies, table, inner } = await seedGroupTable('incompativeis', [
      {
        name: 'Codigo',
        slug: 'codigo',
      },
    ])

    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ titulo: 'Um', itens: [{ codigo: 'ABC-1' }] })
    expect(created.statusCode).toBe(201)

    const changed = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({
          name: 'Codigo',
          slug: 'codigo',
          format: FIELD_FORMAT.INTEGER,
        }),
      })
    expect(changed.statusCode).toBe(409)
    expect(changed.body.code).toBe('FIELD_TYPE_CHANGE_INCOMPATIBLE')

    // Nothing stored: the field stays without format and the table keeps answering.
    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(shown.body.itens[0].codigo).toBe('ABC-1')
  })

  it('refuses to turn a PASSWORD subfield with stored hashes into plain text', async () => {
    // The group-item mask follows the subfield's format: changing it away from
    // PASSWORD sent every stored bcrypt hash out on row reads.
    const { cookies, table, inner } = await seedGroupTable('segredos-grupo', [
      { name: 'Senha', slug: 'senha', format: FIELD_FORMAT.PASSWORD },
    ])
    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ titulo: 'Um', itens: [{ senha: 'segredo-123' }] })
    expect(created.statusCode).toBe(201)

    const changed = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({
          name: 'Senha',
          slug: 'senha',
          format: FIELD_FORMAT.ALPHA_NUMERIC,
        }),
      })
    expect(changed.statusCode).toBe(409)
    expect(changed.body.code).toBe('FIELD_PASSWORD_HAS_VALUES')

    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(String(shown.body.itens[0].senha)).not.toMatch(/^\$2[aby]\$/)
  })

  it('a locked group field accepts changing only the width with an empty default list', async () => {
    // The client resends [] where the field keeps null. The group update
    // compared without treating [] as empty and answered FIELD_LOCKED. ('' does not
    // arrive: Zod converts an empty string into null.)
    const { cookies, table, inner } = await seedGroupTable('travados', [
      {
        name: 'Codigo',
        slug: 'codigo',
        locked: true,
      },
    ])

    const updated = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({
          name: 'Codigo',
          slug: 'codigo',
          defaultValue: [],
          widthInForm: 50,
        }),
      })
    expect(updated.statusCode).toBe(200)
    expect(updated.body.widthInForm).toBe(50)
  })
  it('locked field answers 403 FIELD_LOCKED before validating the type', async () => {
    const { cookies, table, inner } = await seedGroupTable('travados', [
      { name: 'Codigo', slug: 'codigo', locked: true },
    ])

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({ name: 'Codigo', slug: 'codigo' }),
        type: FIELD_TYPE.FIELD_GROUP,
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FIELD_LOCKED')
  })
})

describe('E2E Group Field Update refusals', () => {
  const base = '/tables/pedidos/groups/itens/fields'

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 FIELD_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedGroupTable('pedidos')

    const response = await supertest(kernel.server)
      .put(`${base}/507f1f77bcf86cd799439011`)
      .set('Cookie', cookies)
      .send(fieldPayload({ name: 'Detalhe', slug: 'detalhe' }))

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('answers the same 404 for a parent table field and keeps it unchanged', async () => {
    const { cookies } = await seedGroupTable('pedidos')
    const parent = await stores.fields.collection().findOne({ slug: 'titulo' })
    expect(parent).not.toBeNull()

    const response = await supertest(kernel.server)
      .put(`${base}/${parent?._id.toHexString()}`)
      .set('Cookie', cookies)
      .send(fieldPayload({ name: 'Detalhe', slug: 'detalhe' }))

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
    const stored = await stores.fields
      .collection()
      .findOne({ _id: parent?._id })
    expect(stored?.slug).toBe('titulo')
  })

  it('answers 422 VALIDATION_ERROR naming the field and keeps it unchanged', async () => {
    const { cookies, inner } = await seedGroupTable('pedidos')
    const fieldId = itemAt(inner, 0)._id

    const response = await supertest(kernel.server)
      .put(`${base}/${fieldId}`)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({ name: 'Detalhe', slug: 'detalhe' }),
        type: 'NADA',
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('type')
    const stored = await stores.fields.collection().findOne({ _id: fieldId })
    expect(stored?.slug).toBe('descricao')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps it unchanged', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_FIELD])
    const { inner } = await seedGroupTable(
      'pedidos',
      undefined,
      viewer.permissions,
    )
    const fieldId = itemAt(inner, 0)._id

    const response = await supertest(kernel.server)
      .put(`${base}/${fieldId}`)
      .set('Cookie', viewer.cookies)
      .send(fieldPayload({ name: 'Detalhe', slug: 'detalhe' }))

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: fieldId })
    expect(stored?.slug).toBe('descricao')
  })

  it('answers 401 without a session', async () => {
    const { inner } = await seedGroupTable('pedidos')

    const response = await supertest(kernel.server)
      .put(`${base}/${itemAt(inner, 0)._id}`)
      .send(fieldPayload({ name: 'Detalhe', slug: 'detalhe' }))

    expect(response.statusCode).toBe(401)
  })
})

/** The subfield edit cases of the API suite (GFLD-01) over a table created through the route. */
describe('E2E Group Field Update over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  async function current(
    cookies: string[],
    slug: string,
    id: string,
  ): Promise<Record<string, unknown>> {
    return (
      await supertest(kernel.server)
        .get(`/tables/${slug}/groups/itens/fields/${id}`)
        .set('Cookie', cookies)
    ).body
  }

  function put(
    cookies: string[],
    slug: string,
    id: string,
    body: Record<string, unknown>,
    group = 'itens',
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`/tables/${slug}/groups/${group}/fields/${id}`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('honors the body slug', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Slug')
    const qtd = await current(cookies, table.slug, table.sub.qtd)

    const response = await put(
      cookies,
      table.slug,
      table.sub.qtd,
      fieldPutBody(qtd, { slug: 'quantidade' }),
    )

    expect(response.statusCode).toBe(200)
    expect(response.body.slug).toBe('quantidade')
  })

  it('refuses a type outside the group, trashing a native, unique with repeated values, invalid slug, name in use, repeated options and a body without type', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Put Neg')
    const code = await addGroupField(cookies, table.slug, 'itens', {
      name: 'Cod',
      type: 'TEXT_SHORT',
    })
    await addRow(cookies, table.slug, {
      nome: 'r',
      itens: [
        { descricao: 'd1', cod: 'abc' },
        { descricao: 'd2', cod: 'abc' },
      ],
    })
    const list: Array<{
      _id: string
      name: string
      type: string
      native?: boolean
    }> = (
      await supertest(kernel.server)
        .get(`/tables/${table.slug}/groups/itens/fields`)
        .set('Cookie', cookies)
    ).body
    const native = list.find((field) => field.native)
    const codeNow = await current(cookies, table.slug, code._id)

    const relationship = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow, { type: 'RELATIONSHIP' }),
    )
    const nativeTrash = await put(cookies, table.slug, String(native?._id), {
      name: native?.name,
      type: native?.type,
      trashed: true,
    })
    const unique = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow, {
        validations: [{ rule: 'IS_UNIQUE', config: {} }],
      }),
    )
    const symbols = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow, { name: '!!', slug: '!!' }),
    )
    const taken = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow, { name: 'Qtd', slug: undefined }),
    )
    const repeated = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow, {
        type: 'DROPDOWN',
        dropdown: [
          { id: 'a', label: 'A' },
          { id: 'b', label: 'a' },
        ],
      }),
    )
    const untyped = await put(cookies, table.slug, code._id, {
      name: 'Sem Tipo',
    })
    const noGroup = await put(
      cookies,
      table.slug,
      code._id,
      fieldPutBody(codeNow),
      'nao-existe',
    )

    expect(relationship.statusCode).toBe(400)
    expect(relationship.body.code).toBe('FIELD_TYPE_NOT_ALLOWED_IN_GROUP')
    expect(nativeTrash.statusCode).toBe(403)
    expect(nativeTrash.body.code).toBe('NATIVE_FIELD_CANNOT_BE_TRASHED')
    expect(unique.statusCode).toBe(409)
    expect(unique.body.code).toBe('FIELD_UNIQUE_CONFLICT')
    expect(symbols.statusCode).toBe(400)
    expect(symbols.body.code).toBe('INVALID_FIELD_SLUG')
    expect(taken.statusCode).toBe(409)
    expect(taken.body.code).toBe('FIELD_ALREADY_EXIST')
    expect(repeated.statusCode).toBe(409)
    expect(repeated.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
    expect(untyped.statusCode).toBe(422)
    expect(noGroup.statusCode).toBe(404)
    expect(noGroup.body.code).toBe('GROUP_NOT_FOUND')
  })

  it('a long subfield id is refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Put Longo')

    const response = await put(cookies, table.slug, 'a'.repeat(256), {
      name: 'Xy',
      type: 'TEXT_SHORT',
    })

    expect([400, 422]).toContain(response.statusCode)
  })
})
