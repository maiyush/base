import { FIELD_TYPE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addGroupField,
  addRow,
  provisionGroupTable,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import { fieldPayload, seedGroupTable } from '#tests/table-seed-fixtures'

const base = '/tables/pedidos/groups/itens/fields'

describe('E2E Group Field Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/groups/:groupSlug/fields', () => {
    it('creates the field and stores it in the group _schema inside the parent table', async () => {
      const { cookies, table } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send(fieldPayload({ name: 'Quantidade', slug: 'quantidade' }))

      expect(response.statusCode).toBe(201)
      expect(response.body.slug).toBe('quantidade')
      // `tableSlug`/`groupSlug` come from the route and do not enter the document.
      expect(response.body).not.toHaveProperty('tableSlug')
      expect(response.body).not.toHaveProperty('groupSlug')

      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.groups[0]._schema).toHaveProperty('quantidade')
    })

    it('409 FIELD_ALREADY_EXIST for a slug the group already has', async () => {
      const { cookies } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send(fieldPayload({ name: 'Descrição', slug: 'descricao' }))

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('FIELD_ALREADY_EXIST')
    })

    it('400 FIELD_TYPE_NOT_ALLOWED_IN_GROUP for a group inside a group', async () => {
      const { cookies } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send(
          fieldPayload({
            name: 'Subgrupo',
            slug: 'subgrupo',
            type: FIELD_TYPE.FIELD_GROUP,
          }),
        )

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FIELD_TYPE_NOT_ALLOWED_IN_GROUP')
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post('/tables/pedidos/groups/nao-existe/fields')
        .set('Cookie', cookies)
        .send(fieldPayload({ name: 'Quantidade', slug: 'quantidade' }))

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedGroupTable('pedidos')
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', outsider.cookies)
        .send(fieldPayload({ name: 'Quantidade', slug: 'quantidade' }))

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post(base)
        .send(fieldPayload({ name: 'Quantidade', slug: 'quantidade' }))

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Group Field Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 409 FIELD_ALREADY_EXIST and writes nothing', async () => {
    const { cookies } = await seedGroupTable('pedidos')
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send(fieldPayload({ name: 'Descrição', slug: 'descricao' }))

    expect(response.statusCode).toBe(409)
    expect(response.body.errors).toHaveProperty('slug')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies } = await seedGroupTable('pedidos')
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({
        ...fieldPayload({ name: 'Quantidade', slug: 'quantidade' }),
        type: 'NADA',
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('type')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.CREATE_FIELD])
    await seedGroupTable('pedidos', undefined, viewer.permissions)
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', viewer.cookies)
      .send(fieldPayload({ name: 'Quantidade', slug: 'quantidade' }))

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })
})

/** The subfield cases of the API suite (GFLD-01) over a table created through the route. */
describe('E2E Group Field Create over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function post(
    cookies: string[],
    slug: string,
    group: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/groups/${group}/fields`)
      .set('Cookie', cookies)
      .send({ permissions: PUBLIC_FIELD_PERMISSIONS, ...body })
  }

  it('the subfield goes to the group and table _schema, and stays out of fields and the orders', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Ciclo')

    const created = await post(cookies, table.slug, 'itens', {
      name: 'Obs',
      type: 'TEXT_LONG',
    })

    expect(created.statusCode).toBe(201)
    expect(created.body.slug).toBe('obs')
    const show = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', cookies)
    const group = show.body.groups.find(
      (item: { slug: string }) => item.slug === 'itens',
    )
    expect(Object.keys(group._schema)).toContain('obs')
    expect(JSON.stringify(show.body._schema)).toContain('"obs"')
    const id = String(created.body._id)
    for (const key of [
      'fields',
      'fieldOrderList',
      'fieldOrderForm',
      'fieldOrderFilter',
      'fieldOrderDetail',
    ])
      expect(
        show.body[key].map((item: unknown) => JSON.stringify(item)).join(','),
        key,
      ).not.toContain(id)
  })

  it('two subfields created in the same second store both values', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Grupo Valor')
    await addField(cookies, table.slug, {
      name: 'Itens',
      type: 'FIELD_GROUP',
      multiple: true,
    })
    await addGroupField(cookies, table.slug, 'itens', {
      name: 'Aa',
      type: 'TEXT_SHORT',
    })
    await addGroupField(cookies, table.slug, 'itens', {
      name: 'Bb',
      type: 'TEXT_SHORT',
    })

    const rowId = await addRow(cookies, table.slug, {
      nome: 'r1',
      itens: [{ aa: '1', bb: '2' }],
    })
    const row = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', cookies)

    expect(row.body.itens[0]).toMatchObject({ aa: '1', bb: '2' })
  })

  it.each(['RELATIONSHIP', 'REACTION', 'EVALUATION'])(
    'type %s in the group answers 400 FIELD_TYPE_NOT_ALLOWED_IN_GROUP with the field',
    async (type) => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionGroupTable(cookies, 'Grupo Neg')

      const response = await post(cookies, table.slug, 'itens', {
        name: `Proibido ${type}`,
        type,
      })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FIELD_TYPE_NOT_ALLOWED_IN_GROUP')
      expect(response.body.errors).toHaveProperty('type')
    },
  )

  it('invalid slug 400, slug of a subfield in the trash 409 and repeated options 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Neg')
    const trashed = await addGroupField(cookies, table.slug, 'itens', {
      name: 'Lixo',
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .post(`/tables/${table.slug}/groups/itens/fields/${trashed._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const symbols = await post(cookies, table.slug, 'itens', {
      name: '!!',
      type: 'TEXT_SHORT',
    })
    const reused = await post(cookies, table.slug, 'itens', {
      name: 'Lixo',
      type: 'TEXT_SHORT',
    })
    const repeated = await post(cookies, table.slug, 'itens', {
      name: 'Cores',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'a' },
      ],
    })

    expect(symbols.statusCode).toBe(400)
    expect(symbols.body.code).toBe('INVALID_FIELD_SLUG')
    expect(reused.statusCode).toBe(409)
    expect(reused.body.code).toBe('FIELD_ALREADY_EXIST')
    expect(reused.body.errors).toHaveProperty('slug')
    expect(repeated.statusCode).toBe(409)
    expect(repeated.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
  })

  it('a parent group in the trash answers 403 GROUP_IS_TRASHED; a long group slug is refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Grupo Lixo')
    const parent = await addField(cookies, table.slug, {
      name: 'Pai',
      type: 'FIELD_GROUP',
      multiple: true,
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${parent._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const trashed = await post(cookies, table.slug, 'pai', {
      name: 'Filho',
      type: 'TEXT_SHORT',
    })
    const long = await post(cookies, table.slug, 'g'.repeat(256), {
      name: 'Xy',
      type: 'TEXT_SHORT',
    })

    expect(trashed.statusCode).toBe(403)
    expect(trashed.body.code).toBe('GROUP_IS_TRASHED')
    expect([400, 422]).toContain(long.statusCode)
  })
})
