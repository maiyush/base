import { FIELD_TYPE, TABLE_STYLE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import type { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import type { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import type { DomainEventPayload } from '#services/domain-events/domain-events.service'
import DomainEventsService from '#services/domain-events/domain-events.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import { rowNestedProjection } from '#tests/row-read-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

/** The instant every forum message spec runs at. */
export const FORUM_NOW = new Date('2026-10-16T12:00:00Z')

/** The public channel, of `u-1`, with a message `m-1` of `u-2`. */
export const OPEN_CHANNEL = '00000000000000000000dd01'

/** The private channel, of `u-1`, open only to its member `u-3`. */
export const PRIVATE_CHANNEL = '00000000000000000000dd02'

function messageField(slug: string, type: Field['type']): Field {
  return FieldFactory.makeField({ _id: `f-${slug}`, slug, type })
}

/** The message subfields the forum reads, the mention bookkeeping included. */
const MESSAGE_FIELDS: Field[] = [
  messageField('mensagem-id', FIELD_TYPE.TEXT_SHORT),
  messageField('texto', FIELD_TYPE.TEXT_LONG),
  messageField('autor', FIELD_TYPE.USER),
  messageField('data', FIELD_TYPE.DATE),
  messageField('anexos', FIELD_TYPE.FILE),
  messageField('mencoes', FIELD_TYPE.USER),
  messageField('mencoes-notificadas', FIELD_TYPE.TEXT_LONG),
  messageField('mencoes-visualizadas', FIELD_TYPE.USER),
  messageField('resposta', FIELD_TYPE.TEXT_SHORT),
  messageField('reacoes', FIELD_TYPE.TEXT_LONG),
]

/** A forum table: channels with members, privacy and the message group. */
export const FORUM_TABLE = TableFactory.makeTable({
  _id: 'tbl-forum',
  name: 'Forum',
  slug: 'forum',
  style: TABLE_STYLE.FORUM,
  fields: [
    FieldFactory.makeFieldGroupField('mensagens', { _id: 'f-mensagens' }),
    FieldFactory.makeUserField({ _id: 'f-membros', slug: 'membros' }),
    FieldFactory.makeDropdownField(
      [
        { id: 'publico', label: 'publico' },
        { id: 'privado', label: 'privado' },
      ],
      { _id: 'f-privacidade', slug: 'privacidade' },
    ),
  ],
  groups: [
    {
      slug: 'mensagens',
      name: 'Mensagens',
      fields: MESSAGE_FIELDS,
      _schema: {},
    },
  ],
})

export type ForumWorld = {
  /** The repositories in memory; the services over them are the real ones. */
  readonly memory: MemoryWorld
  readonly tables: TableMemoryRepository
  readonly storages: StorageMemoryRepository
  readonly rows: RowMemoryRepository
  readonly events: DomainEventsService
  /** What `forum.message.posted` announced, in order. */
  readonly posted: Array<DomainEventPayload['forum.message.posted']>
}

/**
 * Seeds `FORUM_TABLE`, `forum-lista` (a table that is not a forum), and the
 * two channels. `m-1` of `u-2` mentions `u-1`, and nobody saw it yet.
 */
export function seedForumWorld(
  tables: TableMemoryRepository,
  storages: StorageMemoryRepository,
): ForumWorld {
  const memory = new MemoryWorld({ now: FORUM_NOW, tables, storages })
  tables.seed(FORUM_TABLE)
  tables.seed(TableFactory.makeTable({ slug: 'forum-lista', fields: [] }))
  memory.rows.of('forum').push(
    makeRow({
      _id: OPEN_CHANNEL,
      canal: 'Geral',
      creator: 'u-1',
      privacidade: ['publico'],
      mensagens: [
        makeRow({
          _id: 'item-m-1',
          'mensagem-id': 'm-1',
          texto: 'Bom dia',
          autor: ['u-2'],
          mencoes: ['u-1'],
          'mencoes-visualizadas': [],
          'mencoes-notificadas': '["u-1"]',
        }),
      ],
    }),
    makeRow({
      _id: PRIVATE_CHANNEL,
      canal: 'Diretoria',
      creator: 'u-1',
      privacidade: ['privado'],
      membros: ['u-3'],
      mensagens: [],
    }),
  )
  const events = configureServiceTest({ service: DomainEventsService })
  const posted: ForumWorld['posted'] = []
  events.on('forum.message.posted', async (payload) => {
    posted.push(payload)
  })
  return { memory, tables, storages, rows: memory.rows, events, posted }
}

/**
 * The forum routes over the memory world: the real rows, guard and channel
 * rules; the projection sees every field, and `events` records the posts.
 */
export function forumMocks(world: ForumWorld): ServiceMock[] {
  return world.memory.mocks([
    provide(
      RowNestedProjectionService,
      rowNestedProjection(stubFieldVisibility([]), world.tables),
    ),
    provide(DomainEventsService, world.events),
  ])
}

/**
 * The messages of a channel as stored: the forum keys them by `mensagem-id`,
 * so they are read raw, and not as group items with `_id`.
 */
export function messagesOf(
  world: ForumWorld,
  channel: string,
): ReadonlyArray<unknown> {
  const row = world.rows.of('forum').find((item) => item._id === channel)
  if (!row) return []
  return [row['mensagens'] ?? []].flat()
}
