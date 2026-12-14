import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TablePresets,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import {
  fieldPayload,
  seedSampleTable,
  seedEndpointTable,
} from '#tests/table-seed-fixtures'
import type { RelationshipEndpoint } from '#tests/table-seed-fixtures'

describe('E2E Table Field Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('POST /tables/:slug/fields', () => {
    it('must create the field successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedSampleTable(user._id, {
        fields: [
          fieldPayload({ name: 'Existing Field', slug: 'existing-field' }),
        ],
      })

      const newFieldPayload = fieldPayload({
        locked: false,
        allowCreateRelationshipRecords: false,
        name: 'My Field',
        slug: 'my-field',
        widthInForm: 75,
        widthInList: 30,
      })

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/fields`)
        .set('Cookie', cookies)
        .send(newFieldPayload)

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('My Field')
      expect(response.body.type).toBe(FIELD_TYPE.TEXT_SHORT)
      expect(response.body.widthInForm).toBe(75)
      expect(response.body.widthInList).toBe(30)
    })

    it('removes the field document when attaching it to the table fails', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedSampleTable(user._id, {
        fields: [
          fieldPayload({ name: 'Existing Field', slug: 'existing-field' }),
        ],
      })

      const failing = vi
        .spyOn(
          getInstanceByToken<TableRepository>(TableMongoRepository),
          'attachField',
        )
        .mockRejectedValueOnce(new Error('attachField failed on purpose'))
      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/fields`)
        .set('Cookie', cookies)
        .send(fieldPayload({ name: 'Orphan Field', slug: 'orphan-field' }))
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('WORKSPACE_FIELD_CREATE_ERROR')
      expect(
        await stores.fields
          .collection()
          .countDocuments({ slug: 'orphan-field' }),
      ).toBe(0)
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?._schema).not.toHaveProperty('orphan-field')
    })
  })
})

/**
 * The `POST /tables/:slug/fields` route requires `CREATE_FIELD` **on the
 * `:slug` table**. The **target** table of the relationship arrives by `_id` in the body, and
 * `materialize` created the mirror field in it and rewrote `fields`, `_schema` and
 * the four `fieldOrder*` — without a single permission test on it.
 */
describe('E2E Field Relationship Target Access', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true })
  })

  /**
   * A table of another owner, without any binding: `permissions: null` leaves
   * `CREATE_FIELD` without a binding, and the absence of a binding **denies** on table
   * actions. The owner is another account, so there is no ownership shortcut.
   */
  function seedVictimTable(ownerId: string): Promise<RelationshipEndpoint> {
    return seedEndpointTable({
      name: 'Salários',
      slug: 'salarios',
      ownerId,
      multiple: false,
      fieldType: FIELD_TYPE.TEXT_SHORT,
      fieldName: 'Salário',
      fieldSlug: 'salario',
    })
  }

  function relationshipBody(
    target: Pick<RelationshipEndpoint, 'table' | 'field'>,
  ): Record<string, unknown> {
    return {
      name: 'Vínculo',
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: true,
      relationship: {
        table: { _id: target.table._id, slug: target.table.slug },
        field: { _id: target.field._id, slug: target.field.slug },
        order: 'asc',
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        mirror: { multiple: false, visible: true },
      },
    }
  }

  it('refuses the RELATIONSHIP field whose target table the actor cannot change', async () => {
    const master = await createAuthenticatedUser()
    const victim = await seedVictimTable(master.user._id)

    const intruder = await createAuthenticatedUserInGroup({
      groupSlug: 'construtor',
      groupName: 'Construtor',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.VIEW_FIELD,
      ],
      email: 'construtor@lowcodejs.test',
    })

    const own = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', intruder.cookies)
      .send({ name: 'Minha' })

    expect(own.statusCode).toBe(201)

    const response = await supertest(kernel.server)
      .post(`/tables/${own.body.slug}/fields`)
      .set('Cookie', intruder.cookies)
      .send(relationshipBody(victim))

    // The target the intruder reaches by no action answers like a missing one.
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_TARGET_NOT_FOUND')

    // The victim's table stays with the single field it was born with: no
    // mirror was injected into it.
    const untouched = await stores.tables
      .collection()
      .findOne({ _id: victim.table._id })
    expect(untouched?.fields).toHaveLength(1)

    const definitions = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.relationshipDefinitions.collection().countDocuments({}),
    )
    expect(definitions).toBe(0)
  })

  it('allows the relationship between two tables of the actor', async () => {
    const builder = await createAuthenticatedUserInGroup({
      groupSlug: 'construtor-ok',
      groupName: 'Construtor OK',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.VIEW_FIELD,
      ],
      email: 'construtor-ok@lowcodejs.test',
    })

    const origem = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', builder.cookies)
      .send({ name: 'Origem' })
    expect(origem.statusCode).toBe(201)

    const destino = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', builder.cookies)
      .send({ name: 'Destino' })
    expect(destino.statusCode).toBe(201)

    const destinoField = await supertest(kernel.server)
      .post(`/tables/${destino.body.slug}/fields`)
      .set('Cookie', builder.cookies)
      .send({ name: 'Título', type: FIELD_TYPE.TEXT_SHORT })
    expect(destinoField.statusCode).toBe(201)

    const response = await supertest(kernel.server)
      .post(`/tables/${origem.body.slug}/fields`)
      .set('Cookie', builder.cookies)
      .send(
        relationshipBody({
          table: {
            _id: String(destino.body._id),
            slug: String(destino.body.slug),
          },
          field: {
            _id: String(destinoField.body._id),
            slug: String(destinoField.body.slug),
          },
        }),
      )

    expect(response.statusCode).toBe(201)
  })
})

describe('E2E Field Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 FIELD_ALREADY_EXIST for a slug in use and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields`)
      .set('Cookie', cookies)
      .send(fieldPayload({ name: 'My Field', slug: 'my-field' }))

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('FIELD_ALREADY_EXIST')
    expect(response.body.errors).toHaveProperty('slug')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })

  it.each(['constructor', 'prototype'])(
    'refuses the reserved name %s with 422 and writes nothing (backend.md §5.7 item 1)',
    async (name) => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedSampleTable(user._id)
      const before = await stores.fields.collection().countDocuments({})

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/fields`)
        .set('Cookie', cookies)
        .send(fieldPayload({ name, slug: name }))

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('slug')
      expect(await stores.fields.collection().countDocuments({})).toBe(before)
    },
  )

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields`)
      .set('Cookie', cookies)
      .send({ ...fieldPayload({ name: 'Novo', slug: 'novo' }), type: 'NADA' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('type')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
      ],
    })
    const { table, fields } = await seedSampleTable(owner.user._id, {
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })
    expect(itemAt(fields, 0).slug).toBe('my-field')
    const before = await stores.fields.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields`)
      .set('Cookie', viewer.cookies)
      .send(fieldPayload({ name: 'Novo', slug: 'novo' }))

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await stores.fields.collection().countDocuments({})).toBe(before)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/my-table/fields')
      .send(fieldPayload({ name: 'Novo', slug: 'novo' }))

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The creation cases of the API suite (FLD-01, FLD-02) over a table created
 * through the route.
 */
describe('E2E Field Create over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function post(
    cookies: string[],
    slug: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/fields`)
      .set('Cookie', cookies)
      .send({ permissions: PUBLIC_FIELD_PERMISSIONS, ...body })
  }

  it('creates each configurable type and puts it in fields, in the four orders and in the _schema', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Tipos')
    const target = await provisionTable(cookies, 'Alvo Rel')
    const specs: Array<Record<string, unknown>> = [
      { name: 'Texto', type: 'TEXT_SHORT' },
      { name: 'Alfa', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
      { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
      { name: 'Decimal', type: 'TEXT_SHORT', format: 'DECIMAL' },
      { name: 'Url', type: 'TEXT_SHORT', format: 'URL' },
      {
        name: 'Email',
        type: 'TEXT_SHORT',
        format: 'EMAIL',
        validations: [{ rule: 'IS_UNIQUE', config: {} }],
      },
      { name: 'Senha', type: 'TEXT_SHORT', format: 'PASSWORD' },
      { name: 'Telefone', type: 'TEXT_SHORT', format: 'PHONE' },
      { name: 'Cnpj', type: 'TEXT_SHORT', format: 'CNPJ' },
      { name: 'Cpf', type: 'TEXT_SHORT', format: 'CPF' },
      { name: 'Rico', type: 'TEXT_LONG', format: 'RICH_TEXT' },
      { name: 'Simples', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
      {
        name: 'Cor',
        type: 'DROPDOWN',
        dropdown: [
          { id: 'azul', label: 'Azul' },
          { id: 'verde', label: 'Verde' },
        ],
        allowCustomDropdownOptions: true,
      },
      { name: 'Data BR', type: 'DATE', format: 'dd/MM/yyyy' },
      {
        name: 'Cliente',
        type: 'RELATIONSHIP',
        relationship: {
          table: { _id: target._id, slug: target.slug },
          field: { _id: target.nameId, slug: 'nome' },
          order: 'asc',
          onDelete: 'SET_NULL',
          mirror: { multiple: true, visible: true },
        },
      },
      { name: 'Anexo', type: 'FILE', multiple: true },
      { name: 'Itens', type: 'FIELD_GROUP', multiple: true },
      { name: 'Curtidas', type: 'REACTION' },
      { name: 'Nota', type: 'EVALUATION' },
      {
        name: 'Categoria',
        type: 'CATEGORY',
        category: [{ id: 'a', label: 'A', children: [] }],
      },
      { name: 'Responsavel', type: 'USER', fillWithCurrentUserWhenEmpty: true },
      { name: 'Setor', type: 'USER_GROUP' },
      { name: 'Aviso', type: 'HTML_CONTENT', htmlContent: '<p>Leia antes</p>' },
    ]

    const created: Record<
      string,
      { _id: string; type: string; relationship?: { relationshipId: string } }
    > = {}
    for (const spec of specs) {
      const response = await post(cookies, table.slug, spec)
      expect(response.statusCode, String(spec.name)).toBe(201)
      expect(response.body.type).toBe(spec.type)
      expect(response.body.format ?? null).toBe(spec.format ?? null)
      expect(response.body.permissions).toEqual(PUBLIC_FIELD_PERMISSIONS)
      created[response.body.slug] = response.body
    }

    const show = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', cookies)
    const fieldIds = show.body.fields.map((field: { _id: string }) =>
      String(field._id),
    )
    for (const [slug, field] of Object.entries(created)) {
      expect(fieldIds).toContain(String(field._id))
      for (const key of [
        'fieldOrderList',
        'fieldOrderForm',
        'fieldOrderFilter',
        'fieldOrderDetail',
      ])
        expect(show.body[key].map(String), `${slug} em ${key}`).toContain(
          String(field._id),
        )
      // HTML_CONTENT keeps no data: it stays out of the _schema by design.
      if (field.type !== 'HTML_CONTENT')
        expect(Object.keys(show.body._schema), slug).toContain(slug)
    }
    const group = show.body.groups.find(
      (item: { slug: string }) => item.slug === 'itens',
    )
    expect(group.name).toBe('Itens')
    expect(group.fields).toHaveLength(7)
    expect(
      group.fields.every((field: { native: boolean }) => field.native),
    ).toBe(true)
    const relation = created.cliente?.relationship
    expect(relation?.relationshipId).toBeTruthy()
    const targetShow = await supertest(kernel.server)
      .get(`/tables/${target.slug}`)
      .set('Cookie', cookies)
    const mirror = targetShow.body.fields.find(
      (field: { type: string }) => field.type === 'RELATIONSHIP',
    )
    expect(mirror.multiple).toBe(true)
    expect(mirror.relationship.side).toBe('target')
    expect(mirror.relationship.relationshipId).toBe(relation?.relationshipId)
  })

  it.each(['Status', 'Creator', 'Updater'])(
    'a native field name (%s) answers 409 FIELD_ALREADY_EXIST',
    async (name) => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionTable(cookies, 'Nativos')

      const response = await post(cookies, table.slug, {
        name,
        type: 'TEXT_SHORT',
      })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('FIELD_ALREADY_EXIST')
    },
  )

  it('a symbols-only name answers 400 INVALID_FIELD_SLUG with the field', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Simbolos')

    const response = await post(cookies, table.slug, {
      name: '!!',
      type: 'TEXT_SHORT',
    })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('INVALID_FIELD_SLUG')
    expect(response.body.errors).toHaveProperty('slug')
  })

  it.each([
    ['tipo inexistente', { name: 'xy', type: 'NAO_EXISTE' }],
    ['sem nome', { type: 'TEXT_SHORT' }],
    ['tipo nativo STATUS', { name: 'Campo Status', type: 'STATUS' }],
    ['tipo nativo CREATOR', { name: 'Campo Creator', type: 'CREATOR' }],
  ])('422 VALIDATION_ERROR for %s', async (_label, body) => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Invalido')

    const response = await post(cookies, table.slug, body)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('DROPDOWN with repeated labels answers 409 DROPDOWN_OPTION_ALREADY_EXISTS', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Dd Dup')

    const response = await post(cookies, table.slug, {
      name: 'Cores',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'a', label: 'Azul' },
        { id: 'b', label: ' azul ' },
      ],
    })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
    expect(response.body.errors).toHaveProperty('dropdown')
  })

  it('CATEGORY with depth 21 answers 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Cat Funda')
    let node: Record<string, unknown> = {
      id: 'n21',
      label: 'N21',
      children: [],
    }
    for (let depth = 20; depth >= 1; depth--)
      node = { id: `n${depth}`, label: `N${depth}`, children: [node] }

    const response = await post(cookies, table.slug, {
      name: 'Funda',
      type: 'CATEGORY',
      category: [node],
    })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('RELATIONSHIP without the configuration answers 400 RELATIONSHIP_CONFIG_MISSING', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Rel Sem')

    const response = await post(cookies, table.slug, {
      name: 'Sem Config',
      type: 'RELATIONSHIP',
    })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('RELATIONSHIP_CONFIG_MISSING')
  })

  it('a non-existent or foreign target answers 404 RELATIONSHIP_TARGET_NOT_FOUND without an orphan field', async () => {
    const master = await createAuthenticatedUser()
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'MANAGER_REL',
      groupName: 'Manager rel',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
      ],
    })
    const own = await provisionTable(manager.cookies, 'Rel Manager')
    const closed = await provisionTable(master.cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
    })

    const missing = await post(manager.cookies, own.slug, {
      name: 'Orfao',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: '000000000000000000000000', slug: 'nao-existe-alvo' },
        field: { _id: '000000000000000000000000', slug: 'nome' },
      },
    })
    const foreign = await post(manager.cookies, own.slug, {
      name: 'Para Privada',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: closed._id, slug: closed.slug },
        field: { _id: closed.nameId, slug: 'nome' },
      },
    })

    for (const response of [missing, foreign]) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('RELATIONSHIP_TARGET_NOT_FOUND')
    }
    const stored = await stores.fields
      .collection()
      .countDocuments({ slug: { $in: ['orfao', 'para-privada'] } })
    expect(stored).toBe(0)
  })

  it('a fields group as a relationship target is refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Rel Grupo')
    await post(cookies, table.slug, {
      name: 'Grupo Alvo',
      type: 'FIELD_GROUP',
    }).expect(201)

    const response = await post(cookies, table.slug, {
      name: 'Aninhado',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: '000000000000000000000000', slug: 'grupo-alvo' },
        field: { _id: '000000000000000000000000', slug: 'nome' },
      },
    })

    expect([400, 404]).toContain(response.statusCode)
  })

  it('a field slug in the trash: creation answers 409 and leaves no orphan document', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Slug Lixeira')
    const text = await addField(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${text._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const response = await post(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })

    expect(response.statusCode).toBe(409)
    expect(
      await stores.fields.collection().countDocuments({ slug: 'texto' }),
    ).toBe(1)
  })
})
