import {
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TablePresets,
  FieldPresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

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
  addRow,
  fieldPutBody,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import {
  fieldPayload,
  type RelationshipEndpoint,
  seedEndpointTable,
  seedSampleTable,
  seedTable,
} from '#tests/table-seed-fixtures'

describe('E2E Table Field Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  describe('PUT /tables/:slug/fields/:_id', () => {
    it('must update the field successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedSampleTable(user._id)
      const field = itemAt(fields, 0)

      const updatePayload = fieldPayload({
        showInFilter: true,
        locked: false,
        allowCreateRelationshipRecords: false,
        required: true,
        name: 'Updated Field',
        slug: 'updated-field',
        widthInForm: 75,
        widthInList: 30,
      })

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}/fields/${field._id}`)
        .set('Cookie', cookies)
        .send(updatePayload)

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Updated Field')
      expect(response.body.required).toBe(true)
      expect(response.body.showInFilter).toBe(true)
      expect(response.body.widthInForm).toBe(75)
      expect(response.body.widthInList).toBe(30)
      // `null` is automatic width, and stays null (#38).
      expect(response.body.widthInDetail).toBeNull()
    })

    // The body's relationshipId pointed `syncConfig` at another
    // table's definition, whose onDelete, labels and mirror field it rewrote.
    it('keeps a relationship field bound to its own definition', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const endpoint = (slug: string): Promise<RelationshipEndpoint> =>
        seedEndpointTable({
          name: slug,
          slug,
          ownerId: user._id,
          multiple: false,
        })
      const relate = async (
        source: RelationshipEndpoint,
        target: RelationshipEndpoint,
      ): Promise<string> => {
        const created = await supertest(kernel.server)
          .post(`/tables/${source.table.slug}/relationships`)
          .set('Cookie', cookies)
          .send({
            name: `${source.table.slug} ↔ ${target.table.slug}`,
            source,
            target,
            onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
          })
        expect(created.statusCode).toBe(201)
        return String(created.body._id)
      }

      const others = await relate(
        await endpoint('pedidos'),
        await endpoint('clientes'),
      )
      const minha = await endpoint('minha')
      const otherValue = await endpoint('outra')
      const own = await relate(minha, otherValue)

      const response = await supertest(kernel.server)
        .put(`/tables/minha/fields/${minha.field._id}`)
        .set('Cookie', cookies)
        .send(
          fieldPayload({
            name: 'Vínculo',
            slug: minha.field.slug,
            type: FIELD_TYPE.RELATIONSHIP,
            relationship: {
              table: otherValue.table,
              field: otherValue.field,
              order: 'asc',
              relationshipId: others,
              onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
              mirror: { multiple: true, visible: true },
            },
          }),
        )

      expect(response.statusCode).toBe(200)
      const definition = await stores.relationshipDefinitions
        .collection()
        .findOne({ _id: others })
      expect(definition?.onDelete).toBe(RELATIONSHIP_ON_DELETE.SET_NULL)
      const stored = await stores.fields
        .collection()
        .findOne({ _id: minha.field._id })
      expect(String(stored?.relationship?.relationshipId)).toBe(own)
    })

    it('must persist a custom label on a native field', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedSampleTable(user._id, {
        fields: [
          fieldPayload({
            showInFilter: true,
            format: 'dd/MM/yyyy HH:mm:ss',
            locked: true,
            allowCreateRelationshipRecords: false,
            name: 'Modificado em',
            slug: 'updatedAt',
            type: FIELD_TYPE.UPDATED_AT,
            native: true,
          }),
        ],
      })
      const field = itemAt(fields, 0)

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}/fields/${field._id}`)
        .set('Cookie', cookies)
        .send({
          name: 'Modificado em',
          type: FIELD_TYPE.UPDATED_AT,
          label: {
            list: 'Atualizado em',
            filter: null,
            form: null,
            detail: null,
          },
          showInFilter: true,
          permissions: FieldPresets.permissions(true, true, true),
          widthInForm: 50,
          widthInList: 10,
          widthInDetail: 50,
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.label).toEqual({
        list: 'Atualizado em',
        filter: null,
        form: null,
        detail: null,
      })

      const persisted = await stores.fields
        .collection()
        .findOne({ _id: field._id })
      expect(persisted?.label?.list).toBe('Atualizado em')
      expect(persisted?.label?.filter).toBeNull()
      expect(persisted?.label?.form).toBeNull()
      expect(persisted?.label?.detail).toBeNull()
    })

    it('sends to the trash with the server clock, ignoring a trashedAt in the body', async () => {
      // The trash date decides when the field is purged: it comes from the server
      // clock, never from the client (`backend.md` §5.7). An old screen that still
      // sends `trashedAt` is not refused, the key is just dropped.
      const { cookies, user } = await createAuthenticatedUser()
      const before = Date.now()

      const { table, fields } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({ name: 'Extra', slug: 'extra' }),
        ],
        slug: 'lixeira-pelo-form',
      })
      const extra = itemAt(fields, 1)

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}/fields/${extra._id}`)
        .set('Cookie', cookies)
        .send({
          ...fieldPayload({
            showInFilter: true,
            locked: false,
            allowCreateRelationshipRecords: false,
            required: true,
            name: 'Extra',
            slug: 'extra',
          }),
          trashed: true,
          trashedAt: '2000-01-01T00:00:00.000Z',
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
      expect(response.body.required).toBe(false)

      const persisted = await stores.fields
        .collection()
        .findOne({ _id: extra._id })
      expect(persisted?.trashed).toBe(true)
      expect(persisted?.trashedAt?.getTime()).toBeGreaterThanOrEqual(before)
    })
  })
  describe('the field change is checked against the records that already exist', () => {
    async function seedWithRows(
      values: string[],
      slug = 'checados',
    ): Promise<{
      cookies: string[]
      slug: string
      fieldId: string
    }> {
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedTable({
        owner: user._id,
        slug,
        fields: [fieldPayload({ name: 'Valor', slug: 'valor' })],
      })
      for (const amount of values) {
        const created = await supertest(kernel.server)
          .post(`/tables/${table.slug}/rows`)
          .set('Cookie', cookies)
          .send({ valor: amount })
        expect(created.statusCode).toBe(201)
      }
      return {
        cookies,
        slug: table.slug,
        fieldId: itemAt(fields, 0)._id.toString(),
      }
    }

    function patch(
      overrides: Record<string, unknown>,
    ): Record<string, unknown> {
      return {
        ...fieldPayload({ name: 'Valor', slug: 'valor' }),
        ...overrides,
      }
    }

    it('refuses requiring a unique value when there are already repeated ones, and accepts when there are none', async () => {
      const { cookies, slug, fieldId } = await seedWithRows(['a', 'a'])
      const unique = patch({
        validations: [{ rule: FIELD_VALIDATION.IS_UNIQUE, config: {} }],
      })

      const refused = await supertest(kernel.server)
        .put(`/tables/${slug}/fields/${fieldId}`)
        .set('Cookie', cookies)
        .send(unique)
      expect(refused.statusCode).toBe(409)
      expect(refused.body.code).toBe('FIELD_UNIQUE_CONFLICT')
      expect(refused.body.errors).toHaveProperty('valor')

      // The refusal comes before storing: the field stays without the validation.
      const stored = await stores.fields.read({ _id: fieldId })
      expect(stored?.validations ?? []).toHaveLength(0)

      const clean = await seedWithRows(['b', 'c'], 'limpos')
      const accepted = await supertest(kernel.server)
        .put(`/tables/${clean.slug}/fields/${clean.fieldId}`)
        .set('Cookie', clean.cookies)
        .send(unique)
      expect(accepted.statusCode).toBe(200)
    })

    it('refuses a rule that does not apply to the type, like create (F4b-11)', async () => {
      const { cookies, slug, fieldId } = await seedWithRows([])

      const refused = await supertest(kernel.server)
        .put(`/tables/${slug}/fields/${fieldId}`)
        .set('Cookie', cookies)
        .send(
          patch({
            multiple: false,
            validations: [
              { rule: FIELD_VALIDATION.ARE_UNIQUE_VALUES, config: {} },
            ],
          }),
        )
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('INVALID_FIELD_VALIDATION')

      const stored = await stores.fields.read({ _id: fieldId })
      expect(stored?.validations ?? []).toHaveLength(0)
    })

    it('refuses to leave PASSWORD while rows hold a hash, and allows it once empty', async () => {
      // Masking follows the field's current format: PASSWORD -> ALPHA_NUMERIC
      // (or an omitted format, which becomes null) sent every stored bcrypt
      // hash out on row reads.
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedTable({
        owner: user._id,
        slug: 'segredos',
        fields: [
          fieldPayload({
            name: 'Senha',
            slug: 'senha',
            format: FIELD_FORMAT.PASSWORD,
          }),
        ],
      })
      const fieldId = itemAt(fields, 0)._id.toString()
      const created = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', cookies)
        .send({ senha: 'segredo-123' })
      expect(created.statusCode).toBe(201)

      for (const format of [FIELD_FORMAT.ALPHA_NUMERIC, null]) {
        const refused = await supertest(kernel.server)
          .put(`/tables/${table.slug}/fields/${fieldId}`)
          .set('Cookie', cookies)
          .send(fieldPayload({ name: 'Senha', slug: 'senha', format }))
        expect(refused.statusCode).toBe(409)
        expect(refused.body.code).toBe('FIELD_PASSWORD_HAS_VALUES')
      }

      const listed = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/paginated`)
        .set('Cookie', cookies)
      expect(listed.statusCode).toBe(200)
      expect(JSON.stringify(listed.body)).not.toMatch(/\$2[aby]\$/)

      const empty = await seedTable({
        owner: user._id,
        slug: 'segredos-vazios',
        fields: [
          fieldPayload({
            name: 'Senha',
            slug: 'senha',
            format: FIELD_FORMAT.PASSWORD,
          }),
        ],
      })
      const accepted = await supertest(kernel.server)
        .put(
          `/tables/${empty.table.slug}/fields/${itemAt(empty.fields, 0)._id}`,
        )
        .set('Cookie', cookies)
        .send(
          fieldPayload({
            name: 'Senha',
            slug: 'senha',
            format: FIELD_FORMAT.ALPHA_NUMERIC,
          }),
        )
      expect(accepted.statusCode).toBe(200)
    })

    it('refuses becoming INTEGER with stored text', async () => {
      const { cookies, slug, fieldId } = await seedWithRows(['10', 'dez'])

      const response = await supertest(kernel.server)
        .put(`/tables/${slug}/fields/${fieldId}`)
        .set('Cookie', cookies)
        .send(patch({ format: FIELD_FORMAT.INTEGER }))

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('FIELD_TYPE_CHANGE_INCOMPATIBLE')
    })
  })
})

describe('E2E Field Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('answers a missing id and a field of another table with the same 404', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    const other = await seedTable({
      owner: user._id,
      slug: 'outra',
      fields: [fieldPayload({ name: 'Alheio', slug: 'alheio' })],
    })
    const foreignField = itemAt(other.fields, 0)
    const body = fieldPayload({ name: 'Sequestrado', slug: 'sequestrado' })

    const foreign = await supertest(kernel.server)
      .put(`/tables/${table.slug}/fields/${foreignField._id}`)
      .set('Cookie', cookies)
      .send(body)
    const missing = await supertest(kernel.server)
      .put(`/tables/${table.slug}/fields/507f1f77bcf86cd799439011`)
      .set('Cookie', cookies)
      .send(body)

    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('FIELD_NOT_FOUND')
    expect(missing.body).toEqual(foreign.body)
    const stored = await stores.fields
      .collection()
      .findOne({ _id: foreignField._id })
    expect(stored?.name).toBe('Alheio')
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedSampleTable(user._id)
    const field = itemAt(fields, 0)

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}/fields/${field._id}`)
      .set('Cookie', cookies)
      .send({ ...fieldPayload({ name: 'Novo', slug: 'novo' }), type: 'NADA' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('type')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.name).toBe('My Field')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
    })
    const { table, fields } = await seedSampleTable(owner.user._id, {
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })
    const field = itemAt(fields, 0)

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}/fields/${field._id}`)
      .set('Cookie', viewer.cookies)
      .send(fieldPayload({ name: 'Sequestrado', slug: 'sequestrado' }))

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.name).toBe('My Field')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .put('/tables/my-table/fields/507f1f77bcf86cd799439011')
      .send(fieldPayload({ name: 'Novo', slug: 'novo' }))

    expect(response.statusCode).toBe(401)
  })
})

/** The edit cases of the API suite (FLD-03) over a table created through the route. */
describe('E2E Field Update over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function put(
    cookies: string[],
    slug: string,
    fieldId: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`/tables/${slug}/fields/${fieldId}`)
      .set('Cookie', cookies)
      .send(body)
  }

  async function readRow(
    cookies: string[],
    slug: string,
    rowId: string,
  ): Promise<Record<string, unknown>> {
    return (
      await supertest(kernel.server)
        .get(`/tables/${slug}/rows/${rowId}`)
        .set('Cookie', cookies)
    ).body
  }

  it('PUT without slug rederives from the name and takes the data; the explicit slug comes back', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Renomear')
    const text = await addField(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })
    const rowId = await addRow(cookies, table.slug, {
      nome: 'r1',
      texto: 'valor-1',
    })
    const { slug: _slug, ...withoutSlug } = fieldPutBody(text, {
      name: 'Texto Livre',
    })

    const renamed = await put(cookies, table.slug, text._id, withoutSlug)
    const moved = await readRow(cookies, table.slug, rowId)
    const back = await put(
      cookies,
      table.slug,
      text._id,
      fieldPutBody(renamed.body, { slug: 'texto' }),
    )
    const restored = await readRow(cookies, table.slug, rowId)

    expect(renamed.statusCode).toBe(200)
    expect(renamed.body.slug).toBe('texto-livre')
    expect(moved['texto-livre']).toBe('valor-1')
    expect(moved.texto).toBeUndefined()
    expect(back.body.slug).toBe('texto')
    expect(restored.texto).toBe('valor-1')
    expect(restored['texto-livre']).toBeUndefined()
  })

  it('the PUT replaces: omitting required, multiple and validations goes back to the default', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Substitui')
    const tags = await addField(cookies, table.slug, {
      name: 'Tags',
      type: 'DROPDOWN',
      required: true,
      multiple: true,
      dropdown: [{ id: 'a', label: 'A' }],
      validations: [{ rule: 'NOT_EMPTY', config: {} }],
    })

    const response = await put(cookies, table.slug, tags._id, {
      name: 'Tags',
      slug: 'tags',
      type: 'DROPDOWN',
      dropdown: [{ id: 'a', label: 'A' }],
      permissions: PUBLIC_FIELD_PERMISSIONS,
    })

    expect(response.statusCode).toBe(200)
    expect(response.body.required).toBe(false)
    expect(response.body.multiple).toBe(false)
    expect(response.body.validations).toEqual([])
  })

  it('on the native field only label and widths change; sending to the trash answers 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Nativo Put')
    const fields: Array<{ _id: string; slug: string; name: string }> = (
      await supertest(kernel.server)
        .get(`/tables/${table.slug}`)
        .set('Cookie', cookies)
    ).body.fields
    const creator = fields.find((field) => field.slug === 'creator')

    const edited = await put(cookies, table.slug, String(creator?._id), {
      name: 'Autor',
      type: 'TEXT_SHORT',
      label: { list: 'Autor' },
      widthInList: 20,
    })
    const trashed = await put(cookies, table.slug, String(creator?._id), {
      name: creator?.name,
      type: 'CREATOR',
      trashed: true,
    })

    expect(edited.statusCode).toBe(200)
    expect(edited.body).toMatchObject({
      name: creator?.name,
      type: 'CREATOR',
      slug: 'creator',
      widthInList: 20,
    })
    expect(edited.body.label.list).toBe('Autor')
    expect(trashed.statusCode).toBe(403)
    expect(trashed.body.code).toBe('NATIVE_FIELD_CANNOT_BE_TRASHED')
  })

  it('becoming DATE with stored text answers 409 and does not change the type', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Incompat')
    const text = await addField(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })
    await addRow(cookies, table.slug, { nome: 'r1', texto: 'abc' })

    const integer = await put(
      cookies,
      table.slug,
      text._id,
      fieldPutBody(text, { format: 'INTEGER' }),
    )
    const date = await put(
      cookies,
      table.slug,
      text._id,
      fieldPutBody(text, { type: 'DATE', format: 'dd/MM/yyyy' }),
    )

    expect(integer.statusCode).toBe(409)
    expect(integer.body.errors).toHaveProperty('texto')
    expect(date.statusCode).toBe(409)
    expect(date.body.code).toBe('FIELD_TYPE_CHANGE_INCOMPATIBLE')
    const stored = await stores.fields.collection().findOne({ _id: text._id })
    expect(stored?.type).toBe('TEXT_SHORT')
  })

  it('text that becomes DROPDOWN or FIELD_GROUP leaves the row readable', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Troca Tipo')
    const toDropdown = await addField(cookies, table.slug, {
      name: 'Vira Dd',
      type: 'TEXT_SHORT',
    })
    const toGroup = await addField(cookies, table.slug, {
      name: 'Vira Grupo',
      type: 'TEXT_SHORT',
    })
    const rowId = await addRow(cookies, table.slug, {
      nome: 'r1',
      'vira-dd': 'azul',
      'vira-grupo': 'texto',
    })

    await put(
      cookies,
      table.slug,
      toDropdown._id,
      fieldPutBody(toDropdown, {
        type: 'DROPDOWN',
        dropdown: [{ id: 'azul', label: 'Azul' }],
      }),
    )
    await put(
      cookies,
      table.slug,
      toGroup._id,
      fieldPutBody(toGroup, { type: 'FIELD_GROUP', multiple: true }),
    )
    const row = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', cookies)

    expect(row.statusCode).toBe(200)
  })

  it('locked field: label and width change; name, trash and unlock answer 403 FIELD_LOCKED', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Travado')
    const locked = await addField(cookies, table.slug, {
      name: 'Travado',
      type: 'TEXT_SHORT',
      locked: true,
    })

    const renamed = await put(
      cookies,
      table.slug,
      locked._id,
      fieldPutBody(locked, { name: 'Outro Nome', slug: undefined }),
    )
    const relabeled = await put(
      cookies,
      table.slug,
      locked._id,
      fieldPutBody(locked, {
        label: {
          list: 'Rotulo',
          form: 'Rotulo',
          detail: 'Rotulo',
          filter: 'Rotulo',
        },
        widthInForm: 70,
      }),
    )
    const trashed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${locked._id}/archive`)
      .set('Cookie', cookies)
    const unlocked = await put(
      cookies,
      table.slug,
      locked._id,
      fieldPutBody(locked, { locked: false }),
    )

    expect(relabeled.statusCode).toBe(200)
    expect(relabeled.body.widthInForm).toBe(70)
    for (const response of [renamed, trashed, unlocked]) {
      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FIELD_LOCKED')
    }
  })

  it('invalid slug 400, slug in use 409 and repeated options 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Put Neg')
    const first = await addField(cookies, table.slug, {
      name: 'Campo A',
      type: 'TEXT_SHORT',
    })
    await addField(cookies, table.slug, { name: 'Campo B', type: 'TEXT_SHORT' })

    const invalid = await put(
      cookies,
      table.slug,
      first._id,
      fieldPutBody(first, { slug: 'a' }),
    )
    const taken = await put(
      cookies,
      table.slug,
      first._id,
      fieldPutBody(first, { slug: 'campo-b' }),
    )
    const repeated = await put(
      cookies,
      table.slug,
      first._id,
      fieldPutBody(first, {
        type: 'DROPDOWN',
        dropdown: [
          { id: 'a', label: 'X' },
          { id: 'b', label: 'x' },
        ],
      }),
    )

    expect(invalid.statusCode).toBe(400)
    expect(invalid.body.code).toBe('INVALID_FIELD_SLUG')
    expect(taken.statusCode).toBe(409)
    expect(taken.body.code).toBe('FIELD_ALREADY_EXIST')
    expect(repeated.statusCode).toBe(409)
    expect(repeated.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
  })

  it('the slug of a field in the trash 409 FIELD_SLUG_IN_TRASH, as in create', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Put Slug Lixeira')
    const field = await addField(cookies, table.slug, {
      name: 'Campo A',
      type: 'TEXT_SHORT',
    })
    const trashed = await addField(cookies, table.slug, {
      name: 'Campo L',
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${trashed._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const response = await put(
      cookies,
      table.slug,
      field._id,
      fieldPutBody(field, { slug: 'campo-l' }),
    )

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('FIELD_SLUG_IN_TRASH')
  })

  it('without type 422, malformed id 422 and field in the trash 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Put Neg Dois')
    const field = await addField(cookies, table.slug, {
      name: 'Campo A',
      type: 'TEXT_SHORT',
    })
    const trashed = await addField(cookies, table.slug, {
      name: 'Campo L',
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${trashed._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const untyped = await put(cookies, table.slug, field._id, {
      name: 'Sem Tipo',
    })
    const malformed = await put(cookies, table.slug, 'abc', fieldPutBody(field))
    const inTrash = await put(
      cookies,
      table.slug,
      trashed._id,
      fieldPutBody(trashed),
    )

    expect(untyped.statusCode).toBe(422)
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(inTrash.statusCode).toBe(404)
    expect(inTrash.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('becoming RELATIONSHIP: inside a group 400, non-existent target 404, body relationshipId ignored', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Put Rel')
    const target = await provisionTable(cookies, 'Clientes')
    const first = await addField(cookies, table.slug, {
      name: 'Vira Rel',
      type: 'TEXT_SHORT',
    })
    const second = await addField(cookies, table.slug, {
      name: 'Vira Rel Def',
      type: 'TEXT_SHORT',
    })
    const ghost = '000000000000000000000000'

    const inGroup = await put(
      cookies,
      table.slug,
      first._id,
      fieldPutBody(first, {
        type: 'RELATIONSHIP',
        group: 'qualquer',
        relationship: {
          table: { _id: ghost, slug: 'x' },
          field: { _id: ghost, slug: 'nome' },
        },
      }),
    )
    const missingTarget = await put(
      cookies,
      table.slug,
      first._id,
      fieldPutBody(first, {
        type: 'RELATIONSHIP',
        relationship: {
          table: { _id: ghost, slug: 'nao-existe-alvo' },
          field: { _id: ghost, slug: 'nome' },
        },
      }),
    )
    const missingDefinition = await put(
      cookies,
      table.slug,
      second._id,
      fieldPutBody(second, {
        type: 'RELATIONSHIP',
        relationship: {
          table: { _id: target._id, slug: target.slug },
          field: { _id: ghost, slug: 'nome' },
          relationshipId: ghost,
        },
      }),
    )

    expect(inGroup.statusCode).toBe(400)
    expect(inGroup.body.code).toBe('RELATIONSHIP_IN_FIELD_GROUP')
    expect(inGroup.body.errors).toHaveProperty('group')
    expect(missingTarget.statusCode).toBe(404)
    expect(missingTarget.body.code).toBe('RELATIONSHIP_TARGET_NOT_FOUND')
    // The body's `relationshipId` does not belong to the client: the field materializes a
    // new definition instead of looking for the non-existent one.
    expect(missingDefinition.statusCode).toBe(200)
    expect(missingDefinition.body.relationship.relationshipId).not.toBe(ghost)
  })

  it('becoming RELATIONSHIP to a table the actor does not reach answers the target 404', async () => {
    const master = await createAuthenticatedUser()
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'MANAGER_PUT_REL',
      groupName: 'Manager put rel',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
    })
    const own = await provisionTable(manager.cookies, 'Put Rel Mgr')
    const closed = await provisionTable(master.cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
    })
    const field = await addField(manager.cookies, own.slug, {
      name: 'Vira Rel',
      type: 'TEXT_SHORT',
    })

    const response = await put(
      manager.cookies,
      own.slug,
      field._id,
      fieldPutBody(field, {
        type: 'RELATIONSHIP',
        relationship: {
          table: { _id: closed._id, slug: closed.slug },
          field: { _id: closed.nameId, slug: 'nome' },
        },
      }),
    )

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_TARGET_NOT_FOUND')
  })
})
