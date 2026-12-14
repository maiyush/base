import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { ForumWorld } from '#tests/row-forum-fixtures'
import {
  FORUM_NOW,
  forumMocks,
  messagesOf,
  OPEN_CHANNEL,
  PRIVATE_CHANNEL,
  seedForumWorld,
} from '#tests/row-forum-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'

import WorkspaceRowForumMessageCreateUseCase from './forum-message-create.use-case'

function world(): ForumWorld {
  return seedForumWorld(
    new TableMemoryRepository(),
    new StorageMemoryRepository(),
  )
}

function setup(w: ForumWorld): WorkspaceRowForumMessageCreateUseCase {
  return configureServiceTest({
    service: WorkspaceRowForumMessageCreateUseCase,
    mocks: forumMocks(w),
  })
}

const PAYLOAD = {
  slug: 'forum',
  _id: OPEN_CHANNEL,
  text: 'Reunião às 10h',
  actor: actorOf('u-1'),
}

describe('rows > forum-message-create', () => {
  it('posts the message of the actor and announces it', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      mentions: ['u-2', 'u-1'],
      replyTo: 'm-1',
    })

    expect(result.isRight()).toBe(true)
    const posted = messagesOf(w, OPEN_CHANNEL).at(-1)
    expect(posted).toMatchObject({
      texto: 'Reunião às 10h',
      autor: ['u-1'],
      data: FORUM_NOW.toISOString(),
      mencoes: ['u-2', 'u-1'],
      resposta: 'm-1',
      'mencoes-notificadas': '["u-2"]',
    })
    expect(w.posted).toEqual([
      expect.objectContaining({
        rowId: OPEN_CHANNEL,
        channelName: 'Geral',
        actorUserId: 'u-1',
        mentionIds: ['u-2', 'u-1'],
        replyRecipientId: 'u-2',
      }),
    ])
  })

  it('drops the mentions of who does not see the private channel', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: PRIVATE_CHANNEL,
      mentions: ['u-3', 'u-9'],
    })

    expect(result.isRight()).toBe(true)
    expect(messagesOf(w, PRIVATE_CHANNEL).at(-1)).toMatchObject({
      mencoes: ['u-3'],
    })
  })

  it('accepts an attachment the actor uploaded', async () => {
    const w = world()
    const upload = await seedUploaded(w.storages, 'u-1')

    const result = await setup(w).execute({
      ...PAYLOAD,
      attachments: [upload],
    })

    expect(result.isRight()).toBe(true)
    expect(messagesOf(w, OPEN_CHANNEL).at(-1)).toMatchObject({
      anexos: [upload],
    })
  })

  it('answers 400 for an attachment of someone else, and posts nothing', async () => {
    const w = world()
    const upload = await seedUploaded(w.storages, 'u-2')

    const result = await setup(w).execute({
      ...PAYLOAD,
      attachments: [upload],
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_ATTACHMENT_INVALID',
    })
    expect(messagesOf(w, OPEN_CHANNEL)).toHaveLength(1)
  })

  it('answers 400 for a message without text nor attachment', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, text: '   ' })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_MESSAGE_EMPTY',
    })
    expect(w.posted).toEqual([])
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
    expect(messagesOf(w, PRIVATE_CHANNEL)).toEqual([])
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

  it('answers 400 for a table that is not a forum', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      slug: 'forum-lista',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_TABLE_REQUIRED',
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
      code: 'WORKSPACE_ROW_FORUM_MESSAGE_CREATE_ERROR',
    })
  })
})
