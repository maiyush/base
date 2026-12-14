import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { ForumWorld } from '#tests/row-forum-fixtures'
import {
  FORUM_TABLE,
  forumMocks,
  messagesOf,
  OPEN_CHANNEL,
  PRIVATE_CHANNEL,
  seedForumWorld,
} from '#tests/row-forum-fixtures'

import WorkspaceRowForumMessageMentionReadUseCase from './forum-message-mention-read.use-case'

function world(
  tables: TableMemoryRepository = new TableMemoryRepository(),
): ForumWorld {
  return seedForumWorld(tables, new StorageMemoryRepository())
}

function setup(w: ForumWorld): WorkspaceRowForumMessageMentionReadUseCase {
  return configureServiceTest({
    service: WorkspaceRowForumMessageMentionReadUseCase,
    mocks: forumMocks(w),
  })
}

/** `m-1` mentions `u-1`. */
const PAYLOAD = {
  slug: 'forum',
  _id: OPEN_CHANNEL,
  messageId: 'm-1',
  actor: actorOf('u-1'),
}

describe('rows > forum-message-mention-read', () => {
  it('marks the mention as seen by the actor, once', async () => {
    const w = world()

    await setup(w).execute(PAYLOAD)
    const again = await setup(w).execute(PAYLOAD)

    expect(again.isRight()).toBe(true)
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({
      'mencoes-visualizadas': ['u-1'],
    })
  })

  it('answers 404 to who is not mentioned, and marks nothing', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, actor: actorOf('u-3') })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FORUM_MENTION_NOT_FOUND',
    })
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({
      'mencoes-visualizadas': [],
    })
  })

  it('answers 400 for a forum without the seen field', async () => {
    const tables = new TableMemoryRepository()
    const w = world(tables)
    tables.seed({
      ...FORUM_TABLE,
      _id: 'tbl-forum-antigo',
      slug: 'forum-antigo',
      groups: [
        { slug: 'mensagens', name: 'Mensagens', fields: [], _schema: {} },
      ],
    })

    const result = await setup(w).execute({ ...PAYLOAD, slug: 'forum-antigo' })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_MENTION_READ_FIELD_NOT_FOUND',
    })
  })

  it('answers 404 for a message that does not exist', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      messageId: 'm-9',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FORUM_MESSAGE_NOT_FOUND',
    })
  })

  it('answers 404 ROW_NOT_FOUND, as a missing channel, to who does not see the private channel', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: PRIVATE_CHANNEL,
      actor: actorOf('u-9'),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_NOT_FOUND',
    })
  })

  it('answers 403 when the guard refuses writing on the channel', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(OPEN_CHANNEL, 'Somente leitura')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 403,
      code: 'FORUM_CHANNEL_ACCESS_DENIED',
    })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['channel', { _id: '00000000000000000000dd09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override activeDetailBySlug(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(
      seedForumWorld(failing, new StorageMemoryRepository()),
    ).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_FORUM_MESSAGE_MENTION_READ_ERROR',
    })
  })
})
