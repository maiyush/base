import {
  PERMISSION_TARGET,
  ROW_STATUS,
  TABLE_PERMISSION,
  TABLE_STYLE,
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  FIELD_FORMAT,
  TablePresets,
  FieldPresets,
  FIELD_NATIVE_LIST,
  ROW_FILTER,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  allTypesRow,
  provisionAllTypesTable,
  provisionTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

describe('E2E Table Row Paginated Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/paginated', () => {
    it('must list paginated rows successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
      })

      await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/paginated')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toBeInstanceOf(Array)
      expect(response.body.meta).toBeDefined()
    })

    it('excludeDrafts leaves the draft out (relationship selector, V-04)', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      // The natives along, as `POST /tables` does: `status` is one of them.
      const { table } = await seedTable({
        owner: user._id,
        fields: [...FIELD_NATIVE_LIST, fieldPayload()],
      })

      await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Publicado' })
      const rows = await rowCollection(table)
      await rows.insertMany([
        { name: null, status: ROW_STATUS.DRAFT, trashedAt: null },
      ])

      const all = await supertest(kernel.server)
        .get('/tables/products/rows/paginated')
        .set('Cookie', cookies)
      expect(all.body.data).toHaveLength(2)

      const picker = await supertest(kernel.server)
        .get('/tables/products/rows/paginated?excludeDrafts=true')
        .set('Cookie', cookies)
      expect(picker.statusCode).toBe(200)
      expect(picker.body.data).toHaveLength(1)
      expect(picker.body.data[0].name).toBe('Publicado')
    })

    it('must hide a field with list=NOBODY from a non-privileged user', async () => {
      const master = await createAuthenticatedUser()

      const registered = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_FIELD,
          TABLE_PERMISSION.VIEW_ROW,
        ],
      })

      const registeredGroup = await stores.userGroups
        .collection()
        .findOne({ slug: 'registered' })

      const groupBinding = {
        kind: PERMISSION_TARGET.GROUP,
        group: registeredGroup?._id.toString() ?? null,
      }

      await seedTable({
        owner: master.user._id,
        name: 'Secrets',
        slug: 'secrets',
        description: 'Secrets table',
        permissions: {
          [TABLE_PERMISSION.VIEW_TABLE]: groupBinding,
          [TABLE_PERMISSION.VIEW_ROW]: groupBinding,
        },
        fields: [
          fieldPayload(),
          fieldPayload({
            name: 'Secret',
            slug: 'secret',
            // list=NOBODY: hidden on the listing.
            permissions: FieldPresets.permissions(false, true, true),
          }),
        ],
      })

      // The owner (MASTER) creates the row with both values (without a field filter).
      await supertest(kernel.server)
        .post('/tables/secrets/rows')
        .set('Cookie', master.cookies)
        .send({ name: 'Visible', secret: 'classified' })

      // A REGISTERED user (not owner) reads: the secret field must vanish.
      const response = await supertest(kernel.server)
        .get('/tables/secrets/rows/paginated')
        .set('Cookie', registered.cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data.length).toBeGreaterThan(0)
      expect(response.body.data[0].name).toBe('Visible')
      expect(response.body.data[0].secret).toBeUndefined()
    })

    describe('projecao opt-in (?fields)', () => {
      let cookies: string[] = []

      // Two columns: the listing asks for only one and the other cannot come along.
      beforeEach(async () => {
        const auth = await createAuthenticatedUser()
        cookies = auth.cookies
        await seedTable({
          owner: auth.user._id,
          name: 'Cards',
          slug: 'cards',
          description: 'Cards table',
          style: TABLE_STYLE.KANBAN,
          fields: [
            fieldPayload({ name: 'Titulo', slug: 'titulo' }),
            fieldPayload({ name: 'Descricao', slug: 'descricao' }),
          ],
        })

        await supertest(kernel.server)
          .post('/tables/cards/rows')
          .set('Cookie', cookies)
          .send({ titulo: 'Card 1', descricao: 'texto longo' })
      })

      it('returns only the requested fields', async () => {
        const response = await supertest(kernel.server)
          .get('/tables/cards/rows/paginated?fields=titulo')
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(200)
        expect(response.body.data[0].titulo).toBe('Card 1')
        expect(response.body.data[0].descricao).toBeUndefined()
        // Natives always come: the UI depends on them.
        expect(response.body.data[0]._id).toBeDefined()
      })

      it('returns all fields when the parameter does not come', async () => {
        const response = await supertest(kernel.server)
          .get('/tables/cards/rows/paginated')
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(200)
        expect(response.body.data[0].titulo).toBe('Card 1')
        expect(response.body.data[0].descricao).toBe('texto longo')
      })

      it('falls back to the default when no requested slug exists in the table', async () => {
        const response = await supertest(kernel.server)
          .get('/tables/cards/rows/paginated?fields=nada,aqui')
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(200)
        expect(response.body.data[0].titulo).toBe('Card 1')
        expect(response.body.data[0].descricao).toBe('texto longo')
      })
    })
  })

  describe('search over a rich TEXT_LONG', () => {
    // The editor stores the Tiptap JSON document (`frontend.md` §8): the
    // search matches its text, never its structure, in both data drivers.
    it('matches the text of the document and not its structure', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        fields: [
          fieldPayload(),
          fieldPayload({
            name: 'Notes',
            slug: 'notes',
            type: FIELD_TYPE.TEXT_LONG,
            format: FIELD_FORMAT.RICH_TEXT,
          }),
        ],
      })
      const notes = JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Reunião amanhã' }],
          },
        ],
      })
      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Row', notes })
      expect(created.statusCode).toBe(201)

      const search = async (term: string): Promise<number> => {
        const response = await supertest(kernel.server)
          .get('/tables/products/rows/paginated')
          .query({ search: term })
          .set('Cookie', cookies)
        expect(response.statusCode).toBe(200)
        return response.body.data.length
      }

      expect(await search('reuniao')).toBe(1)
      expect(await search('paragraph')).toBe(0)
      expect(await search('type')).toBe(0)
    })
  })

  describe('default table order', () => {
    it('order.field pointing to a field that no longer exists does not bring down the listing', async () => {
      // `table.order.field` is free text and nobody clears it when the field goes away:
      // in Mongo sorting by a non-existent path was a no-op; in Postgres the
      // translator refuses an `ORDER BY` on an unknown column with 501 — the
      // RowQueryService only passes on the default order that still resolves.
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: user._id,
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })
      await stores.tables
        .collection()
        .updateOne(
          { _id: table._id },
          { $set: { order: { field: 'campo-que-saiu', direction: 'asc' } } },
        )
      await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ nome: 'x' })

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/paginated?page=1&perPage=10')
        .set('Cookie', cookies)
      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
    })
  })
})

type RelatedItem = Record<string, unknown>

function isRelatedItem(value: unknown): value is RelatedItem {
  return typeof value === 'object' && value !== null && '_id' in value
}

/** The items of the relationship path; what is not a document stays out. */
function relatedOf(value: unknown): RelatedItem[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRelatedItem)
}

/** The table field by slug, read from the detail. */
async function fieldBySlug(
  cookies: string[],
  tableSlug: string,
  slug: string,
): Promise<{ _id: string; slug: string }> {
  const response = await supertest(kernel.server)
    .get(`/tables/${tableSlug}`)
    .set('Cookie', cookies)
  expect(response.statusCode).toBe(200)
  const fields: Array<{ _id: string; slug: string }> = response.body.fields
  const found = fields.find((field) => field.slug === slug)
  expect(found).toBeDefined()
  return { _id: String(found?._id), slug: String(found?.slug) }
}

/**
 * The REVERSE side of 1:N on the listing. Produtos keeps the FK (OWNS_FK) and arrives
 * populated; Categorias is the mirror side, which does not go through the populate, and
 * returned only the id of each product -- the grid showed the count, never the
 * name. It runs on both databases (`test:e2e` and `test:e2e:postgres`).
 */
describe('E2E Row Paginated - label on the reverse side of the relationship', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.relationshipDefinitions.collection().deleteMany({})
    })
  })

  it('returns each child of the reverse side with the _id and the label field', async () => {
    const { cookies } = await createAuthenticatedUser()

    const categorias = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Categorias' })
    expect(categorias.statusCode).toBe(201)
    const categoriasSlug = String(categorias.body.slug)

    // The table is born with the required `nome` field: it is the label.
    const categoryName = await fieldBySlug(cookies, categoriasSlug, 'nome')

    const products = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Produtos' })
    expect(products.statusCode).toBe(201)
    const productsSlug = String(products.body.slug)

    const productNameSlug = String(
      (await fieldBySlug(cookies, productsSlug, 'nome')).slug,
    )

    // Produto -> one Categoria; Categoria -> several Produtos (1:N). The FK lives
    // in Produtos; the mirror in Categorias is the REVERSE side.
    const link = await supertest(kernel.server)
      .post(`/tables/${productsSlug}/fields`)
      .set('Cookie', cookies)
      .send({
        name: 'Categoria',
        type: FIELD_TYPE.RELATIONSHIP,
        multiple: false,
        relationship: {
          table: { _id: String(categorias.body._id), slug: categoriasSlug },
          field: {
            _id: String(categoryName._id),
            slug: String(categoryName.slug),
          },
          order: 'asc',
          onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
          mirror: { multiple: true, visible: true },
        },
      })
    expect(link.statusCode).toBe(201)
    const linkSlug = String(link.body.slug)

    const categoriaTable = await supertest(kernel.server)
      .get(`/tables/${categoriasSlug}`)
      .set('Cookie', cookies)
    expect(categoriaTable.statusCode).toBe(200)
    const fields: Array<{ slug: string; type: string }> =
      categoriaTable.body.fields
    const mirror = fields.find(
      (field) => field.type === FIELD_TYPE.RELATIONSHIP,
    )
    expect(mirror).toBeDefined()
    const mirrorSlug = String(mirror?.slug)

    const office = await supertest(kernel.server)
      .post(`/tables/${categoriasSlug}/rows`)
      .set('Cookie', cookies)
      .send({ [String(categoryName.slug)]: 'Escritório' })
    expect(office.statusCode).toBe(201)
    const officeId = String(office.body._id)

    const vazia = await supertest(kernel.server)
      .post(`/tables/${categoriasSlug}/rows`)
      .set('Cookie', cookies)
      .send({ [String(categoryName.slug)]: 'Vazia' })
    expect(vazia.statusCode).toBe(201)

    const productIds: string[] = []
    for (const nameValue of ['Caneta', 'Lápis']) {
      const created = await supertest(kernel.server)
        .post(`/tables/${productsSlug}/rows`)
        .set('Cookie', cookies)
        .send({ [productNameSlug]: nameValue, [linkSlug]: [officeId] })
      expect(created.statusCode).toBe(201)
      productIds.push(String(created.body._id))
    }

    const response = await supertest(kernel.server)
      .get(`/tables/${categoriasSlug}/rows/paginated`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const rows: Array<Record<string, unknown>> = response.body.data

    const withChildren = rows.find((row) => row._id === officeId)
    const related = relatedOf(withChildren?.[mirrorSlug])
    expect(related).toHaveLength(2)

    const byId = new Map(related.map((item) => [String(item._id), item]))
    expect(byId.get(itemAt(productIds, 0))?.[productNameSlug]).toBe('Caneta')
    expect(byId.get(itemAt(productIds, 1))?.[productNameSlug]).toBe('Lápis')

    const withoutChildren = rows.find(
      (row) => row._id === String(vazia.body._id),
    )
    expect(withoutChildren?.[mirrorSlug]).toEqual([])

    // The detail goes through the same hydrate.
    const show = await supertest(kernel.server)
      .get(`/tables/${categoriasSlug}/rows/${officeId}`)
      .set('Cookie', cookies)
    expect(show.statusCode).toBe(200)
    const shown = relatedOf(show.body[mirrorSlug])
    expect(shown.map((item) => item[productNameSlug]).sort()).toEqual([
      'Caneta',
      'Lápis',
    ])

    // "Vazio" on the REVERSE side: the parent no child points to.
    const empty = await supertest(kernel.server)
      .get(`/tables/${categoriasSlug}/rows/paginated`)
      .query({ [mirrorSlug]: ROW_FILTER.EMPTY })
      .set('Cookie', cookies)
    expect(empty.statusCode).toBe(200)
    expect(empty.body.data.map((row: { _id: string }) => row._id)).toEqual([
      String(vazia.body._id),
    ])

    // "Vazio" on the FK side: the product without a category.
    const loose = await addRow(cookies, productsSlug, {
      [productNameSlug]: 'Borracha',
    })
    const withoutCategory = await supertest(kernel.server)
      .get(`/tables/${productsSlug}/rows/paginated`)
      .query({ [linkSlug]: ROW_FILTER.EMPTY })
      .set('Cookie', cookies)
    expect(withoutCategory.statusCode).toBe(200)
    expect(
      withoutCategory.body.data.map((row: { _id: string }) => row._id),
    ).toEqual([loose])
  })
})

/**
 * A public table let records be read without a session and without a quota: a script read the
 * tenant's whole database (F2-09). The quota is per IP, only without a session, and one bucket
 * for all anonymous reads of table, record and relation.
 */
describe('E2E Row paginated: anonymous read quota', () => {
  const RULE = 'read-anonymous'

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await resetRateLimit(RULE)
  })
  afterEach(() => resetRateLimit(RULE))

  async function seedPublicTable(): Promise<
    Awaited<ReturnType<typeof createAuthenticatedUser>>
  > {
    const master = await createAuthenticatedUser()
    await seedTable({
      owner: master.user._id,
      name: 'Public List',
      slug: 'public-list',
      permissions: {
        ...TablePresets.defaultPermissions(null),
        [TABLE_PERMISSION.VIEW_TABLE]: {
          kind: PERMISSION_TARGET.PUBLIC,
          group: null,
        },
        [TABLE_PERMISSION.VIEW_ROW]: {
          kind: PERMISSION_TARGET.PUBLIC,
          group: null,
        },
      },
    })
    return master
  }

  it('answers 429 after 120 anonymous reads in the minute', async () => {
    await seedPublicTable()

    for (let attempt = 0; attempt < 120; attempt += 1) {
      const allowed = await supertest(kernel.server).get(
        '/tables/public-list/rows/paginated',
      )
      expect(allowed.statusCode).not.toBe(429)
    }

    const blocked = await supertest(kernel.server).get(
      '/tables/public-list/rows/paginated',
    )

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
  })

  it('whoever has a session does not enter the anonymous quota', async () => {
    const master = await seedPublicTable()

    const response = await supertest(kernel.server)
      .get('/tables/public-list/rows/paginated')
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.headers['x-ratelimit-limit']).toBeUndefined()
  })
})

/**
 * The listing of the API suite (ROW-02) over the "Todos os Tipos" table: twelve
 * marked rows, the last one in the trash.
 */
describe('E2E Row Paginated filters', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  type ListEnv = {
    cookies: string[]
    slug: string
    ids: string[]
    master: string
  }

  async function listEnv(): Promise<ListEnv> {
    const { cookies, user } = await createAuthenticatedUser()
    const other = await createAuthenticatedUserInGroup({
      groupSlug: 'OUTRO_RESPONSAVEL',
      groupName: 'Outro responsavel',
      permissionSlugs: [],
    })
    const table = await provisionAllTypesTable(cookies)
    const ids: string[] = []
    for (let n = 1; n <= 12; n++) {
      const day = String(n).padStart(2, '0')
      ids.push(
        await addRow(
          cookies,
          table.slug,
          allTypesRow({
            nome: `Lista mk ${day}`,
            texto: `mk texto ${n}`,
            cor: [['verde', 'azul'][n % 2]],
            tags: [['a', 'b'], ['a'], ['a']][n % 3],
            'data-br': `2026-09-${day}T12:00:00.000Z`,
            responsavel: [[other.user._id, user._id][n % 2]],
            itens: [{ descricao: `item mk ${n}`, qtd: String(n) }],
          }),
        ),
      )
    }
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${ids[11]}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    return { cookies, slug: table.slug, ids, master: user._id }
  }

  function list(
    env: Pick<ListEnv, 'cookies' | 'slug'>,
    query: Record<string, string | number>,
  ): supertest.Test {
    return supertest(kernel.server)
      .get(`/tables/${env.slug}/rows/paginated`)
      .query(query)
      .set('Cookie', env.cookies)
  }

  const ids = (response: supertest.Response): string[] =>
    response.body.data.map((row: { _id: string }) => row._id)

  it('pages with a coherent meta; case-insensitive search and with a regex character', async () => {
    const env = await listEnv()

    const first = await list(env, { texto: 'mk', page: 1, perPage: 5 })
    const third = await list(env, { texto: 'mk', page: 3, perPage: 5 })
    const fourth = await list(env, { texto: 'mk', page: 4, perPage: 5 })
    const search = await list(env, { search: 'MK', perPage: 100 })
    const regex = await list(env, { search: '(' })

    expect(first.body.meta).toEqual({
      total: 11,
      perPage: 5,
      page: 1,
      lastPage: 3,
      firstPage: 1,
    })
    expect(third.body.data).toHaveLength(1)
    expect(fourth.body.data).toEqual([])
    expect(search.body.meta.total).toBe(11)
    expect(regex.statusCode).toBe(200)
  })

  it('filters by dropdown, user, creator, date, subfield and ignores an invalid date', async () => {
    const env = await listEnv()
    const total = async (
      query: Record<string, string | number>,
    ): Promise<number> => {
      const response = await list(env, { texto: 'mk', perPage: 100, ...query })
      expect(response.statusCode).toBe(200)
      return response.body.meta.total
    }

    expect(await total({ cor: 'azul' })).toBe(6)
    expect(await total({ cor: 'azul,verde' })).toBe(11)
    expect(await total({ tags: 'b' })).toBe(3)
    expect(await total({ responsavel: env.master })).toBe(6)
    expect(await total({ creator: env.master })).toBe(11)
    expect(
      await total({
        'data-br-initial': '2026-09-01',
        'data-br-final': '2026-09-05',
      }),
    ).toBe(5)
    expect(await total({ 'createdAt-initial': '2000-01-01' })).toBe(11)
    // item mk 1, 10 and 11
    expect(await total({ 'itens-descricao': 'item mk 1' })).toBe(3)
    const invalidDate = await list(env, {
      texto: 'mk',
      'data-br-initial': 'xyz',
    })
    expect(invalidDate.statusCode).toBeLessThan(500)
  })

  it('"Vazio" lists the rows without a value, alone or among the options', async () => {
    const env = await listEnv()
    const { url: _url, ...withoutUrl } = allTypesRow({
      nome: 'Vazio mk',
      texto: 'mk vazio',
      tags: [],
    })
    const emptyId = await addRow(env.cookies, env.slug, withoutUrl)
    const found = async (
      query: Record<string, string | number>,
    ): Promise<string[]> => {
      const response = await list(env, { texto: 'mk', perPage: 100, ...query })
      expect(response.statusCode).toBe(200)
      return ids(response)
    }

    expect(await found({ url: ROW_FILTER.EMPTY })).toEqual([emptyId])
    expect(await found({ tags: ROW_FILTER.EMPTY })).toEqual([emptyId])
    expect(await found({ tags: `${ROW_FILTER.EMPTY},b` })).toHaveLength(4)
    expect(
      await found({ [`data-br${ROW_FILTER.DATE_EMPTY_SUFFIX}`]: '1' }),
    ).toEqual([emptyId])
  })

  it('a filter with 201 values answers 400 FILTER_TOO_MANY_VALUES', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)

    const response = await list(
      { cookies, slug: table.slug },
      { cor: Array.from({ length: 201 }, (_, n) => `v${n}`).join(',') },
    )

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('FILTER_TOO_MANY_VALUES')
  })

  it('sorts by name and by date; a value other than asc becomes desc', async () => {
    const env = await listEnv()

    const asc = await list(env, {
      texto: 'mk',
      perPage: 100,
      'order-nome': 'asc',
    })
    const byDate = await list(env, {
      texto: 'mk',
      perPage: 100,
      'order-data-br': 'desc',
    })
    const other = await list(env, {
      texto: 'mk',
      perPage: 100,
      'order-nome': 'qualquer',
    })
    const created = await list(env, { texto: 'mk', 'order-createdAt': 'asc' })

    const names: string[] = asc.body.data.map(
      (row: { nome: string }) => row.nome,
    )
    expect(names).toEqual([...names].sort())
    const dates: string[] = byDate.body.data.map(
      (row: Record<string, unknown>) => String(row['data-br']),
    )
    expect(dates).toEqual([...dates].sort().reverse())
    expect(other.body.data.map((row: { nome: string }) => row.nome)).toEqual(
      [...names].reverse(),
    )
    expect(created.statusCode).toBe(200)
  })

  it('trash, field projection and excludeSelfId', async () => {
    const env = await listEnv()

    const trashed = await list(env, { texto: 'mk', trashed: 'true' })
    const projected = await list(env, {
      texto: 'mk',
      fields: 'nome,cor,naoexiste',
      perPage: 1,
    })
    const fallback = await list(env, {
      texto: 'mk',
      fields: 'naoexiste',
      perPage: 1,
    })
    const excluded = await list(env, {
      texto: 'mk',
      excludeSelfId: String(env.ids[0]),
      perPage: 100,
    })
    const malformed = await list(env, { excludeSelfId: 'abc' })

    expect(ids(trashed)).toEqual([env.ids[11]])
    expect(Object.keys(projected.body.data[0])).toContain('cor')
    expect(Object.keys(projected.body.data[0])).not.toContain('texto')
    expect(Object.keys(fallback.body.data[0])).toContain('texto')
    expect(ids(excluded)).not.toContain(env.ids[0])
    expect(excluded.body.meta.total).toBe(10)
    expect([400, 422]).toContain(malformed.statusCode)
  })

  type LinkedEnv = {
    env: Pick<ListEnv, 'cookies' | 'slug'>
    linked: string
    loose: string
    base: Record<string, string | number>
  }

  /** Pedidos with the 1:N `cliente` field: one linked row and another without. */
  async function linkedEnv(): Promise<LinkedEnv> {
    const { cookies } = await createAuthenticatedUser()
    const clients = await provisionTable(cookies, 'Clientes')
    const orders = await provisionTable(cookies, 'Pedidos')
    const relation = await addField(cookies, orders.slug, {
      name: 'Cliente',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: clients._id, slug: clients.slug },
        field: { _id: clients.nameId, slug: 'nome' },
        order: 'asc',
        onDelete: 'SET_NULL',
        mirror: { multiple: true, visible: true },
      },
    })
    const client = await addRow(cookies, clients.slug, { nome: 'Ana' })
    const linked = await addRow(cookies, orders.slug, {
      nome: 'com cliente',
      cliente: [client],
    })
    const loose = await addRow(cookies, orders.slug, { nome: 'sem cliente' })
    const field = await supertest(kernel.server)
      .get(`/tables/${orders.slug}/fields/${relation._id}`)
      .set('Cookie', cookies)
    return {
      env: { cookies, slug: orders.slug },
      linked,
      loose,
      base: {
        perPage: 100,
        excludeLinked: 'true',
        relationshipId: String(field.body.relationship.relationshipId),
        excludeSide: 'source',
      },
    }
  }

  it('excludeLinked removes the already linked rows, except that of the record itself', async () => {
    const { env, linked, base } = await linkedEnv()

    const free = await list(env, base)
    const own = await list(env, { ...base, excludeForRecordId: linked })

    expect(free.statusCode).toBe(200)
    expect(ids(free)).not.toContain(linked)
    expect(ids(own)).toContain(linked)
  })

  // `findOccupiedIds` (OWNS_FK, source side) counted as occupied the row
  // created without a customer: the source `_schema` kept the path as a list (the
  // field went in without `relationshipId`/`side`) and the row was born with `[]`.
  it('excludeLinked keeps the row without a link', async () => {
    const { env, loose, base } = await linkedEnv()

    const free = await list(env, base)

    expect(ids(free)).toContain(loose)
  })

  it('KANBAN ignores perPage and the empty board does not return perPage 0', async () => {
    const { cookies } = await createAuthenticatedUser()
    const board = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Kanban Vazio', style: TABLE_STYLE.KANBAN })
      .expect(201)

    const empty = await list({ cookies, slug: board.body.slug }, {})
    for (const nameItem of ['um', 'dois', 'tres'])
      await addRow(cookies, board.body.slug, { nome: nameItem })
    const full = await list({ cookies, slug: board.body.slug }, { perPage: 2 })

    expect(empty.body.meta.perPage).toBeGreaterThan(0)
    expect(full.body.meta).toMatchObject({ page: 1, lastPage: 1, perPage: 3 })
    expect(full.body.data).toHaveLength(3)
  })

  it('perPage and page out of range and unknown excludeSide answer 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Lista Neg')
    const env = { cookies, slug: table.slug }

    const refused: Array<Record<string, string | number>> = [
      { perPage: 0 },
      { perPage: 101 },
      { page: 0 },
      { excludeSide: 'meio' },
    ]
    for (const query of refused) {
      const response = await list(env, query)
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    const anonymous = await supertest(kernel.server).get(
      `/tables/${table.slug}/rows/paginated`,
    )
    expect(anonymous.statusCode).toBe(401)
  })
})

/**
 * The listing under field visibility (FLD-09): the field without list does not come out,
 * and filter, search and sorting by it are ignored, so as not to become an oracle.
 */
describe('E2E Row Paginated field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the field without list does not come out, and filter, search and order by it are ignored', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)
    await addRow(cookies, vis.slug, { nome: 'busca', sigilo: 'zqtoken' })
    const list = (query: Record<string, string | number>): supertest.Test =>
      supertest(kernel.server)
        .get(`/tables/${vis.slug}/rows/paginated`)
        .query({ perPage: 100, ...query })
        .set('Cookie', vis.custom.cookies)
    const ids = (response: supertest.Response): string[] =>
      response.body.data.map((row: { _id: string }) => row._id)

    const plain = await list({})
    const filtered = await list({ sigilo: 'valor-que-nao-existe' })
    const searched = await list({ search: 'zqtoken' })
    const ordered = await list({ 'order-sigilo': 'desc' })
    const full = plain.body.data.find(
      (row: { _id: string }) => row._id === vis.rowId,
    )

    expect(full.sigilo).toBeUndefined()
    expect(full.interno).toBe('i')
    expect(filtered.body.meta.total).toBe(plain.body.meta.total)
    expect(searched.body.meta.total).toBe(0)
    expect(ids(ordered)).toEqual(ids(plain))
  })
})

describe('E2E category filter of the FILES style', () => {
  const TREE = [
    {
      id: 'artigos',
      label: 'Artigos',
      children: [{ id: 'web', label: 'Web', children: [] }],
    },
    { id: 'livros', label: 'Livros', children: [] },
  ]

  async function seedFolders(): Promise<{
    cookies: string[]
    create: (pastas: string[]) => Promise<string>
  }> {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Pastas',
          slug: 'pastas',
          type: FIELD_TYPE.CATEGORY,
          multiple: true,
          showInFilter: true,
          category: TREE,
        }),
      ],
    })

    async function create(pastas: string[]): Promise<string> {
      const response = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ nome: 'Doc', pastas })
      expect(response.statusCode).toBe(201)
      return String(response.body._id)
    }

    return { cookies, create }
  }

  async function listIds(cookies: string[], query: string): Promise<string[]> {
    const response = await supertest(kernel.server)
      .get(`/tables/products/rows/paginated?${query}`)
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    const rows: Array<{ _id: string }> = response.body.data
    return rows.map((row) => String(row._id)).sort()
  }

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('"__none__" lists the rows without folder', async () => {
    const { cookies, create } = await seedFolders()
    await create(['livros'])
    const loose = await create([])

    expect(await listIds(cookies, 'pastas=__none__')).toEqual([loose])
  })

  it('"-subfolders=include" brings the rows of the descendants', async () => {
    const { cookies, create } = await seedFolders()
    const inParent = await create(['artigos'])
    const inChild = await create(['web'])
    await create(['livros'])

    expect(await listIds(cookies, 'pastas=artigos')).toEqual([inParent])
    expect(
      await listIds(cookies, 'pastas=artigos&pastas-subfolders=include'),
    ).toEqual([inParent, inChild].sort())
  })
})
