import { TABLE_STYLE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import WorkspaceRowForumMessageDeleteUseCase from '#features/workspace/rows/forum-message-delete/forum-message-delete.use-case'
import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import {
  forumMocks,
  PRIVATE_CHANNEL,
  seedForumWorld,
} from '#tests/row-forum-fixtures'

/**
 * The four forum write routes (`POST`/`PUT`/`DELETE` of a message
 * and `mention-read`) queried `composeReadDecision`.
 *
 * All of them end in a `findOneAndUpdate` over the channel row, so the right
 * decision is the **write** one: a restrictive guard that denies writing but allows
 * reading was not heard in any of them. The single point is `loadChannel`,
 * which the four go through.
 */

const TABLE = TableFactory.makeTable({
  _id: 'tbl-forum',
  style: TABLE_STYLE.FORUM,
  fields: [
    FieldFactory.makeFieldGroupField('mensagens'),
    FieldFactory.makeUserField({ slug: 'membros' }),
  ],
})

describe('forum > the write consults the guard write decision', () => {
  it('refuses when the guard denies the write, even allowing the read', async () => {
    // Read allowed, write denied: the case only the write decision catches.
    const w = new MemoryWorld()
    w.tables.seed({ ...TABLE, slug: 'forum' })
    // The channel is open to the author, who is the creator.
    w.rows
      .of('forum')
      .push(makeRow({ _id: 'canal-1', creator: 'autor-1', mensagens: [] }))
    w.restrictRows().denied.set('canal-1', 'guard de linha')

    const result = await w
      .build(WorkspaceRowForumMessageDeleteUseCase)
      .execute({
        slug: 'forum',
        _id: 'canal-1',
        messageId: 'msg-1',
        actor: actorOf('autor-1'),
      })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      status: 403,
      code: 'FORUM_CHANNEL_ACCESS_DENIED',
    })
  })
})

describe('forum > a private channel the actor does not see', () => {
  it('answers 404 ROW_NOT_FOUND, as a missing channel, and not 403', async () => {
    const w = seedForumWorld(
      new TableMemoryRepository(),
      new StorageMemoryRepository(),
    )

    const result = await configureServiceTest({
      service: WorkspaceRowForumMessageDeleteUseCase,
      mocks: forumMocks(w),
    }).execute({
      slug: 'forum',
      _id: PRIVATE_CHANNEL,
      messageId: 'm-1',
      actor: actorOf('u-9'),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })
})
