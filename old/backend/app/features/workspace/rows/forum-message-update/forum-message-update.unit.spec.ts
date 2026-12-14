import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { ForumWorld } from '#tests/row-forum-fixtures'
import {
  forumMocks,
  messagesOf,
  OPEN_CHANNEL,
  PRIVATE_CHANNEL,
  seedForumWorld,
} from '#tests/row-forum-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'

import WorkspaceRowForumMessageUpdateUseCase from './forum-message-update.use-case'

function world(): ForumWorld {
  return seedForumWorld(
    new TableMemoryRepository(),
    new StorageMemoryRepository(),
  )
}

function setup(w: ForumWorld): WorkspaceRowForumMessageUpdateUseCase {
  return configureServiceTest({
    service: WorkspaceRowForumMessageUpdateUseCase,
    mocks: forumMocks(w),
  })
}

/** `m-1` is of `u-2` and already mentioned `u-1`. */
const PAYLOAD = {
  slug: 'forum',
  _id: OPEN_CHANNEL,
  messageId: 'm-1',
  text: 'Bom dia a todos',
  actor: actorOf('u-2'),
}

describe('rows > forum-message-update', () => {
  it('edits the message and announces only the new mentions', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      mentions: ['u-1', 'u-3'],
    })

    expect(result.isRight()).toBe(true)
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({
      texto: 'Bom dia a todos',
      mencoes: ['u-1', 'u-3'],
      'mencoes-notificadas': '["u-1","u-3"]',
    })
    expect(w.posted).toEqual([
      expect.objectContaining({ messageId: 'm-1', mentionIds: ['u-3'] }),
    ])
  })

  it('keeps the text when only the attachments change', async () => {
    const w = world()
    const upload = await seedUploaded(w.storages, 'u-2')

    const result = await setup(w).execute({
      ...PAYLOAD,
      text: undefined,
      attachments: [upload],
    })

    expect(result.isRight()).toBe(true)
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({
      texto: 'Bom dia',
      anexos: [upload],
    })
  })

  it('answers 403 when someone else edits the message', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, actor: actorOf('u-1') })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'FORUM_MESSAGE_AUTHOR_REQUIRED',
    })
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({ texto: 'Bom dia' })
  })

  it('answers 400 for a new attachment of someone else', async () => {
    const w = world()
    const upload = await seedUploaded(w.storages, 'u-1')

    const result = await setup(w).execute({ ...PAYLOAD, attachments: [upload] })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_ATTACHMENT_INVALID',
    })
    expect(messagesOf(w, OPEN_CHANNEL)[0]).toMatchObject({ texto: 'Bom dia' })
  })

  it('answers 400 when the edit leaves the message empty', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, text: '' })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FORUM_MESSAGE_EMPTY',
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
      code: 'WORKSPACE_ROW_FORUM_MESSAGE_UPDATE_ERROR',
    })
  })
})
