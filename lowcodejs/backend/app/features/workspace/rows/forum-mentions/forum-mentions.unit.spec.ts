import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import type { ForumWorld } from '#tests/row-forum-fixtures'
import {
  forumMocks,
  OPEN_CHANNEL,
  PRIVATE_CHANNEL,
  seedForumWorld,
} from '#tests/row-forum-fixtures'

import WorkspaceRowForumMentionsUseCase from './forum-mentions.use-case'

/**
 * The seeded forum plus, in the private channel, a self-mention of `u-1`
 * and a mention of `u-1` it already saw: neither counts.
 */
function world(
  tables: TableMemoryRepository = new TableMemoryRepository(),
): ForumWorld {
  const w = seedForumWorld(tables, new StorageMemoryRepository())
  const channel = w.rows.of('forum').find((row) => row._id === PRIVATE_CHANNEL)
  if (channel)
    channel['mensagens'] = [
      makeRow({ _id: 'i-1', autor: ['u-1'], mencoes: ['u-1'] }),
      makeRow({
        _id: 'i-2',
        autor: ['u-3'],
        mencoes: ['u-1'],
        'mencoes-visualizadas': ['u-1'],
      }),
    ]
  return w
}

function setup(w: ForumWorld): WorkspaceRowForumMentionsUseCase {
  return configureServiceTest({
    service: WorkspaceRowForumMentionsUseCase,
    mocks: forumMocks(w),
  })
}

const PAYLOAD = { slug: 'forum', actor: actorOf('u-1') }

describe('rows > forum-mentions', () => {
  it('counts the unread mentions of the actor by channel', async () => {
    const result = await setup(world()).execute(PAYLOAD)

    expect(result.value).toEqual({ channels: { [OPEN_CHANNEL]: 1 } })
  })

  it('a table that is not a forum has nothing to count', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      slug: 'forum-lista',
    })

    expect(result.value).toEqual({ channels: {} })
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override activeDetailBySlug(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_FORUM_MENTIONS_ERROR',
    })
  })
})
