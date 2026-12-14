import {
  FIELD_TYPE,
  TABLE_STYLE,
  TABLE_TYPE,
  TableSchemas,
} from '@lowcodejs/shared'
import type { Field, GroupConfiguration } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { resetAllRateLimits } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * The whole path, end to end: generate the credential through the REST route,
 * connect as an agent through the MCP endpoint and work on the board.
 *
 * It is the only point of the system where a raw string becomes `request.user`, so
 * what is required here is the limit: what the credential does **not** reach, and what
 * happens when it stops being valid.
 */
const COLUMNS = [
  { id: 'a-fazer', label: 'A fazer', color: '#3b82f6' },
  { id: 'fazendo', label: 'Fazendo', color: '#f59e0b' },
]

let cookies: string[] = []
let secret = ''
let accessId = ''

/** A JSON-RPC call on the MCP endpoint, with the credential in the header. */
function mcp(body: object, token: string = secret): supertest.Test {
  return supertest(kernel.server)
    .post('/mcp')
    .set('Authorization', `Bearer ${token}`)
    .set('Accept', 'application/json, text/event-stream')
    .send(body)
}

function call(
  name: string,
  args: Record<string, unknown> = {},
  id = 1,
): supertest.Test {
  return mcp({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  })
}

/** The body of a tool response, already unwrapped from JSON-RPC. */
function payloadOf(response: {
  body: { result?: { content?: Array<{ text: string }>; isError?: boolean } }
}): { isError: boolean; text: string } {
  const text = response.body.result?.content?.[0]?.text ?? '{}'
  return { isError: response.body.result?.isError === true, text }
}

/** A card created through the REST route, as the screen creates it; returns the id. */
async function cardViaRest(titulo: string, listValue: string): Promise<string> {
  const created = await supertest(kernel.server)
    .post('/tables/products/rows')
    .set('Cookie', cookies)
    .send({ titulo, lista: [listValue] })

  expect(created.status).toBe(201)
  return String(created.body._id)
}

describe('E2E MCP Kanban Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})

    const auth = await createAuthenticatedUser()
    cookies = auth.cookies

    // The comments group, built as the Kanban template builds it: a
    // FIELD_GROUP subtable with `comentario`, `autor` and `data`: the board has the
    // real shape of the template, which `board_read` describes.
    const subFields = [
      await stores.fields.create(
        fieldPayload({
          name: 'Comentário',
          slug: 'comentario',
          type: FIELD_TYPE.TEXT_LONG,
        }),
      ),
      await stores.fields.create(
        fieldPayload({
          name: 'Autor',
          slug: 'autor',
          type: FIELD_TYPE.USER,
        }),
      ),
      await stores.fields.create(
        fieldPayload({ name: 'Data', slug: 'data', type: FIELD_TYPE.DATE }),
      ),
    ]

    const groupFields: Field[] = subFields

    const groupTable = await stores.tables.create({
      owner: auth.user._id,
      name: 'Comentários',
      slug: 'comentarios',
      description: 'Grupo de comentários',
      logo: null,
      type: TABLE_TYPE.FIELD_GROUP,
      style: TABLE_STYLE.LIST,
      fields: groupFields.map((field) => field._id),
      fieldOrderForm: [],
      fieldOrderList: [],
      _schema: TableSchemas.of(groupFields),
      methods: {
        beforeSave: { code: null },
        afterSave: { code: null },
        onLoad: { code: null },
      },
    })

    const group: GroupConfiguration = {
      _id: groupTable._id.toString(),
      slug: 'comentarios',
      name: 'Comentários',
      fields: groupFields,
      _schema: TableSchemas.of(groupFields),
    }

    const { table, fields } = await seedTable({
      owner: auth.user._id,
      slug: 'products',
      style: TABLE_STYLE.KANBAN,
      fields: [
        fieldPayload({ name: 'Título', slug: 'titulo' }),
        fieldPayload({
          name: 'Lista',
          slug: 'lista',
          type: FIELD_TYPE.DROPDOWN,
          dropdown: COLUMNS,
        }),
        fieldPayload({
          name: 'Comentários',
          slug: 'comentarios',
          type: FIELD_TYPE.FIELD_GROUP,
          multiple: true,
          group: { _id: groupTable._id.toString(), slug: 'comentarios' },
        }),
      ],
    })

    // `seedTable` builds `_schema` without knowing any group, so the
    // embedded path of the FIELD_GROUP field is redone here with the group in hand.
    const withGroup = TableSchemas.of(fields, [group])

    await stores.tables
      .collection()
      .updateOne(
        { _id: table._id },
        { $set: { _schema: withGroup, groups: [group] } },
      )

    const created = await supertest(kernel.server)
      .post('/tables/products/ai-access')
      .set('Cookie', cookies)
      .send({ label: 'Claude no board', expiresInDays: 30 })

    expect(created.status).toBe(201)
    secret = created.body.secret
    accessId = created.body._id
  })

  describe('tools/list', () => {
    it('exposes the board tools and none that deletes', async () => {
      const response = await mcp({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      })

      expect(response.status).toBe(200)

      const names: string[] = response.body.result.tools.map(
        (tool: { name: string }) => tool.name,
      )

      expect(names).toContain('board_read')
      expect(names).toContain('card_create')
      expect(names).toContain('card_move')

      // The absence is the guarantee. If someone adds a destructive tool,
      // this test warns before the credential exists in production.
      const destrutivas = names.filter((name) =>
        /delete|remove|trash|destroy|apagar|excluir/i.test(name),
      )
      expect(destrutivas).toEqual([])
    })

    it('declara readOnlyHint: leitura true, escrita false', async () => {
      const response = await mcp({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      })

      const hints = Object.fromEntries(
        response.body.result.tools.map(
          (tool: {
            name: string
            annotations?: { readOnlyHint?: boolean }
          }) => [tool.name, tool.annotations?.readOnlyHint],
        ),
      )

      expect(hints).toEqual({
        board_read: true,
        cards_list: true,
        card_read: true,
        card_create: false,
        card_update: false,
        card_move: false,
        card_comment: false,
        card_task_set: false,
      })
    })
  })

  describe('read and write', () => {
    it('reads the board and the card created by the screen', async () => {
      const board = payloadOf(await call('board_read'))
      expect(board.isError).toBe(false)

      const parsed = JSON.parse(board.text)
      expect(parsed.board).toBeTruthy()
      expect(parsed.listField).toBe('lista')
      expect(parsed.columns.map((c: { id: string }) => c.id)).toContain(
        'a-fazer',
      )

      const id = await cardViaRest('Escrito na tela', 'a-fazer')

      const read = payloadOf(await call('card_read', { id }))
      expect(read.isError).toBe(false)
      // `card_read` answers the whole row (every field by its slug), not the summary of the list.
      expect(JSON.parse(read.text).titulo).toBe('Escrito na tela')
      expect(JSON.parse(read.text).lista).toEqual(['a-fazer'])
    })

    it('lists the cards of a single column', async () => {
      await cardViaRest('Primeiro', 'a-fazer')
      await cardViaRest('Segundo', 'fazendo')

      const listed = payloadOf(await call('cards_list', { list: 'a-fazer' }))
      expect(listed.isError).toBe(false)

      const parsed = JSON.parse(listed.text)
      expect(parsed.total).toBe(1)
      expect(parsed.cards[0].title).toBe('Primeiro')
    })

    // `docs/DECISIONS.md` #37: an assistant write only with confirmation on the
    // screen, and the credential has no screen. No write is applied.
    it('refuses every write without applying: requires confirmation in the app', async () => {
      const id = await cardViaRest('Intocado', 'a-fazer')

      // One request at a time: supertest closes the server the first request opened, and
      // a `Test` built ahead of its turn finds it closed.
      const attempts: Array<[string, Record<string, unknown>, number]> = [
        ['card_create', { title: 'Do agente', list: 'a-fazer' }, 1],
        ['card_update', { id, fields: { titulo: 'Trocado' } }, 2],
        ['card_move', { id, list: 'fazendo' }, 3],
        ['card_comment', { id, text: 'Nota do agente' }, 4],
        ['card_task_set', { id, index: 1, done: true }, 5],
      ]

      for (const [name, args, requestId] of attempts) {
        const result = payloadOf(await call(name, args, requestId))
        expect(result.isError).toBe(true)
        expect(result.text).toContain('CONFIRMATION_REQUIRED')
      }

      const viaRest = await supertest(kernel.server)
        .get(`/tables/products/rows/${id}`)
        .set('Cookie', cookies)
      expect(viaRest.body.titulo).toBe('Intocado')

      const listedValue = JSON.parse(payloadOf(await call('cards_list')).text)
      expect(listedValue.total).toBe(1)
    })

    it('there is no tool to delete the card', async () => {
      const id = await cardViaRest('Card', 'a-fazer')

      const attempt = payloadOf(await call('card_delete', { id }, 9))

      expect(attempt.isError).toBe(true)

      const still = await supertest(kernel.server)
        .get(`/tables/products/rows/${id}`)
        .set('Cookie', cookies)

      expect(still.status).toBe(200)
    })
  })

  describe('credential limits', () => {
    it('refuses an invalid secret', async () => {
      const response = await mcp(
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
        'lcj_naoexisteesse',
      )

      expect(response.status).toBe(401)
    })

    it('refuses a request without the header', async () => {
      const response = await supertest(kernel.server)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })

      expect(response.status).toBe(401)
      expect(response.headers['x-ratelimit-limit']).toBe('120')
    })

    it('stops working as soon as it is revoked', async () => {
      const before = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
      expect(before.status).toBe(200)

      const revoked = await supertest(kernel.server)
        .delete(`/tables/products/ai-access/${accessId}`)
        .set('Cookie', cookies)

      expect(revoked.status).toBe(200)

      const after = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
      expect(after.status).toBe(401)
    })

    it('refuses a credential whose plane is not the request one', async () => {
      // The MCP request does not send `X-Workspace`, so it runs in the installation
      // plane. A credential that claims to belong to an environment cannot
      // be accepted there — otherwise the secret would cross the plane boundary, which
      // is the boundary between customers. The model is `scoped`, so the lookup by
      // hash simply does not find it.
      await stores.aiAccesses
        .collection()
        .updateOne({ _id: accessId }, { $set: { workspace: new ObjectId() } })

      const response = await mcp({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      })

      expect(response.status).toBe(401)
    })

    it('the credential of one board does not reach another', async () => {
      const auth = await createAuthenticatedUser()

      await seedTable({
        owner: auth.user._id,
        slug: 'outra-tabela',
        fields: [fieldPayload({ name: 'Título', slug: 'titulo' })],
      })

      // No tool accepts a table slug: the table comes from the credential.
      // The test checks that the reached board stays the credential's.
      const board = JSON.parse(payloadOf(await call('board_read')).text)
      expect(board.slug).toBe('products')
    })
  })
})

/**
 * The protocol in the API suite (AI-02), on a Kanban template board: the
 * handshake, the ping and the unknown method; the board with the column of the cards
 * without a list; the refused credential forms (401) and the Accept without stream
 * (406); the inactive owner; an argument outside the inputSchema and the board that stopped
 * being Kanban or went to the trash; the counted usage; and the quota of 120
 * calls per minute.
 */
describe('E2E MCP protocol', () => {
  let ownerCookies: string[] = []
  let ownerId = ''
  let token = ''
  let board = ''
  let accessId = ''

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
    await resetAllRateLimits()
    const auth = await createAuthenticatedUser()
    ownerCookies = auth.cookies
    ownerId = auth.user._id
    const cloned = await supertest(kernel.server)
      .post('/tools/clone-table')
      .set('Cookie', ownerCookies)
      .send({ baseTableId: 'KANBAN_TEMPLATE', name: 'Quadro Agente' })
    board = cloned.body.slug
    const created = await supertest(kernel.server)
      .post(`/tables/${board}/ai-access`)
      .set('Cookie', ownerCookies)
      .send({ label: 'agente' })
    token = created.body.secret
    accessId = created.body._id
  })

  function rpc(
    body: object,
    headers: Record<string, string> = {},
  ): supertest.Test {
    const request = supertest(kernel.server)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
    for (const [name, value] of Object.entries({
      Authorization: `Bearer ${token}`,
      ...headers,
    }))
      request.set(name, value)
    return request.send(body)
  }

  function tool(
    name: string,
    args: Record<string, unknown> = {},
  ): supertest.Test {
    return rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    })
  }

  function outcome(response: supertest.Response): {
    isError: boolean
    text: string
  } {
    const text = response.body.result?.content?.[0]?.text ?? ''
    return { isError: response.body.result?.isError === true, text }
  }

  const LIST = { jsonrpc: '2.0', id: 1, method: 'tools/list' }

  it('initialize, ping, unknown method and the model board_read', async () => {
    const init = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 't', version: '1' },
      },
    })
    const ping = await rpc({ jsonrpc: '2.0', id: 2, method: 'ping' })
    const unknown = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/list',
    })
    const read = outcome(await tool('board_read'))
    const parsed = JSON.parse(read.text)

    expect(init.statusCode).toBe(200)
    expect(init.body.result.serverInfo.name).toBe('lowcodejs-kanban')
    expect(ping.statusCode).toBe(200)
    expect(unknown.body.error.code).toBe(-32601)
    expect(read.isError).toBe(false)
    expect(parsed.slug).toBe(board)
    expect(parsed.columns.map((column: { id: string }) => column.id)).toContain(
      '__sem_lista__',
    )
    expect(Array.isArray(parsed.fields)).toBe(true)
  })

  it('wrong prefix, without lcj_, non-existent secret and inactive owner: 401; Accept without stream: 406', async () => {
    const responses = [
      await rpc(LIST, { Authorization: `Token ${token}` }),
      await rpc(LIST, { Authorization: 'Bearer abc' }),
      await rpc(LIST, { Authorization: `Bearer lcj_${'A'.repeat(43)}` }),
    ]
    const noStream = await rpc(LIST, { Accept: 'application/json' })
    await stores.users
      .collection()
      .updateOne({ _id: ownerId }, { $set: { status: 'INACTIVE' } })
    const inactive = await rpc(LIST)

    for (const response of responses) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '401 AUTHENTICATION_REQUIRED',
      )
    }
    expect(noStream.statusCode).toBe(406)
    expect(noStream.body.error.code).toBe(-32000)
    expect(inactive.statusCode).toBe(401)
  })

  it('argument outside the inputSchema, board that stopped being Kanban and board in the trash: tool error', async () => {
    const extra = outcome(await tool('board_read', { tabela: 'outra' }))
    const unknown = outcome(await tool('card_delete', { id: 'x' }))
    await stores.tables
      .collection()
      .updateOne({ slug: board }, { $set: { style: 'LIST' } })
    const notKanban = outcome(await tool('board_read'))
    await stores.tables
      .collection()
      .updateOne(
        { slug: board },
        { $set: { style: 'KANBAN', trashed: true, trashedAt: new Date() } },
      )
    const trashed = outcome(await tool('board_read'))

    expect(extra.isError).toBe(true)
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toMatch(/^TOOL_NOT_FOUND: /)
    expect(notKanban.isError).toBe(true)
    expect(trashed.isError).toBe(true)
    expect(trashed.text).toMatch(/^TABLE_NOT_FOUND: /)
  })

  it('the credential usage is accounted', async () => {
    await tool('board_read')
    await tool('cards_list')

    await vi.waitFor(
      async () => {
        const stored = await stores.aiAccesses
          .collection()
          .findOne({ _id: accessId })
        expect(stored?.usageCount ?? 0).toBeGreaterThan(0)
        expect(stored?.lastUsedAt).toBeTruthy()
      },
      { timeout: 2000, interval: 100 },
    )
  })

  it('the 121st call in one minute gets 429 with Retry-After', async () => {
    let last: supertest.Response | null = null
    for (let index = 0; index < 121; index++) {
      last = await rpc({ jsonrpc: '2.0', id: index, method: 'ping' })
      if (last.statusCode === 429) break
    }
    await resetAllRateLimits()

    expect(last?.statusCode).toBe(429)
    expect(last?.body.code).toBe('TOO_MANY_REQUESTS')
    expect(last?.headers['retry-after']).toBeTruthy()
  })
})
