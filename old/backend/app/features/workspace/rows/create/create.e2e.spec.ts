import {
  FIELD_FORMAT,
  FIELD_TYPE,
  PERMISSION_TARGET,
  STORAGE_LOCATION,
  TABLE_PERMISSION,
  TablePresets,
  FieldPresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createTableViaApi,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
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
  publicPermissions,
  rowCollection,
  seedTable,
  seedTableWithGroup,
} from '#tests/table-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Table Row Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/rows', () => {
    it('must create the row successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
      })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({
          name: 'Product 1',
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('Product 1')
      expect(response.body._id).toBeDefined()
    })

    it('text above the field ceiling answers 422 with the field', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'a'.repeat(1_001) })

      expect(response.statusCode).toBe(422)
      expect(response.body.errors?.name).toBeDefined()
    })

    it('a decimal with a comma (pt-BR) is accepted and stored with a dot (V-03)', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'Preco',
            slug: 'preco',
            format: FIELD_FORMAT.DECIMAL,
          }),
        ],
      })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ preco: '3,14' })

      expect(response.statusCode).toBe(201)
      expect(response.body.preco).toBe('3.14')

      // Brazilian thousands too: "1.234,5" stores "1234.5". Only broken
      // grouping is refused.
      const thousands = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ preco: '1.234,5' })
      expect(thousands.statusCode).toBe(201)
      expect(thousands.body.preco).toBe('1234.5')

      const broken = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ preco: '1.23,4' })
      expect(broken.statusCode).toBe(422)
    })

    it('cpf and phone store only the digits, with or without mask, and the search finds by the mask (6.106)', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'CPF',
            slug: 'cpf',
            format: FIELD_FORMAT.CPF,
          }),
          fieldPayload({
            name: 'Fone',
            slug: 'fone',
            format: FIELD_FORMAT.PHONE,
          }),
        ],
      })

      const masked = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ cpf: '529.982.247-25', fone: '(11) 93456-7890' })
      expect(masked.statusCode).toBe(201)
      expect(masked.body.cpf).toBe('52998224725')
      expect(masked.body.fone).toBe('11934567890')

      const bare = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ cpf: '11144477735', fone: '1134567890' })
      expect(bare.statusCode).toBe(201)
      expect(bare.body.cpf).toBe('11144477735')

      const wrong = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ cpf: '529.982.247' })
      expect(wrong.statusCode).toBe(422)

      const found = await supertest(kernel.server)
        .get('/tables/products/rows/paginated')
        .set('Cookie', cookies)
        .query({ search: '529.982' })
      expect(found.statusCode).toBe(200)
      expect(found.body.data.map((row: { cpf: string }) => row.cpf)).toEqual([
        '52998224725',
      ])
    })

    it('must not accept creator from the body in a request without authentication', async () => {
      // The `creator` feeds the RowAccessGuard: a visitor that sent the id of
      // a MASTER in the body got `isPrivileged` and wrote with full privilege.
      const { user: master } = await createAuthenticatedUser()

      await seedTable({
        owner: master._id,
        name: 'Public Form',
        slug: 'public-form',
        description: 'Formulario publico',
        permissions: {
          ...TablePresets.defaultPermissions(null),
          [TABLE_PERMISSION.CREATE_ROW]: {
            kind: PERMISSION_TARGET.PUBLIC,
            group: null,
          },
        },
      })

      const response = await supertest(kernel.server)
        .post('/tables/public-form/rows')
        .send({
          name: 'Enviado por visitante',
          creator: master._id,
        })

      // An explicit refusal, and not a silent discard. Both close the hole -
      // the visitor does not choose the `creator` in any way -, and the refusal is
      // better: the client that sent the field finds out, instead of thinking it
      // stored what it did not.
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors?.creator).toBeDefined()
    })
  })
})

/**
 * Anonymous writes (public form, open collaboration) without a quota let a
 * script store records nonstop in the tenant database. The quota
 * only holds without a session, per IP and per table (`backend.md` §4.10).
 */
describe('E2E Row create: anonymous write quota', () => {
  const RULE = 'row-create-anonymous'

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await resetRateLimit(RULE)
  })
  afterEach(() => resetRateLimit(RULE))

  async function seedPublicForm(): Promise<
    Awaited<ReturnType<typeof createAuthenticatedUser>>
  > {
    const master = await createAuthenticatedUser()
    await seedTable({
      owner: master.user._id,
      name: 'Public Form',
      slug: 'public-form',
      description: 'Formulario publico',
      permissions: {
        ...TablePresets.defaultPermissions(null),
        [TABLE_PERMISSION.CREATE_ROW]: {
          kind: PERMISSION_TARGET.PUBLIC,
          group: null,
        },
      },
    })
    return master
  }

  it('answers 429 with retry-after after 20 anonymous sends in the minute', async () => {
    await seedPublicForm()

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const allowed = await supertest(kernel.server)
        .post('/tables/public-form/rows')
        .send({ name: `Envio ${attempt}` })
      expect(allowed.statusCode).not.toBe(429)
    }

    const blocked = await supertest(kernel.server)
      .post('/tables/public-form/rows')
      .send({ name: 'Envio a mais' })

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('whoever has a session does not enter the anonymous quota', async () => {
    const master = await seedPublicForm()

    const response = await supertest(kernel.server)
      .post('/tables/public-form/rows')
      .set('Cookie', master.cookies)
      .send({ name: 'Envio logado' })

    expect(response.statusCode).toBe(201)
    expect(response.headers['x-ratelimit-limit']).toBeUndefined()
  })
})

/**
 * The create and edit row response returned the whole row: a field the
 * requester can **write** (form) but cannot **see** (detail) came back in the
 * body, and the `show` of the same record hid it.
 */

type Scenario = {
  master: Awaited<ReturnType<typeof createAuthenticatedUser>>
  writer: Awaited<ReturnType<typeof createAuthenticatedUserInGroup>>
}

async function seedFormOnlyField(): Promise<Scenario> {
  const master = await createAuthenticatedUser()
  const writer = await createAuthenticatedUserInGroup({
    groupSlug: 'registered',
    groupName: 'Registered',
    permissionSlugs: [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_FIELD,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
    ],
  })

  const group = await stores.userGroups
    .collection()
    .findOne({ slug: 'registered' })
  const binding = {
    kind: PERMISSION_TARGET.GROUP,
    group: group?._id.toString() ?? null,
  }

  await seedTable({
    owner: master.user._id,
    name: 'Drop box',
    slug: 'drop-box',
    description: 'Campo so de escrita',
    permissions: {
      [TABLE_PERMISSION.VIEW_TABLE]: binding,
      [TABLE_PERMISSION.VIEW_ROW]: binding,
      [TABLE_PERMISSION.CREATE_ROW]: binding,
      [TABLE_PERMISSION.UPDATE_ROW]: binding,
    },
    fields: [
      fieldPayload(),
      // Writes on the form, but does not see on the detail.
      fieldPayload({
        name: 'Secret',
        slug: 'secret',
        permissions: FieldPresets.permissions(true, true, false),
      }),
    ],
  })

  return { master, writer }
}

describe('E2E Row response visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('create returns the row without the field hidden on the detail, and stores the value', async () => {
    const { master, writer } = await seedFormOnlyField()

    const created = await supertest(kernel.server)
      .post('/tables/drop-box/rows')
      .set('Cookie', writer.cookies)
      .send({ name: 'Envio', secret: 'so o dono le' })

    expect(created.statusCode).toBe(201)
    expect(created.body.name).toBe('Envio')
    expect(created.body.secret).toBeUndefined()

    // The write counted: the owner reads the value.
    const shown = await supertest(kernel.server)
      .get('/tables/drop-box/rows/'.concat(created.body._id))
      .set('Cookie', master.cookies)
    expect(shown.body.secret).toBe('so o dono le')
  })

  it('edit returns the row without the field hidden on the detail', async () => {
    const { writer } = await seedFormOnlyField()

    const created = await supertest(kernel.server)
      .post('/tables/drop-box/rows')
      .set('Cookie', writer.cookies)
      .send({ name: 'Envio', secret: 'v1' })

    const updated = await supertest(kernel.server)
      .put('/tables/drop-box/rows/'.concat(created.body._id))
      .set('Cookie', writer.cookies)
      .send({ name: 'Envio 2', secret: 'v2' })

    expect(updated.statusCode).toBe(200)
    expect(updated.body.name).toBe('Envio 2')
    expect(updated.body.secret).toBeUndefined()
  })
})

/**
 * A USER value took any account id of the installation, and the
 * response populated it with name and e-mail, so a member of one workspace
 * enumerated the accounts of the others.
 */
describe('E2E row USER field inside a workspace', () => {
  beforeEach(resetIsolationSuite)

  it('refuses an account that is not a member of the workspace', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const table = await createTableViaApi(alpha, 'Tarefas')
    const field = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send(
        fieldPayload({
          name: 'Responsaveis',
          slug: 'responsaveis',
          type: FIELD_TYPE.USER,
          multiple: true,
        }),
      )
    expect(field.statusCode).toBe(201)

    const foreign = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ responsaveis: [beta.member.user._id] })
    expect(foreign.statusCode).toBe(422)
    expect(foreign.body.code).toBe('VALIDATION_ERROR')
    expect(JSON.stringify(foreign.body)).not.toContain(beta.member.user.email)

    const member = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      // A tabela criada pela rota nasce com `nome` obrigatorio.
      .send({ nome: 'Tarefa', responsaveis: [alpha.member.user._id] })
    expect(member.statusCode).toBe(201)
  })
})

/**
 * A FILE value took any Storage id, and the row response signed a
 * download URL for it, so anyone who could create a row read someone else's
 * private file. A new id must be the actor's own finished upload, or already
 * sit in the same field of a row the actor reads (the kanban "Duplicar" sends
 * the attachments other people uploaded to the card).
 */
describe('E2E row FILE field ownership', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  const upload = (owner: string, name: string): Promise<{ _id: unknown }> =>
    stores.storages.create({
      filename: name,
      mimetype: 'application/pdf',
      originalName: name,
      size: 10,
      location: STORAGE_LOCATION.LOCAL,
      owner,
    })

  const seedAttachments = async (): Promise<{
    owner: Awaited<ReturnType<typeof createAuthenticatedUser>>
    actor: Awaited<ReturnType<typeof createAuthenticatedUserInGroup>>
  }> => {
    const owner = await createAuthenticatedUser()
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'colaborador',
      groupName: 'Colaborador',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ],
    })
    await seedTableWithGroup({
      owner: owner.user._id,
      slug: 'cards',
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ),
      fields: [
        fieldPayload({ name: 'Titulo', slug: 'titulo' }),
        fieldPayload({
          name: 'Anexos',
          slug: 'anexos',
          type: FIELD_TYPE.FILE,
          multiple: true,
        }),
      ],
      group: {
        slug: 'itens',
        name: 'Itens',
        fields: [
          fieldPayload({
            name: 'Arquivo',
            slug: 'arquivo',
            type: FIELD_TYPE.FILE,
            multiple: true,
          }),
        ],
      },
    })
    return { owner, actor }
  }

  it('refuses a file of someone else that no readable row holds', async () => {
    const { owner, actor } = await seedAttachments()
    const alien = await upload(owner.user._id, 'alheio.pdf')

    const refused = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', actor.cookies)
      .send({ titulo: 'Copia', anexos: [String(alien._id)] })
    expect(refused.statusCode).toBe(422)
    expect(refused.body.code).toBe('VALIDATION_ERROR')
    expect(refused.body.errors?.anexos).toBeDefined()

    const inGroup = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', actor.cookies)
      .send({ titulo: 'Copia', itens: [{ arquivo: [String(alien._id)] }] })
    expect(inGroup.statusCode).toBe(422)
    expect(inGroup.body.errors?.itens).toBeDefined()

    const own = await upload(actor.user._id, 'meu.pdf')
    const accepted = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', actor.cookies)
      .send({ titulo: 'Meu', anexos: [String(own._id)] })
    expect(accepted.statusCode).toBe(201)
  })

  it('keeps duplicating a card whose attachments someone else uploaded', async () => {
    const { owner, actor } = await seedAttachments()
    const top = await upload(owner.user._id, 'capa.pdf')
    const nested = await upload(owner.user._id, 'item.pdf')

    const original = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', owner.cookies)
      .send({
        titulo: 'Card',
        anexos: [String(top._id)],
        itens: [{ arquivo: [String(nested._id)] }],
      })
    expect(original.statusCode).toBe(201)

    const duplicate = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', actor.cookies)
      .send({
        titulo: 'Card (cópia)',
        anexos: [String(top._id)],
        itens: [{ arquivo: [String(nested._id)] }],
      })
    expect(duplicate.statusCode).toBe(201)

    // The id must sit in the same field: the group file is not a top-level one.
    const crossed = await supertest(kernel.server)
      .post('/tables/cards/rows')
      .set('Cookie', actor.cookies)
      .send({ titulo: 'Outro', anexos: [String(nested._id)] })
    expect(crossed.statusCode).toBe(422)
  })
})

describe('E2E Row Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_ROW,
      ],
    })
    const { table } = await seedTable({
      owner: owner.user._id,
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })

    const response = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', viewer.cookies)
      .send({ name: 'Intruso' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const written = await (
      await rowCollection(table)
    ).findOne({ name: 'Intruso' })
    expect(written).toBeNull()
  })

  it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tables/nao-existe/rows')
      .set('Cookie', cookies)
      .send({ name: 'Orfao' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('answers 401 to a visitor on a table that is not public and writes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const { table } = await seedTable({ owner: owner.user._id })

    const response = await supertest(kernel.server)
      .post('/tables/products/rows')
      .send({ name: 'Anonimo' })

    expect(response.statusCode).toBe(401)
    const written = await (
      await rowCollection(table)
    ).findOne({ name: 'Anonimo' })
    expect(written).toBeNull()
  })
})

/**
 * The field validations on row writes (FLD-07, FLD-08 and FLD-04 S-39
 * of the API suite) over the "Todos os Tipos" table created through the route.
 */
describe('E2E Row Create field validations', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  const MASK = '••••••••'

  async function setup(): Promise<{ cookies: string[]; slug: string }> {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    return { cookies, slug: table.slug }
  }

  function post(
    cookies: string[],
    slug: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/rows`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('a required name empty, null or missing answers 422 on the field', async () => {
    const { cookies, slug } = await setup()
    const { nome: _nome, ...withoutName } = allTypesRow()

    for (const body of [
      allTypesRow({ nome: '' }),
      allTypesRow({ nome: null }),
      withoutName,
    ]) {
      const response = await post(cookies, slug, body)
      expect(response.statusCode).toBe(422)
      expect(response.body.errors).toHaveProperty('nome')
    }
  })

  it.each([
    ['email', 'nao-e-email'],
    ['url', 'ftp://x'],
    ['inteiro', '4.2'],
    ['decimal', '3,14,15'],
    ['cpf', '111.111.111-11'],
    ['cnpj', '11.111.111/1111-11'],
  ])('an invalid format in %s answers 422 on the field', async (key, value) => {
    const { cookies, slug } = await setup()

    const response = await post(cookies, slug, allTypesRow({ [key]: value }))

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty(key)
  })

  it('ALPHA_NUMERIC is free text; the strict one is the IS_ALPHA_NUMERIC rule', async () => {
    const { cookies, slug } = await setup()
    await addField(cookies, slug, {
      name: 'Codigo',
      type: 'TEXT_SHORT',
      format: 'ALPHA_NUMERIC',
      validations: [{ rule: 'IS_ALPHA_NUMERIC', config: {} }],
    })

    const free = await post(cookies, slug, allTypesRow({ alfa: 'a b!' }))
    const strict = await post(cookies, slug, allTypesRow({ codigo: 'a b!' }))

    expect(free.statusCode).toBe(201)
    expect(strict.statusCode).toBe(422)
    expect(strict.body.errors).toHaveProperty('codigo')
  })

  it('a rich text link outside http, https and mailto answers 422 on the field (frontend.md §8)', async () => {
    const { cookies, slug } = await setup()
    await addField(cookies, slug, {
      name: 'Resumo',
      type: 'TEXT_LONG',
      format: 'RICH_TEXT',
    })
    const linked = (href: string): string =>
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', attrs: { href } }],
              },
            ],
          },
        ],
      })

    const unsafe = await post(
      cookies,
      slug,
      allTypesRow({ resumo: linked('data:text/html,x') }),
    )
    const safe = await post(
      cookies,
      slug,
      allTypesRow({ resumo: linked('https://a.test') }),
    )

    expect(unsafe.statusCode).toBe(422)
    expect(unsafe.body.errors).toHaveProperty('resumo')
    expect(safe.statusCode).toBe(201)
  })

  it('shape: a loose value where a list fits, invalid id, non-existent option and two options on the single one', async () => {
    const { cookies, slug } = await setup()

    const notList = await post(cookies, slug, allTypesRow({ cor: 'azul' }))
    const badId = await post(
      cookies,
      slug,
      allTypesRow({ responsavel: ['xyz'] }),
    )
    const unknown = await post(cookies, slug, allTypesRow({ cor: ['rosa'] }))
    const two = await post(
      cookies,
      slug,
      allTypesRow({ cor: ['azul', 'verde'] }),
    )

    expect(notList.statusCode).toBe(422)
    expect(notList.body.errors.cor).toBe('Deve ser uma lista')
    expect(badId.statusCode).toBe(422)
    expect(badId.body.errors.responsavel).toBe(
      'Todos os itens devem ser IDs válidos',
    )
    for (const response of [unknown, two]) {
      expect(response.statusCode).toBe(422)
      expect(response.body.errors).toHaveProperty('cor')
    }
  })

  it('IS_UNIQUE blocks the second row and allows when the first goes to the trash', async () => {
    const { cookies, slug } = await setup()
    const email = 'unico@teste.local'
    const first = await addRow(cookies, slug, allTypesRow({ email }))

    const duplicate = await post(cookies, slug, allTypesRow({ email }))
    await supertest(kernel.server)
      .patch(`/tables/${slug}/rows/${first}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const afterTrash = await post(cookies, slug, allTypesRow({ email }))

    expect(duplicate.statusCode).toBe(422)
    expect(duplicate.body.errors.email).toBe(
      'Este valor já existe nesta tabela',
    )
    expect(afterTrash.statusCode).toBe(201)
  })

  it('a native key and a malicious key answer 422; an unknown key is not stored', async () => {
    const { cookies, slug } = await setup()
    const ghost = '000000000000000000000000'

    const native: Array<[string, string]> = [
      ['creator', ghost],
      ['trashedAt', 'x'],
      ['_id', ghost],
      ['status', 'x'],
      ['sharedRowSlug', 'x'],
    ]
    for (const [key, value] of native) {
      const response = await post(cookies, slug, allTypesRow({ [key]: value }))
      expect(response.statusCode, key).toBe(422)
      expect(response.body.errors[key]).toBe(
        'Campo preenchido pela plataforma; não pode ser enviado',
      )
    }
    const malicious: Array<[string, unknown]> = [
      ['a.b', 1],
      ['$set', {}],
    ]
    for (const [key, value] of malicious) {
      const response = await post(cookies, slug, allTypesRow({ [key]: value }))
      expect(response.statusCode, key).toBe(422)
      expect(response.body.errors[key]).toBe('Chave inválida')
    }
    const created = await addRow(cookies, slug, allTypesRow({ naoexiste: 'x' }))
    const stored = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${created}`)
      .set('Cookie', cookies)
    expect(stored.body.naoexiste).toBeUndefined()
  })

  it('configurable rules IS_IN_RANGE, IS_NOT and USER_EXISTS', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Regras')
    for (const spec of [
      {
        name: 'Faixa',
        type: 'TEXT_SHORT',
        format: 'INTEGER',
        validations: [{ rule: 'IS_IN_RANGE', config: { min: 1, max: 10 } }],
      },
      {
        name: 'Proibido',
        type: 'TEXT_SHORT',
        validations: [{ rule: 'IS_NOT', config: { values: ['proibido'] } }],
      },
      {
        name: 'Usuario',
        type: 'TEXT_SHORT',
        validations: [{ rule: 'USER_EXISTS', config: {} }],
      },
    ])
      await addField(cookies, table.slug, spec)

    const refused: Array<[string, string]> = [
      ['faixa', '42'],
      ['proibido', 'proibido'],
      ['usuario', 'ninguem@x.com'],
    ]
    for (const [key, value] of refused) {
      const response = await post(cookies, table.slug, {
        nome: 'r',
        [key]: value,
      })
      expect(response.statusCode, key).toBe(422)
      expect(response.body.errors).toHaveProperty(key)
    }
    const valid = await post(cookies, table.slug, {
      nome: 'r',
      faixa: '5',
      proibido: 'livre',
      usuario: user.email,
    })
    expect(valid.statusCode).toBe(201)
  })

  it('the password comes back masked on creation, on the detail, on the listing and outside the CSV, without hash', async () => {
    const { cookies, slug } = await setup()
    const secret = 'S3gr3doUnico'

    const created = await post(
      cookies,
      slug,
      allTypesRow({ nome: 'Senha Mascarada', senha: secret }),
    )
    const show = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    const list = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/paginated`)
      .set('Cookie', cookies)
    const csv = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/exports/csv`)
      .set('Cookie', cookies)

    expect(created.body.senha).toBe(MASK)
    expect(show.body.senha).toBe(MASK)
    for (const text of [show.text, list.text, csv.text]) {
      expect(text).not.toContain(secret)
      expect(text).not.toMatch(/\$2[aby]\$|\$argon2/)
    }
  })

  it('a subfield password comes back masked', async () => {
    const { cookies, slug } = await setup()
    const secret = 'subSegredo'

    const created = await post(
      cookies,
      slug,
      allTypesRow({
        itens: [{ descricao: 'item', qtd: '1', segredo: secret }],
      }),
    )
    const show = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)

    expect(created.text).not.toContain(secret)
    expect(show.text).not.toContain(secret)
    expect(show.body.itens[0].segredo).toBe(MASK)
  })

  it('the populated relationship brings neither the password nor the hash of the target row', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = await provisionTable(cookies, 'Com Senha')
    await addField(cookies, target.slug, {
      name: 'Senha',
      type: 'TEXT_SHORT',
      format: 'PASSWORD',
    })
    const source = await provisionTable(cookies, 'Aponta Senha')
    await addField(cookies, source.slug, {
      name: 'Dono',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: target._id, slug: target.slug },
        field: { _id: target.nameId, slug: 'nome' },
      },
    })
    const secret = 'popSegredo'
    const targetRow = await addRow(cookies, target.slug, {
      nome: 'alvo',
      senha: secret,
    })
    const sourceRow = await addRow(cookies, source.slug, {
      nome: 'origem',
      dono: [targetRow],
    })

    const show = await supertest(kernel.server)
      .get(`/tables/${source.slug}/rows/${sourceRow}`)
      .set('Cookie', cookies)

    expect(show.statusCode).toBe(200)
    expect(show.text).not.toContain(secret)
    expect(show.text).not.toMatch(/\$2[aby]\$|\$argon2/)
  })

  it('the row is born published, with the actor creator and updater and reaction and rating zeroed', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Forma Linha')
    await addField(cookies, table.slug, { name: 'Curtidas', type: 'REACTION' })
    await addField(cookies, table.slug, { name: 'Nota', type: 'EVALUATION' })

    const response = await post(cookies, table.slug, { nome: 'r1' })

    expect(response.statusCode).toBe(201)
    expect(String(response.body.creator._id)).toBe(user._id)
    expect(String(response.body.updater._id)).toBe(user._id)
    expect(response.body.status).toBe('published')
    expect(response.body.draftAt ?? null).toBeNull()
    expect(response.body.trashedAt ?? null).toBeNull()
    expect(response.body.curtidas).toEqual({
      _likeCount: 0,
      _unlikeCount: 0,
      _userReaction: null,
    })
    expect(Object.keys(response.body.nota).sort()).toEqual([
      '_average',
      '_count',
      '_userValue',
    ])
  })

  it('a list body answers 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Corpo Lista')

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send([1, 2])

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('USER with fillWithCurrentUserWhenEmpty fills in the actor, and not the visitor', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Publica Fill', {
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ),
    })
    await addField(cookies, table.slug, {
      name: 'Resp',
      type: 'USER',
      fillWithCurrentUserWhenEmpty: true,
    })
    const ids = (value: Array<{ _id: string }>): string[] =>
      value.map((item) => String(item._id))

    const own = await post(cookies, table.slug, { nome: 'meu', resp: [] })
    const anonymous = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .send({ nome: 'anonimo' })

    expect(ids(own.body.resp)).toEqual([user._id])
    expect(anonymous.statusCode).toBe(201)
    expect(ids(anonymous.body.resp ?? [])).toEqual([])
    expect(anonymous.body.creator ?? null).toBeNull()
  })

  it('a relationship with a ceiling: more links than max answers 409 on creation, on edit and on the draft', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = await provisionTable(cookies, 'Max Alvo')
    const source = await provisionTable(cookies, 'Max Origem')
    await addField(cookies, source.slug, {
      name: 'Refs',
      type: 'RELATIONSHIP',
      multiple: true,
      relationship: {
        table: { _id: target._id, slug: target.slug },
        field: { _id: target.nameId, slug: 'nome' },
        order: 'asc',
        onDelete: 'SET_NULL',
        mirror: { multiple: true, visible: true },
        max: 1,
      },
    })
    const first = await addRow(cookies, target.slug, { nome: 'a1' })
    const second = await addRow(cookies, target.slug, { nome: 'a2' })
    const kept = await addRow(cookies, source.slug, {
      nome: 'y',
      refs: [first],
    })

    const created = await post(cookies, source.slug, {
      nome: 'x',
      refs: [first, second],
    })
    const updated = await supertest(kernel.server)
      .put(`/tables/${source.slug}/rows/${kept}`)
      .set('Cookie', cookies)
      .send({ refs: [first, second] })
    const draft = await supertest(kernel.server)
      .patch(`/tables/${source.slug}/rows/auto-save`)
      .set('Cookie', cookies)
      .send({ nome: 'z', refs: [first, second] })

    for (const response of [created, updated, draft]) {
      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('RELATIONSHIP_SOURCE_MAX')
    }
  })

  it('a required field hidden on the form does not block whoever does not see it', async () => {
    const owner = await createAuthenticatedUser()
    const writer = await createAuthenticatedUserInGroup({
      groupSlug: 'ESCRITOR_PUBLICO',
      groupName: 'Escritor publico',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ],
    })
    const table = await provisionTable(owner.cookies, 'Req Oculto', {
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
        TABLE_PERMISSION.VIEW_FIELD,
      ),
    })
    await addField(owner.cookies, table.slug, {
      name: 'Interno',
      type: 'TEXT_SHORT',
      required: true,
      permissions: {
        list: { kind: 'PUBLIC', group: null },
        form: { kind: 'NOBODY', group: null },
        detail: { kind: 'PUBLIC', group: null },
      },
    })

    const response = await post(writer.cookies, table.slug, {
      nome: 'custom',
      interno: 'x',
    })

    expect(response.statusCode).toBe(201)
  })
})

/**
 * Writing under field visibility (FLD-09): a field without read vanishes from the
 * response and a field without write is discarded.
 */
describe('E2E Row Create field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the field without detail vanishes from the response and the one without form is discarded', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)

    const created = await supertest(kernel.server)
      .post(`/tables/${vis.slug}/rows`)
      .set('Cookie', vis.custom.cookies)
      .send({ nome: 'v', sigilo: 's', interno: 'i' })
    const stored = await supertest(kernel.server)
      .get(`/tables/${vis.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)

    expect(created.statusCode).toBe(201)
    expect(created.body.sigilo).toBeUndefined()
    expect(stored.body.sigilo).toBe('s')
    expect(stored.body.interno ?? null).toBeNull()
  })
})
