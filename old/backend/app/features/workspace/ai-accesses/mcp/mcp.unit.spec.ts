import { TABLE_STYLE } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import PermissionService from '#services/permission/permission.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { OWNER_ID, seedTable } from '#tests/table-fixtures'
import { seedUser } from '#tests/user-fixtures'

import WorkspaceAiAccessMcpUseCase from './mcp.use-case'

const C1 = '00000000000000000000cc01'
const C2 = '00000000000000000000cc02'
const C3 = '00000000000000000000cc03'
const STRANGER = '0000000000000000000000bb'

const TITLE = FieldFactory.makeTextShortField({
  _id: 'f-titulo',
  name: 'Titulo',
  slug: 'titulo',
})
const LIST = FieldFactory.makeDropdownField(
  [
    { id: 'a-fazer', label: 'A fazer', color: null },
    { id: 'feito', label: 'Feito', color: null },
  ],
  { _id: 'f-lista', name: 'Lista', slug: 'lista' },
)

type World = Readonly<{ w: MemoryWorld; board: Table }>

/** A Kanban board of `OWNER_ID` with two cards in `a-fazer` and one in no column. */
async function world(
  overrides: Partial<Table> = {},
  tables?: TableMemoryRepository,
): Promise<World> {
  const w = new MemoryWorld({ tables })
  await seedUser(w.users, { id: OWNER_ID })
  await seedUser(w.users, { id: STRANGER })
  const board = seedTable(w.tables, {
    slug: 'quadro',
    name: 'Quadro',
    style: TABLE_STYLE.KANBAN,
    fields: [TITLE, LIST],
    ...overrides,
  })
  w.rows.seed(
    'quadro',
    { _id: C1, titulo: 'Primeiro', lista: ['a-fazer'], trashedAt: null },
    { _id: C2, titulo: 'Segundo', lista: ['a-fazer'], trashedAt: null },
    { _id: C3, titulo: 'Solto', trashedAt: null },
  )
  return { w, board }
}

function run(
  { w, board }: World,
  tool: string,
  args: Record<string, unknown> = {},
  access: { table?: string; user?: string } = {},
  extra: Parameters<MemoryWorld['build']>[1] = [],
): ReturnType<WorkspaceAiAccessMcpUseCase['execute']> {
  return w
    .build(WorkspaceAiAccessMcpUseCase, extra)
    .execute(
      tool,
      args,
      { table: access.table ?? board._id, user: access.user ?? OWNER_ID },
      'pt-BR',
    )
}

describe('ai-accesses > mcp', () => {
  it('board_read counts the cards per column, with the cards in no column apart', async () => {
    const result = await run(await world(), 'board_read')

    expect(result.value).toMatchObject({
      board: 'Quadro',
      listField: 'lista',
      columns: [
        { id: 'a-fazer', cards: 2 },
        { id: 'feito', cards: 0 },
        { id: '__sem_lista__', cards: 1 },
      ],
      total: 3,
    })
  })

  it('cards_list filters by column and cuts at the limit', async () => {
    const result = await run(await world(), 'cards_list', {
      list: 'a-fazer',
      limit: 1,
    })

    expect(result.value).toMatchObject({
      total: 2,
      cards: [{ list: 'a-fazer' }],
    })
  })

  it('cards_list answers the cards in no column', async () => {
    const result = await run(await world(), 'cards_list', {
      list: '__sem_lista__',
    })

    expect(result.value).toMatchObject({
      total: 1,
      cards: [{ id: C3, title: 'Solto', list: '__sem_lista__' }],
    })
  })

  it('card_read answers the whole card', async () => {
    const result = await run(await world(), 'card_read', { id: C1 })

    expect(result.value).toMatchObject({ _id: C1, titulo: 'Primeiro' })
  })

  it('answers 404 when the credential board is gone', async () => {
    const result = await run(
      await world(),
      'board_read',
      {},
      {
        table: '00000000000000000000dd99',
      },
    )

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers 401 when the credential owner is gone', async () => {
    const result = await run(
      await world(),
      'board_read',
      {},
      {
        user: '00000000000000000000dd98',
      },
    )

    expect(result.value).toMatchObject({
      status: 401,
      code: 'AUTHENTICATION_REQUIRED',
    })
  })

  it('answers 422 when the board stopped being a Kanban', async () => {
    const result = await run(
      await world({ style: TABLE_STYLE.LIST }),
      'board_read',
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'AI_ACCESS_TABLE_NOT_KANBAN',
    })
  })

  it('answers 404 for a tool that does not exist', async () => {
    const result = await run(await world(), 'card_delete')

    expect(result.value).toMatchObject({ status: 404, code: 'TOOL_NOT_FOUND' })
  })

  it('refuses a credential owner the table no longer lets in', async () => {
    const result = await run(
      await world(),
      'board_read',
      {},
      {
        user: STRANGER,
      },
    )

    expect(result.value).toMatchObject({ status: 404 })
  })

  it.each([
    ['an argument the tool does not accept', 'board_read', { slug: 'x' }],
    ['a missing required argument', 'card_read', {}],
    ['an argument of the wrong type', 'cards_list', { limit: 'dez' }],
    ['a number below the minimum', 'cards_list', { limit: 0 }],
    ['a number above the maximum', 'cards_list', { limit: 501 }],
    ['a blank card id', 'card_read', { id: '  ' }],
  ])('answers 400 for %s', async (_, tool, args) => {
    const result = await run(await world(), tool, args)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
  })

  it('refuses every write: it needs a human confirmation', async () => {
    const w = await world()

    const result = await run(w, 'card_create', { title: 'Novo' })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CONFIRMATION_REQUIRED',
    })
    expect(w.w.rows.of('quadro')).toHaveLength(3)
  })

  it('answers 404 for a card that does not exist', async () => {
    const result = await run(await world(), 'card_read', {
      id: '00000000000000000000cc09',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('translates the refusal of the row listing', async () => {
    const lost = new (class extends TableMemoryRepository {
      override activeDetailBySlug(): Promise<null> {
        return Promise.resolve(null)
      }
    })()

    const result = await run(await world({}, lost), 'board_read')

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 when the permission check fails', async () => {
    const result = await run(await world(), 'board_read', {}, {}, [
      provide(PermissionService, {
        authorize: (): Promise<never> => Promise.reject(new Error('down')),
      }),
    ])

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_AI_ACCESS_MCP_ERROR',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await run(await world(), 'board_read', {}, {}, [
      provide(TableRepository, {
        activeDetail: (): Promise<never> => Promise.reject(new Error('down')),
      }),
    ])

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_AI_ACCESS_MCP_ERROR',
    })
  })
})
