import {
  FIELD_TYPE,
  TABLE_STYLE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  FIELD_NATIVE_LIST,
} from '@lowcodejs/shared'
import type { TableMember } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest'

import { I18nText } from '#core/i18n'
import { logger } from '#core/logger'
import NotificationService from '#services/notification/notification.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  allTypesRow,
  MINIMAL_TABLE_PUT,
  PASSWORD_MASK,
  provisionAllTypesTable,
  provisionTable,
  setTableScripts,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedForumTable,
  seedTable,
} from '#tests/table-seed-fixtures'

// Creates the `products` table (Name field) with the given owner and members. Used
// by the member profile access scenarios (viewer allows, contributor
// only theirs).
async function buildProductsTable(
  ownerId: string,
  members: TableMember[],
  beforeSaveCode: string | null = null,
): Promise<void> {
  // Includes the native fields (FIELD_NATIVE_LIST brings the CREATOR field) besides the
  // Name field, replicating what `POST /tables` does. Without `creator` in the _schema
  // `strict` would discard the row owner and the OWN enforcement would never match.
  await seedTable({
    owner: ownerId,
    members,
    beforeSaveCode,
    fields: [
      ...FIELD_NATIVE_LIST,
      fieldPayload(),
      fieldPayload({ name: 'Autor', slug: 'autor' }),
    ],
  })
}

describe('E2E Table Row Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('PUT /tables/:slug/rows/:_id', () => {
    /**
     * The member notification insert ran inside the request after the row
     * was saved, so its failure answered 500 for an update that was already
     * written. It now leaves by domain event and the failure is logged.
     */
    it('a failed member notification keeps the update 2xx and is logged', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const assignee = await createAuthenticatedUser({
        email: 'responsavel-falha@lowcodejs.test',
      })
      await seedTable({
        owner: user._id,
        style: TABLE_STYLE.KANBAN,
        fields: [
          fieldPayload(),
          fieldPayload({
            name: 'Responsavel',
            slug: 'responsavel',
            type: FIELD_TYPE.USER,
            multiple: true,
          }),
        ],
      })
      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Card' })
      expect(created.statusCode).toBe(201)

      const notify = vi
        .spyOn(
          getInstanceByToken<NotificationService>(NotificationService),
          'notify',
        )
        .mockRejectedValue(new Error('notification insert failed'))
      const logged = vi.spyOn(logger, 'error')

      const response = await supertest(kernel.server)
        .put(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Card atribuido', responsavel: [assignee.user._id] })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Card atribuido')
      expect(notify).toHaveBeenCalled()
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'row.members.added' }),
        '[domain-events][subscriber-error]',
      )
    })

    it('must update the row successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const rowId = createResponse.body._id

      const response = await supertest(kernel.server)
        .put(`/tables/products/rows/${rowId}`)
        .set('Cookie', cookies)
        .send({ name: 'Product Updated' })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Product Updated')
    })

    it('refuses a row update for a VIEWER member (403)', async () => {
      const owner = await createAuthenticatedUser()
      const viewer = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
        ],
      })

      await buildProductsTable(owner.user._id, [
        { user: viewer.user._id, profile: TABLE_PROFILE.VIEWER },
      ])

      // The owner creates the row.
      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', owner.cookies)
        .send({ name: 'Product 1' })

      // The VIEWER tries to edit. Until this fix the matrix gave
      // UPDATE_ROW: ALLOW to the lowest privilege profile, and this test pinned the
      // 200 -- documenting the defect instead of blocking it.
      //
      // The `permissionSlugs` above is the second half of the assertion: the account only has
      // VIEW_TABLE and VIEW_ROW in the group, never UPDATE_ROW. The old 200 proved
      // that the member profile branch returns `allowed` without crossing it with the
      // global capability, unlike the binding branch.
      const response = await supertest(kernel.server)
        .put(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', viewer.cookies)
        .send({ name: 'Product Updated' })

      expect(response.statusCode).toBe(403)

      // The row did not change: the 403 blocked before the write, and not after.
      const after = await supertest(kernel.server)
        .get(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', owner.cookies)
      expect(after.body.name).toBe('Product 1')
    })

    // The body was spread into the write document and Mongoose's `strict`
    // accepts every path the `model-builder` injects: a `creator` in the PUT
    // transferred the ownership of the record, and a `trashedAt: null` restored outside the
    // trash flow.
    it('refuses a native coming from the body and does not transfer the row ownership', async () => {
      const owner = await createAuthenticatedUser()
      const another = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
        ],
      })

      await buildProductsTable(owner.user._id, [])

      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', owner.cookies)
        .send({ name: 'Product 1' })

      const response = await supertest(kernel.server)
        .put(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', owner.cookies)
        .send({ name: 'Product Updated', creator: another.user._id })

      expect(response.statusCode).toBe(422)
      expect(response.body.errors.creator).toBeDefined()

      const afterValue = await supertest(kernel.server)
        .get(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', owner.cookies)

      expect(
        String(afterValue.body.creator?._id ?? afterValue.body.creator),
      ).toBe(owner.user._id)
      expect(afterValue.body.name).toBe('Product 1')
    })

    // `context.userId` came from `body.creator`: an id chosen by the client
    // decided who the script thought was editing. Without `creator` in the body
    // (the normal case, and now the only way) the script saw an empty string.
    it('the script context.userId is the authenticated actor, not the body', async () => {
      const owner = await createAuthenticatedUser()

      await buildProductsTable(
        owner.user._id,
        [],
        "field.set('autor', context.userId);",
      )

      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', owner.cookies)
        .send({ name: 'Product 1' })

      const response = await supertest(kernel.server)
        .put(`/tables/products/rows/${created.body._id}`)
        .set('Cookie', owner.cookies)
        .send({ name: 'Product Updated' })

      expect(response.statusCode).toBe(200)
      expect(response.body.autor).toBe(owner.user._id)
    })

    it('CONTRIBUTOR edits their own row, but not that of another (only theirs)', async () => {
      const owner = await createAuthenticatedUser()
      const contributor = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
          TABLE_PERMISSION.UPDATE_ROW,
        ],
      })

      await buildProductsTable(owner.user._id, [
        { user: contributor.user._id, profile: TABLE_PROFILE.CONTRIBUTOR },
      ])

      // Row do dono.
      const ownerRow = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', owner.cookies)
        .send({ name: 'Owner Row' })

      // Row do proprio contributor.
      const ownRow = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', contributor.cookies)
        .send({ name: 'My Row' })

      expect(ownRow.statusCode).toBe(201)

      // Edita a propria: 200.
      const okResponse = await supertest(kernel.server)
        .put(`/tables/products/rows/${ownRow.body._id}`)
        .set('Cookie', contributor.cookies)
        .send({ name: 'My Row Updated' })

      expect(okResponse.statusCode).toBe(200)
      expect(okResponse.body.name).toBe('My Row Updated')

      // Edita a do dono: 403 OWN_ROW_ONLY.
      const deniedResponse = await supertest(kernel.server)
        .put(`/tables/products/rows/${ownerRow.body._id}`)
        .set('Cookie', contributor.cookies)
        .send({ name: 'Stolen' })

      expect(deniedResponse.statusCode).toBe(403)
      expect(deniedResponse.body.code).toBe('OWN_ROW_ONLY')
    })
  })
})

/**
 * Private forum channels were enforced only on the forum routes
 * and the group routes; the generic row update answered a non-member with
 * the whole channel and let it add itself to the members.
 */
describe('E2E row update on a private forum channel', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('refuses a non-member and leaves the channel as it was', async () => {
    const { table, rowId } = await seedForumTable({ members: true })
    const outsider = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put(`/tables/canais/rows/${rowId}`)
      .set('Cookie', outsider.cookies)
      .send({ membros: [outsider.user._id] })

    // The private channel does not exist for whoever is outside (backend.md §4.6).
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
    expect(JSON.stringify(response.body)).not.toContain('mensagens')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect((stored?.membros ?? []).map(String)).not.toContain(outsider.user._id)
  })
})

describe('E2E Row Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND for an id that does not exist', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })

    const response = await supertest(kernel.server)
      .put('/tables/products/rows/507f1f77bcf86cd799439011')
      .set('Cookie', cookies)
      .send({ name: 'Fantasma' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })

    const response = await supertest(kernel.server)
      .put('/tables/products/rows/nao-e-um-id')
      .set('Cookie', cookies)
      .send({ name: 'Fantasma' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session and keeps the row', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({ owner: user._id })
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ name: 'Product 1' })

    const response = await supertest(kernel.server)
      .put(`/tables/products/rows/${created.body._id}`)
      .send({ name: 'Anonimo' })

    expect(response.statusCode).toBe(401)
    const stored = await (
      await rowCollection(table)
    ).findOne({ _id: String(created.body._id) })
    expect(stored?.name).toBe('Product 1')
  })
})

/**
 * The edit of the API suite (ROW-03) over tables created through the route: the PUT is
 * partial, recomputes the record slug, revalidates the body and notifies the
 * card's new member.
 */
describe('E2E Row Update partial', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function put(
    cookies: string[],
    slug: string,
    id: string,
    body: string | object,
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`/tables/${slug}/rows/${id}`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('only the sent field changes, the updater is the actor and {} changes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const editor = await createAuthenticatedUser({
      email: 'editor-row@example.com',
    })
    const table = await provisionAllTypesTable(owner.cookies)
    const id = await addRow(owner.cookies, table.slug, allTypesRow())

    const edited = await put(editor.cookies, table.slug, id, {
      texto: 'editado',
    })
    const empty = await put(owner.cookies, table.slug, id, {})

    expect(edited.statusCode).toBe(200)
    expect(edited.body).toMatchObject({
      texto: 'editado',
      inteiro: '42',
      status: 'published',
      draftAt: null,
    })
    expect(edited.body.updater._id).toBe(editor.user._id)
    expect(edited.body.creator._id).toBe(owner.user._id)
    expect(empty.statusCode).toBe(200)
    expect(empty.body.texto).toBe('editado')
  })

  it('renomear recalcula o sharedRowSlug', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Slug Edit')
    await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({
        name: 'Slug Edit',
        ...MINIMAL_TABLE_PUT,
        rowSlugFieldId: table.nameId,
      })
      .expect(200)
    const id = await addRow(cookies, table.slug, { nome: 'Antes' })

    const renamed = await put(cookies, table.slug, id, {
      nome: 'Linha Renomeada',
    })

    expect(renamed.statusCode).toBe(200)
    expect(renamed.body.sharedRowSlug).toBe('linha-renomeada')
  })

  it('an invalid value, a non-object body, trash and a foreign IS_UNIQUE are refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    const first = allTypesRow()
    const a = await addRow(cookies, table.slug, first)
    const b = await addRow(cookies, table.slug, allTypesRow())

    const ownEmail = await put(cookies, table.slug, a, { email: first.email })
    const otherEmail = await put(cookies, table.slug, b, {
      email: first.email,
    })
    const notInteger = await put(cookies, table.slug, a, { inteiro: 'abc' })
    const notObject = await put(cookies, table.slug, a, '"x"').set(
      'Content-Type',
      'application/json',
    )
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${a}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const trashed = await put(cookies, table.slug, a, { texto: 'x' })

    expect(ownEmail.statusCode).toBe(200)
    expect(otherEmail.statusCode).toBe(422)
    expect(otherEmail.body.code).toBe('VALIDATION_ERROR')
    expect(notInteger.statusCode).toBe(422)
    expect(notInteger.body.code).toBe('VALIDATION_ERROR')
    expect([400, 422]).toContain(notObject.statusCode)
    expect(trashed.statusCode).toBe(404)
    expect(trashed.body.code).toBe('ROW_NOT_FOUND')
  })

  it('KANBAN: the new card member receives ROW_MEMBER_ASSIGNED', async () => {
    const { cookies } = await createAuthenticatedUser()
    const assignee = await createAuthenticatedUser({
      email: 'membro-card@example.com',
    })
    const board = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Quadro Membros', style: TABLE_STYLE.KANBAN })
      .expect(201)
    const slug = String(board.body.slug)
    await addField(cookies, slug, {
      name: 'Membros',
      type: 'USER',
      multiple: true,
    })
    const card = await addRow(cookies, slug, { nome: 'Cartao' })
    const notify = vi.spyOn(
      getInstanceByToken<NotificationService>(NotificationService),
      'notify',
    )

    const response = await put(cookies, slug, card, {
      membros: [assignee.user._id],
    })

    expect(response.statusCode).toBe(200)
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'ROW_MEMBER_ASSIGNED',
          userIds: [assignee.user._id],
        }),
      ),
    )
  })
})

/**
 * The table scripts in the API suite (ROW-14), through the row route:
 * beforeSave changes the document with the actor context, afterSave runs on
 * creation and on edit, a broken or looping script does not bring down the write,
 * onLoad does not run on the backend and notify.send respects the recipients ceiling.
 */
describe('E2E Row table scripts on write', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  type ScriptsEnv = { cookies: string[]; userId: string; slug: string }

  /** "Scripts" table with the `aa` and `bb` fields. */
  async function scriptsEnv(): Promise<ScriptsEnv> {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Scripts')
    await addField(cookies, table.slug, { name: 'Aa', type: 'TEXT_SHORT' })
    await addField(cookies, table.slug, { name: 'Bb', type: 'TEXT_SHORT' })
    return { cookies, userId: user._id, slug: table.slug }
  }

  function scripts(
    env: ScriptsEnv,
    code: { beforeSave?: string; afterSave?: string; onLoad?: string },
  ): Promise<void> {
    return setTableScripts(env.cookies, env, 'Scripts', code)
  }

  function create(env: ScriptsEnv, body: object): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${env.slug}/rows`)
      .set('Cookie', env.cookies)
      .send(body)
  }

  function update(env: ScriptsEnv, id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .put(`/tables/${env.slug}/rows/${id}`)
      .set('Cookie', env.cookies)
      .send(body)
  }

  function notified(): MockInstance<NotificationService['notify']> {
    return vi.spyOn(
      getInstanceByToken<NotificationService>(NotificationService),
      'notify',
    )
  }

  it('beforeSave changes the document on creation and on edit, with the actor context, and does not touch a native', async () => {
    const env = await scriptsEnv()
    await scripts(env, {
      beforeSave:
        "field.set('bb', String(field.get('aa')).toUpperCase() + '|' + context.userId + '|' + context.action + '|' + context.table.slug); field.set('creator', 'x')",
    })

    const created = await create(env, { nome: 'x', aa: 'abc' })
    const updated = await update(env, created.body._id, { aa: 'def' })

    expect(created.statusCode).toBe(201)
    expect(created.body.bb).toBe(`ABC|${env.userId}|novo_registro|${env.slug}`)
    expect(created.body.creator._id).toBe(env.userId)
    expect(updated.statusCode).toBe(200)
    expect(updated.body.bb).toBe(
      `DEF|${env.userId}|editar_registro|${env.slug}`,
    )
  })

  it('afterSave notifies on creation and on edit; beforeSave notifies once per creation', async () => {
    const env = await scriptsEnv()
    const notify = notified()
    const sent = (title: string): number =>
      notify.mock.calls.filter(([input]) =>
        JSON.stringify(input).includes(title),
      ).length
    await scripts(env, {
      beforeSave: `(async () => { await notify.send({userIds:['${env.userId}'], title:'antes'}) })()`,
      afterSave: `(async () => { await notify.send({userIds:['${env.userId}'], title:'depois'}) })()`,
    })

    const created = await create(env, { nome: 'n' })
    await vi.waitFor(() => expect(sent('depois')).toBe(1))
    await update(env, created.body._id, { aa: 'x' }).expect(200)
    await vi.waitFor(() => expect(sent('depois')).toBe(2))

    expect(sent('antes')).toBe(2)
  })

  it('notify.send with 51 recipients notifies nobody', async () => {
    const env = await scriptsEnv()
    const notify = notified()
    const ids = [
      env.userId,
      ...Array.from({ length: 50 }, (_, index) =>
        (index + 1).toString(16).padStart(24, '0'),
      ),
    ]
    await scripts(env, {
      afterSave: `(async () => { await notify.send({userIds:${JSON.stringify(ids)}, title:'teto'}); await notify.send({userIds:['${env.userId}'], title:'dentro'}) })()`,
    })

    await create(env, { nome: 'n' }).expect(201)

    // The second call proves the script ran; the first does not arrive. The
    // script title goes through the passthrough key (`untranslated`).
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ title: I18nText.untranslated('dentro') }),
      ),
    )
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('beforeSave with a syntax error blocks neither creation nor edit', async () => {
    const env = await scriptsEnv()
    const before = await create(env, { nome: 'antes' })
    await stores.tables
      .collection()
      .updateOne(
        { slug: env.slug },
        { $set: { 'methods.beforeSave.code': '((' } },
      )

    const updated = await update(env, before.body._id, { aa: 'x' })
    const created = await create(env, { nome: 'depois' })

    expect(updated.statusCode).toBe(200)
    expect(created.statusCode).toBe(201)
  })

  it('an infinite loop in beforeSave hits the timeout and the API stays up', async () => {
    const env = await scriptsEnv()
    const row = await create(env, { nome: 'loop' })
    await scripts(env, { beforeSave: 'while(true){}' })

    const started = Date.now()
    const updated = await update(env, row.body._id, { aa: 'x' })
    const elapsed = Date.now() - started
    const health = await supertest(kernel.server).get('/health-check')

    expect(updated.statusCode).toBe(200)
    expect(elapsed).toBeGreaterThan(4000)
    expect(elapsed).toBeLessThan(15_000)
    expect(health.statusCode).toBe(200)
  }, 30_000)

  it('onLoad does not run on the backend', async () => {
    const env = await scriptsEnv()
    await scripts(env, { onLoad: "field.set('bb', 'ONLOAD')" })

    const created = await create(env, { nome: 'o', bb: 'orig' })
    const shown = await supertest(kernel.server)
      .get(`/tables/${env.slug}/rows/${created.body._id}`)
      .set('Cookie', env.cookies)

    expect(created.body.bb).toBe('orig')
    expect(shown.body.bb).toBe('orig')
  })

  it('the draft uses the current table script', async () => {
    const env = await scriptsEnv()
    const draft = (aa: string): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/${env.slug}/rows/auto-save`)
        .set('Cookie', env.cookies)
        .send({ aa })

    await scripts(env, { beforeSave: "field.set('bb', 'V1')" })
    const first = await draft('1')
    await scripts(env, { beforeSave: "field.set('bb', 'V2')" })
    const second = await draft('2')

    expect(first.body.bb).toBe('V1')
    expect(second.body.bb).toBe('V2')
  })
})

/**
 * The edit revalidates what comes (FLD-07, skipMissing) and handles the password (FLD-08):
 * the mask sent back does not change the password, a new password is accepted and `null` or `""`
 * clear it.
 */
describe('E2E Row Update revalidation and password', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('revalidates only what was sent; the mask keeps, a new password gets in and null or empty clear', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    const masked = await addRow(
      cookies,
      table.slug,
      allTypesRow({ senha: PASSWORD_MASK }),
    )
    const put = (id: string, body: object): supertest.Test =>
      supertest(kernel.server)
        .put(`/tables/${table.slug}/rows/${id}`)
        .set('Cookie', cookies)
        .send(body)
    const cleared: Array<string | null> = []
    for (const value of [null, '']) {
      const id = await addRow(cookies, table.slug, allTypesRow())
      await put(id, { senha: value }).expect(200)
      const shown = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/${id}`)
        .set('Cookie', cookies)
      cleared.push(shown.body.senha ?? null)
    }

    const badEmail = await put(masked, { email: 'nao-e-email' })
    const onlyText = await put(masked, { texto: 'so texto' })
    const keep = await put(masked, { senha: PASSWORD_MASK })
    const fresh = await put(masked, { senha: 'nova' })

    expect(badEmail.statusCode).toBe(422)
    expect(badEmail.body.errors.email).toBeTruthy()
    expect(onlyText.statusCode).toBe(200)
    expect(keep.body.senha).toBe(PASSWORD_MASK)
    expect(fresh.statusCode).toBe(200)
    expect(fresh.body.senha).toBe(PASSWORD_MASK)
    expect(cleared).toEqual([null, null])
  })
})

/**
 * The card member notification in the API suite (NOTIF-02): whoever joins
 * receives one, the actor does not, repeating the same members does not generate another, and
 * whoever turned off the toast keeps receiving the notification.
 */
describe('E2E Row Update member notifications', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.notification.collection().deleteMany({})
  })

  it('one per new member, none to the actor, none without a change, even with the toast off', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const assignee = await createAuthenticatedUser({
      email: 'membro-notif@example.com',
    })
    await stores.users
      .collection()
      .updateOne(
        { _id: assignee.user._id },
        { $set: { notificationsEnabled: false } },
      )
    const board = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .send({ name: 'Quadro Notif', style: TABLE_STYLE.KANBAN })
      .expect(201)
    const slug = String(board.body.slug)
    await addField(cookies, slug, {
      name: 'Membros',
      type: 'USER',
      multiple: true,
    })
    const card = await addRow(cookies, slug, { nome: 'Cartao' })
    const members = { membros: [assignee.user._id, user._id] }
    const received = (who: string): Promise<number> =>
      stores.notification.collection().countDocuments({
        userId: who,
        type: 'ROW_MEMBER_ASSIGNED',
      })

    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${card}`)
      .set('Cookie', cookies)
      .send(members)
      .expect(200)
    await vi.waitFor(async () =>
      expect(await received(assignee.user._id)).toBe(1),
    )
    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${card}`)
      .set('Cookie', cookies)
      .send(members)
      .expect(200)
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(await received(assignee.user._id)).toBe(1)
    expect(await received(user._id)).toBe(0)
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Update on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .put(`/tables/canais/rows/${rowId}`)
      .set('Cookie', outsider)
      .send({ nome: 'Invasor' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
