import {
  DATA_DRIVER,
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  RELATIONSHIP_ON_DELETE,
  TABLE_STYLE,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { DataDriverChoice } from '#core/data-driver-choice'
import { PgIdentifier } from '#core/pg-identifier'
import { TenantScope } from '#core/tenant-scope'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import { Database } from '#repositories/shared/database'
import { PostgresSql } from '#repositories/shared/postgres'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowRepository,
  relationshipEndpoint,
  seedTable,
  seedTableWithGroup,
} from '#tests/table-seed-fixtures'

/**
 * The Postgres driver of the data tables, against a real Postgres. The
 * e2e suite is Mongo by construction; this is the only one that opens the test
 * installation with `DATA_DRIVER=postgres`, and it only runs with `DATA_POSTGRES_URL` in the
 * environment (CI does not have the service, and skips).
 *
 * It covers what the pure translator (`postgres-row-driver.unit.spec.ts`) does not
 * reach: the `open()` DDL over the catalog, the rename that takes the indexes
 * along, the index that leaves when the validation leaves, the group in a child table and
 * the write that goes through the row `strict`.
 */
const POSTGRES = Boolean(process.env.DATA_POSTGRES_URL)

async function indexNames(table: string): Promise<string[]> {
  const { rows } = await Database.requirePostgres().query<{
    indexname: string
  }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname`,
    [
      PgIdentifier.fit(PostgresSql.currentDataSchema()),
      PgIdentifier.fit(table),
    ],
  )
  return rows.map((row) => row.indexname)
}

async function columnType(table: string, column: string): Promise<string> {
  const { rows } = await Database.requirePostgres().query<{ udt_name: string }>(
    `SELECT udt_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 AND column_name = $3`,
    [
      PgIdentifier.fit(PostgresSql.currentDataSchema()),
      PgIdentifier.fit(table),
      column,
    ],
  )
  return rows[0]?.udt_name ?? ''
}

async function tableExists(table: string): Promise<boolean> {
  const { rows } = await Database.requirePostgres().query<{ ok: boolean }>(
    `SELECT to_regclass($1) IS NOT NULL AS ok`,
    [
      `"${PgIdentifier.fit(PostgresSql.currentDataSchema())}"."${PgIdentifier.fit(table)}"`,
    ],
  )
  return rows[0]?.ok === true
}

async function foreignKeys(table: string): Promise<string[]> {
  const { rows } = await Database.requirePostgres().query<{ conname: string }>(
    `SELECT c.conname FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE c.contype = 'f' AND n.nspname = $1 AND t.relname = $2
      ORDER BY c.conname`,
    [
      PgIdentifier.fit(PostgresSql.currentDataSchema()),
      PgIdentifier.fit(table),
    ],
  )
  return rows.map((row) => row.conname)
}

describe.skipIf(!POSTGRES)('E2E Postgres driver of the data tables', () => {
  beforeAll(async () => {
    await stores.settings
      .collection()
      .updateOne(
        { workspace: null },
        { $set: { DATA_DRIVER: DATA_DRIVER.POSTGRES } },
        { upsert: true },
      )
    DataDriverChoice.forget()
  })

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  afterAll(async () => {
    const rows = rowRepository()
    await rows.dropAll()
    rows.invalidateAll()
  })

  it('creates the table with a typed column per field and stores the row through the API', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'pedidos',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Ordem',
          slug: 'ordem',
          format: FIELD_FORMAT.INTEGER,
          showInFilter: true,
        }),
        fieldPayload({
          name: 'Tags',
          slug: 'tags',
          type: FIELD_TYPE.DROPDOWN,
          multiple: true,
          dropdown: [
            { id: 'a', label: 'a' },
            { id: 'b', label: 'b' },
          ],
        }),
        fieldPayload({
          name: 'Quando',
          slug: 'quando',
          type: FIELD_TYPE.DATE,
        }),
      ],
    })

    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'Primeiro', ordem: '10', tags: ['a', 'b'] })
    expect(created.statusCode).toBe(201)
    expect(created.body.nome).toBe('Primeiro')
    expect(created.body.tags).toEqual(['a', 'b'])

    expect(await columnType('pedidos', 'ordem')).toBe('int8')
    expect(await columnType('pedidos', 'tags')).toBe('_text')
    expect(await columnType('pedidos', 'quando')).toBe('timestamptz')

    // A key outside the shape in the update: Mongo discards it silently, and
    // Postgres answered 500 (`Update num path que a tabela nao tem`).
    const updated = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
      .send({ nome: 'Segundo', fantasma: 'x' })
    expect(updated.statusCode).toBe(200)
    expect(updated.body.nome).toBe('Segundo')
    expect(updated.body).not.toHaveProperty('fantasma')

    const listed = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated?order-ordem=desc`)
      .set('Cookie', cookies)
    expect(listed.statusCode).toBe(200)
    expect(listed.body.meta.total).toBe(1)
  })

  it('removing IS_UNIQUE from the field drops the unique index; renaming the table takes the indexes along', async () => {
    const { user } = await createAuthenticatedUser()
    const withUnique = fieldPayload({
      name: 'Email',
      slug: 'email',
      showInFilter: true,
      validations: [{ rule: FIELD_VALIDATION.IS_UNIQUE, config: {} }],
    })
    const { table, fields } = await seedTable({
      owner: user._id,
      slug: 'contatos',
      fields: [withUnique],
    })
    const builder = getInstanceByToken<RowMongoRepository>(RowMongoRepository)
    const entity = (): ReturnType<typeof stores.tables.entity> => ({
      ...stores.tables.entity(table),
      fields: fields.map((field) => stores.fields.entity(field)),
    })

    await TenantScope.runInInstallationScope(() => builder.store(entity()))
    expect(await indexNames('contatos')).toEqual(
      expect.arrayContaining([
        'contatos__email__idx',
        'contatos__email__puniq',
      ]),
    )

    // The validation leaves: the next `sync` drops the UNIQUE, and the filter too.
    await stores.fields
      .collection()
      .updateOne(
        { _id: itemAt(fields, 0)._id },
        { $set: { validations: [], showInFilter: false } },
      )
    await stores.tables
      .collection()
      .updateOne({ _id: table._id }, { $set: { updatedAt: new Date() } })
    const refreshed = await stores.tables.read({ _id: table._id })
    if (!refreshed) throw new Error('tabela sumiu')
    await TenantScope.runInInstallationScope(() => builder.store(refreshed))
    expect(await indexNames('contatos')).not.toEqual(
      expect.arrayContaining(['contatos__email__puniq']),
    )
    expect(await indexNames('contatos')).not.toEqual(
      expect.arrayContaining(['contatos__email__idx']),
    )

    // Rename: the objects with the old name get renamed, and the next
    // `open()` does not create a second `createdAt` idx.
    const rows = rowRepository()
    await TenantScope.runInInstallationScope(async () => {
      await rows.rename('contatos', 'clientes')
      rows.invalidate(table._id)
    })
    const renamed = await indexNames('clientes')
    expect(renamed).toEqual(
      expect.arrayContaining(['clientes__createdAt__idx']),
    )
    expect(renamed.some((name) => name.startsWith('contatos__'))).toBe(false)
  })

  it('bulkWrite ordered:false applies what passes and throws the first failure at the end', async () => {
    const { user } = await createAuthenticatedUser()
    const { table, fields } = await seedTable({
      owner: user._id,
      slug: 'emails',
      fields: [
        fieldPayload({
          name: 'Email',
          slug: 'email',
          validations: [{ rule: FIELD_VALIDATION.IS_UNIQUE, config: {} }],
        }),
      ],
    })
    const builder = getInstanceByToken<RowMongoRepository>(RowMongoRepository)
    const collection = await TenantScope.runInInstallationScope(async () =>
      (
        await builder.store({
          ...stores.tables.entity(table),
          fields: fields.map((field) => stores.fields.entity(field)),
        })
      ).collection(),
    )

    await collection.insertOne({ email: 'a@x' })
    await expect(
      collection.bulkWrite(
        [
          { insertOne: { document: { email: 'b@x' } } },
          { insertOne: { document: { email: 'a@x' } } },
          { insertOne: { document: { email: 'c@x' } } },
        ],
        { ordered: false },
      ),
    ).rejects.toMatchObject({ refusal: { kind: 'UNIQUE_VIOLATION' } })
    expect(await collection.countDocuments({})).toBe(3)

    // Without the option, the first failure undoes the whole batch.
    await expect(
      collection.insertMany([{ email: 'd@x' }, { email: 'a@x' }]),
    ).rejects.toMatchObject({ refusal: { kind: 'UNIQUE_VIOLATION' } })
    expect(await collection.countDocuments({})).toBe(3)
  })

  it('group in a child table: writes, reads, filters by item and deletes along with the row', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, inner } = await seedTableWithGroup({
      owner: user._id,
      slug: 'vendas',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      group: {
        slug: 'itens',
        name: 'Itens',
        fields: [
          fieldPayload({ name: 'Descrição', slug: 'descricao' }),
          fieldPayload({
            name: 'Autor',
            slug: 'autor',
            type: FIELD_TYPE.USER,
          }),
        ],
      },
    })

    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'Venda', itens: [{ descricao: 'x' }, { descricao: 'y' }] })
    expect(created.statusCode).toBe(201)
    expect(created.body.itens).toHaveLength(2)
    expect(created.body.itens[0].descricao).toBe('x')

    const refreshed = await stores.tables.read({ _id: table._id })
    if (!refreshed) throw new Error('tabela sumiu')
    const builder = getInstanceByToken<RowMongoRepository>(RowMongoRepository)
    const collection = await TenantScope.runInInstallationScope(async () =>
      (await builder.store(refreshed)).collection(),
    )

    // An item read comes back with `_id` and timestamps in the Mongo vocabulary.
    const row = itemAt(await collection.find({ nome: 'Venda' }).toArray(), 0)
    expect(row.itens[0].createdAt).toBeInstanceOf(Date)
    expect(String(row.itens[0]._id)).toMatch(/^[a-f0-9]{24}$/)

    // `$ne` on a group path is "no item has it": the sale has 'x', does not match.
    expect(
      await collection.countDocuments({ 'itens.descricao': { $ne: 'x' } }),
    ).toBe(0)
    expect(
      await collection.countDocuments({ 'itens.descricao': { $ne: 'z' } }),
    ).toBe(1)
    expect(
      await collection.countDocuments({ 'itens.descricao': { $regex: '^y' } }),
    ).toBe(1)

    // The forum rewrites the whole group with the **populated** items (`autor` is
    // `[{_id, name, email}]`): the update cast collapses the ref into the id, like
    // Mongo, instead of storing the object JSON in the `text[]` column.
    await collection.updateOne(
      { nome: 'Venda' },
      {
        $set: {
          itens: [
            {
              descricao: 'x',
              autor: [{ _id: user._id, name: 'Quem', email: 'q@x' }],
            },
          ],
        },
      },
    )
    const rewritten = itemAt(
      await collection.find({ nome: 'Venda' }).toArray(),
      0,
    )
    expect(rewritten.itens[0].autor.map(String)).toEqual([String(user._id)])

    // Renaming a group field renames the child column (and the data goes along).
    const renamed = await supertest(kernel.server)
      .put(`/tables/${table.slug}/groups/itens/fields/${itemAt(inner, 0)._id}`)
      .set('Cookie', cookies)
      .send({ ...fieldPayload({ name: 'Detalhe', slug: 'detalhe' }) })
    expect(renamed.statusCode).toBe(200)
    expect(await columnType('vendas__itens', 'detalhe')).toBe('text')
    expect(await columnType('vendas__itens', 'descricao')).toBe('')
    // The child `_parent` index survives the column sync: the
    // `dropStaleIndexes` deleted it on every `open()` right after creating it,
    // and reading the items became a seq scan on the child.
    expect(await indexNames('vendas__itens')).toContain(
      PostgresSql.constraintName('vendas__itens', '_parent', 'idx'),
    )
    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    expect(shown.body.itens[0].detalhe).toBe('x')

    // `findOneAndDelete` returns the document with the groups, like Mongo.
    const afterRename = await stores.tables.read({ _id: table._id })
    if (!afterRename) throw new Error('tabela sumiu')
    const current = await TenantScope.runInInstallationScope(async () =>
      (await builder.store(afterRename)).collection(),
    )
    const deleted = await current.findOneAndDelete({ nome: 'Venda' })
    expect(deleted?.itens).toHaveLength(1)
    expect(await current.countDocuments({})).toBe(0)
  })
  it('trash: trash removes from the list, restore brings back, empty-trash deletes the row', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'tarefas',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      // A table created by the route is born with the native TRASHED_AT; the fixture is not.
      withTrash: true,
    })
    // In parallel on purpose: it is the first write to the table, and both
    // requests opened the driver together — concurrent DDL on Postgres gave
    // 23505/42P07 (409 or 500) to the second.
    const rows = await Promise.all(
      ['a', 'b'].map((nameValue) =>
        supertest(kernel.server)
          .post(`/tables/${table.slug}/rows`)
          .set('Cookie', cookies)
          .send({ nome: nameValue }),
      ),
    )
    expect(rows.map((row) => [row.statusCode, row.body.code])).toEqual([
      [201, undefined],
      [201, undefined],
    ])
    const first = itemAt(rows, 0)

    const trashed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${first.body._id}/archive`)
      .set('Cookie', cookies)
    expect(trashed.statusCode).toBe(200)

    const active = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', cookies)
    expect(active.body.meta.total).toBe(1)
    // `trashedAt IS NOT NULL` is the trash filter, as on Mongo.
    const bin = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated?trashed=true`)
      .set('Cookie', cookies)
    expect(bin.body.meta.total).toBe(1)
    expect(bin.body.data[0]._id).toBe(first.body._id)

    const restored = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${first.body._id}/unarchive`)
      .set('Cookie', cookies)
    expect(restored.statusCode).toBe(200)
    const back = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', cookies)
    expect(back.body.meta.total).toBe(2)

    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${first.body._id}/archive`)
      .set('Cookie', cookies)
    const emptied = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/rows/purge`)
      .set('Cookie', cookies)
    expect(emptied.statusCode).toBe(200)

    const { rows: left } = await Database.requirePostgres().query<{
      n: string
    }>(
      `SELECT count(*)::text AS n FROM "${PgIdentifier.fit(PostgresSql.currentDataSchema())}"."tarefas"`,
    )
    expect(itemAt(left, 0).n).toBe('1')
  })

  it('kanban: reordering stores the position (text) in the bigint column in batch', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'quadro',
      style: TABLE_STYLE.KANBAN,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Ordem Kanban',
          slug: 'ordem-kanban',
          format: FIELD_FORMAT.INTEGER,
          locked: true,
        }),
      ],
    })
    const first = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'a', 'ordem-kanban': '1' })
    const second = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'b', 'ordem-kanban': '2' })
    expect([first.statusCode, second.statusCode]).toEqual([201, 201])

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/reorder`)
      .set('Cookie', cookies)
      .send({
        field: 'ordem-kanban',
        items: [
          { _id: second.body._id, order: 1 },
          { _id: first.body._id, order: 2 },
        ],
      })
    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(2)

    const listed = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated?order-ordem-kanban=asc`)
      .set('Cookie', cookies)
    expect(listed.body.data.map((row: { nome: string }) => row.nome)).toEqual([
      'b',
      'a',
    ])
    expect(listed.body.data[0]['ordem-kanban']).toBe('1')
  })

  it('clone with data copies the rows to the new table and the CSV exports them', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'origem',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Ordem',
          slug: 'ordem',
          format: FIELD_FORMAT.INTEGER,
        }),
      ],
    })
    for (const [nameItem, ordem] of [
      ['a', '1'],
      ['b', '2'],
    ]) {
      const created = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', cookies)
        .send({ nome: nameItem, ordem })
      expect(created.statusCode).toBe(201)
    }

    const cloned = await supertest(kernel.server)
      .post('/tools/clone-table')
      .set('Cookie', cookies)
      .send({
        baseTableId: String(table._id),
        name: 'Copia',
        copyDataTableIds: [String(table._id)],
      })
    expect(cloned.statusCode).toBe(201)
    expect(cloned.body.slug).toBe('copia')
    expect(await tableExists('copia')).toBe(true)

    const listed = await supertest(kernel.server)
      .get(`/tables/copia/rows/paginated?order-ordem=asc`)
      .set('Cookie', cookies)
    expect(listed.statusCode).toBe(200)
    expect(listed.body.meta.total).toBe(2)
    expect(listed.body.data.map((row: { nome: string }) => row.nome)).toEqual([
      'a',
      'b',
    ])

    const csv = await supertest(kernel.server)
      .get('/tables/copia/rows/exports/csv')
      .set('Cookie', cookies)
    expect(csv.statusCode).toBe(200)
    expect(csv.headers['content-type']).toContain('text/csv')
    const lines = csv.text.trim().split(/\r?\n/)
    expect(lines).toHaveLength(3)
    expect(lines.slice(1).join('\n')).toContain('a')
    expect(lines.slice(1).join('\n')).toContain('b')
  })

  it('relationship: 1:N becomes an FK on the owner and RESTRICT holds the removal; N:N becomes a pivot', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const customers = await seedTable({
      owner: user._id,
      slug: 'clientes',
      // The trash needs the path (the seed does not bring the natives): the permanent
      // deletion only applies from there.
      withTrash: true,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Pedidos',
          slug: 'pedidos',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: true,
        }),
      ],
    })
    const orders = await seedTable({
      owner: user._id,
      slug: 'pedidos',
      fields: [
        fieldPayload({ name: 'Codigo', slug: 'codigo' }),
        fieldPayload({
          name: 'Cliente',
          slug: 'cliente',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
        }),
      ],
    })
    // 1:N — `pedidos.cliente` (single) is the FK owner end.
    const created = await supertest(kernel.server)
      .post(`/tables/clientes/relationships`)
      .set('Cookie', cookies)
      .send({
        source: relationshipEndpoint(customers, 'pedidos'),
        target: relationshipEndpoint(orders, 'cliente'),
        onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
      })
    expect(created.statusCode).toBe(201)
    expect(await foreignKeys('pedidos')).toHaveLength(1)

    const customer = await supertest(kernel.server)
      .post(`/tables/clientes/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'Ana' })
    const orderValue = await supertest(kernel.server)
      .post(`/tables/pedidos/rows`)
      .set('Cookie', cookies)
      .send({ codigo: 'P1' })
    expect([customer.statusCode, orderValue.statusCode]).toEqual([201, 201])

    const linked = await supertest(kernel.server)
      .post(`/tables/pedidos/relationships/${created.body._id}/links`)
      .set('Cookie', cookies)
      .send({
        side: 'target',
        recordId: orderValue.body._id,
        otherId: customer.body._id,
      })
    expect(linked.statusCode).toBe(201)

    const shown = await supertest(kernel.server)
      .get(`/tables/pedidos/rows/${orderValue.body._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    // Populated as a list even with `multiple: false`, as on Mongo.
    expect(shown.body.cliente).toHaveLength(1)
    expect(shown.body.cliente[0]._id).toBe(customer.body._id)

    // A parent with a child pointing to it does not leave: RESTRICT before touching the database.
    // Permanent deletion only applies from the trash.
    await supertest(kernel.server)
      .patch(`/tables/clientes/rows/${customer.body._id}/archive`)
      .set('Cookie', cookies)
    const blocked = await supertest(kernel.server)
      .delete(`/tables/clientes/rows/${customer.body._id}`)
      .set('Cookie', cookies)
    expect(blocked.statusCode).toBe(409)
    expect(blocked.body.code).toBe('RELATIONSHIP_DELETE_RESTRICT')

    // N:N — both ends `multiple`: the pivot is born, and deleting the definition takes it.
    const tags = await seedTable({
      owner: user._id,
      slug: 'tags',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Pedidos',
          slug: 'pedidos',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: true,
        }),
      ],
    })
    await stores.fields.create(
      fieldPayload({
        name: 'Tags',
        slug: 'tags',
        type: FIELD_TYPE.RELATIONSHIP,
        multiple: true,
      }),
    )
    const tagsField = await stores.fields.read({ slug: 'tags' })
    if (!tagsField) throw new Error('campo tags nao criado')
    await stores.tables
      .collection()
      .updateOne(
        { _id: orders.table._id },
        { $push: { fields: tagsField._id } },
      )
    const manyToMany = await supertest(kernel.server)
      .post(`/tables/tags/relationships`)
      .set('Cookie', cookies)
      .send({
        source: relationshipEndpoint(tags, 'pedidos'),
        target: {
          table: { _id: String(orders.table._id), slug: 'pedidos' },
          field: { _id: String(tagsField._id), slug: 'tags' },
          visible: true,
          label: 'tags',
        },
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      })
    expect(manyToMany.statusCode).toBe(201)
    const pivot = PostgresSql.pivotTableName(String(manyToMany.body._id))
    expect(await tableExists(pivot)).toBe(true)

    const removed = await supertest(kernel.server)
      .delete(`/tables/tags/relationships/${manyToMany.body._id}`)
      .set('Cookie', cookies)
    expect(removed.statusCode).toBe(204)
    expect(await tableExists(pivot)).toBe(false)
  })
})
