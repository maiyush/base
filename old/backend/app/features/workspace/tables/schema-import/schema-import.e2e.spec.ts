import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

const SIMPLE_YAML = `tables:
  - name: Clientes
    fields:
      - name: Nome
        type: TEXT_SHORT
        required: true
      - name: Email
        type: TEXT_SHORT
        format: EMAIL
  - name: Pedidos
    fields:
      - name: Titulo
        type: TEXT_SHORT
      - name: Cliente
        type: RELATIONSHIP
        relationship:
          table: clientes
          field: nome
`

describe('E2E Schema Import Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('POST /tables/schema-import', () => {
    it('must create all the schema tables', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: SIMPLE_YAML })

      expect(response.statusCode).toBe(201)
      expect(response.body.created).toHaveLength(2)
      expect(response.body.errors).toHaveLength(0)

      const tables = await stores.tables.collection().find({}).toArray()
      const slugs = tables.map((t) => t.slug).sort()
      expect(slugs).toEqual(['clientes', 'pedidos'])
    })

    it('must resolve RELATIONSHIP between tables of the same schema', async () => {
      const { cookies } = await createAuthenticatedUser()

      await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: SIMPLE_YAML })
        .expect(201)

      const customerField = await stores.fields
        .collection()
        .findOne({ slug: 'cliente' })
      expect(customerField).not.toBeNull()
      expect(customerField?.relationship).toBeDefined()
      expect(customerField?.relationship?.table?.slug).toBe('clientes')
      expect(customerField?.relationship?.field?.slug).toBe('nome')

      // Materialized as through `field/fields/create`: definition, mirror on the
      // target and the owner's _schema knowing the link — not a loose field.
      expect(customerField?.relationship?.relationshipId).toBeTruthy()
      expect(customerField?.relationship?.side).toBe('source')
      const definition = await stores.relationshipDefinitions
        .collection()
        .findOne({ 'source.field._id': customerField?._id })
      expect(definition).not.toBeNull()
      const mirror = await stores.fields.collection().findOne({
        'relationship.relationshipId': definition?._id,
        'relationship.side': 'target',
      })
      expect(mirror).not.toBeNull()
      const owner = await stores.tables
        .collection()
        .findOne({ fields: customerField?._id })
      expect(owner?._schema?.cliente).toBeDefined()
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .send({ yaml: SIMPLE_YAML })

      expect(response.statusCode).toBe(401)
    })

    it('must return 400 when the YAML is malformed', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: 'tables: [broken' })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_YAML')
    })

    it('refuses an alias bomb before copying the document', async () => {
      const { cookies } = await createAuthenticatedUser()
      // Nine levels of ten aliases each: a few hundred bytes that expand to
      // a billion nodes when every alias is copied.
      const levels = ['a: &a [x, x, x, x, x, x, x, x, x, x]']
      for (const [index, name] of [...'bcdefghi'].entries()) {
        const previous = 'abcdefgh'[index]
        levels.push(
          `${name}: &${name} [${Array(10).fill(`*${previous}`).join(', ')}]`,
        )
      }

      const started = performance.now()
      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: levels.join('\n') })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_YAML')
      expect(performance.now() - started).toBeLessThan(5_000)
    })

    it('still accepts a schema that reuses a field through an alias', async () => {
      const { cookies } = await createAuthenticatedUser()
      const yaml = `tables:
  - name: Clientes
    fields:
      - &nome
        name: Nome
        type: TEXT_SHORT
  - name: Fornecedores
    fields:
      - *nome
`

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml })

      expect(response.statusCode).toBe(201)
      expect(response.body.created).toHaveLength(2)
    })

    it('must return 400 when the structure does not match the schema', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({
          yaml: `tables:
  - name: T
    fields:
      - name: F
        type: TIPO_QUE_NAO_EXISTE
`,
        })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_SCHEMA')
    })

    it('must report a duplicate slug error and create the others', async () => {
      const { cookies } = await createAuthenticatedUser()

      // pre-creates a "Clientes" table through the normal endpoint
      await supertest(kernel.server)
        .post('/tables')
        .set('Cookie', cookies)
        .send({ name: 'Clientes' })
        .expect(201)

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({
          yaml: `tables:
  - name: Clientes
    fields:
      - name: Nome
        type: TEXT_SHORT
  - name: Produtos
    fields:
      - name: Titulo
        type: TEXT_SHORT
`,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.created).toHaveLength(1)
      expect(response.body.created[0].slug).toBe('produtos')
      expect(response.body.errors).toHaveLength(1)
      expect(response.body.errors[0].name).toBe('Clientes')
    })

    it('answers 422 SCHEMA_IMPORT_NOTHING_CREATED when no table of the schema is born', async () => {
      const { cookies } = await createAuthenticatedUser()
      const yaml = `tables:
  - name: Repetida
    fields:
      - name: Nome
        type: TEXT_SHORT
`
      await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml })
        .expect(201)

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('SCHEMA_IMPORT_NOTHING_CREATED')
      expect(response.body.errors).toHaveProperty('Repetida')
    })

    /**
     * The post-YAML coercion was by value and went down the whole tree: every string
     * that looked like a number became a number before validation. A name written
     * `"0012"` reached Zod as `12` and the response was an `INVALID_SCHEMA`
     * saying "Informe o nome" for a name the YAML had.
     */
    it('a name that looks like a number is text, and the flag stays boolean', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({
          yaml: `tables:
  - name: "0012"
    fields:
      - name: "0012"
        type: TEXT_SHORT
        required: true
      - name: Situacao
        type: DROPDOWN
        options:
          - label: "0012"
`,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.errors).toHaveLength(0)
      expect(response.body.created).toHaveLength(1)
      expect(response.body.created[0].name).toBe('0012')

      const numerico = await stores.fields
        .collection()
        .findOne({ name: '0012' })
      expect(numerico).not.toBeNull()
      // `required` is one of the flag keys: the YAML `"true"` becomes a boolean.
      expect(numerico?.required).toBe(true)

      const situation = await stores.fields
        .collection()
        .findOne({ slug: 'situacao' })
      expect(situation?.dropdown?.[0]?.label).toBe('0012')
    })

    /**
     * `resolveTargetField` finds the target table by slug in the whole environment, and the
     * route only requires `CREATE_TABLE`. `materialize` already refused the mirror, but
     * storing the `relationship` happened before it: the importer's field
     * stayed with the foreign table `_id` and field `_id` — internal ids
     * it then read in its own GET — and with a half-done relationship,
     * without a definition nor a mirror on the other side.
     */
    it('a relationship to a table without access stores nothing on the field', async () => {
      const ownerValue = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: ownerValue.user._id,
        slug: 'privado',
        name: 'Privado',
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })

      const intruso = await createAuthenticatedUserInGroup({
        groupName: 'Criador',
        groupSlug: 'criador',
        permissionSlugs: [TABLE_PERMISSION.CREATE_TABLE],
        email: 'intruso-schema-import@example.com',
      })

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', intruso.cookies)
        .send({
          yaml: `tables:
  - name: Invasora
    fields:
      - name: Alvo
        type: RELATIONSHIP
        relationship:
          table: privado
          field: nome
`,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.errors).toHaveLength(1)

      const alvo = await stores.fields.collection().findOne({ slug: 'alvo' })
      expect(alvo).not.toBeNull()
      // Neither the ref to the foreign table, nor its field `_id`.
      expect(alvo?.relationship ?? null).toBeNull()
      expect(JSON.stringify(response.body)).not.toContain(table._id.toString())

      // And on the other side nothing was created: neither definition, nor mirror field.
      const definitions = await stores.relationshipDefinitions
        .collection()
        .find({ 'source.field._id': alvo?._id })
        .toArray()
      expect(definitions).toHaveLength(0)

      const privado = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(privado?.fields).toHaveLength(1)
    })

    it('a type outside the list and a scalar document answer 400 INVALID_SCHEMA with the error path', async () => {
      const { cookies } = await createAuthenticatedUser()

      const badType = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({
          yaml: 'tables:\n  - name: Tipo\n    fields: [{name: A, type: FORMULA}]\n',
        })
      const scalar = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: 'apenas texto' })

      expect(badType.statusCode).toBe(400)
      expect(badType.body.code).toBe('INVALID_SCHEMA')
      expect(Object.keys(badType.body.errors ?? {})).toContain(
        'tables.0.fields.0.type',
      )
      expect(scalar.statusCode).toBe(400)
      expect(scalar.body.code).toBe('INVALID_SCHEMA')
    })

    it.each([{ yaml: '   ' }, {}])(
      'answers 422 VALIDATION_ERROR for the body %o',
      async (body) => {
        const { cookies } = await createAuthenticatedUser()

        const response = await supertest(kernel.server)
          .post('/tables/schema-import')
          .set('Cookie', cookies)
          .send(body)

        expect(response.statusCode).toBe(422)
        expect(response.body.code).toBe('VALIDATION_ERROR')
      },
    )

    it('refuses whoever does not have CREATE_TABLE and the document above the ceiling', async () => {
      const { cookies } = await createAuthenticatedUser()
      const reader = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR_ESQUEMA',
        groupName: 'Leitor esquema',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
      })

      const refused = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', reader.cookies)
        .send({ yaml: SIMPLE_YAML })
      const huge = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({ yaml: `# ${'x'.repeat(5 * 1024 * 1024 + 10)}` })

      expect(refused.statusCode).toBe(403)
      expect(refused.body.code).toBe('INSUFFICIENT_PERMISSIONS')
      expect([413, 422]).toContain(huge.statusCode)
    })

    it('does not reuse the slug of a table in the trash', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        name: 'Reuso Lixeira',
        slug: 'reuso-lixeira',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .post('/tables/schema-import')
        .set('Cookie', cookies)
        .send({
          yaml: 'tables:\n  - name: Reuso Lixeira\n    fields: [{name: Outro, type: TEXT_SHORT}]\n',
        })

      // Nothing else in the schema: nothing created is a 422, with the table's error.
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('SCHEMA_IMPORT_NOTHING_CREATED')
      expect(response.body.errors).toHaveProperty('Reuso Lixeira')
    })
  })
})
